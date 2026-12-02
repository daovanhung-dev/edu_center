<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '@/app/components/AppIcon.vue'
import AppPageHeader from '@/app/components/AppPageHeader.vue'
import AppState from '@/app/components/AppState.vue'
import {
  archiveMonthlyFinanceEntry,
  copyPreviousMonthlyFinanceRates,
  createMonthlyFinanceEntry,
  confirmMonthlyPrepaidSchedule,
  recordMonthlyFinancePayment,
  saveMonthlyClassTuitionRate,
  saveMonthlyStaffRate,
  saveMonthlyTuitionCollectionMode,
  saveMonthlyStudentTuitionDiscount,
  saveMonthlyStudentRate,
  updateMonthlyFinanceEntry,
  type MonthlyFinanceDirection,
  type MonthlyFinancePaymentMethod,
} from '@/services/commands'
import { getMonthlyFinanceSummary, getMonthlyLearningSummary, getMonthlySummary } from '@/services/data-queries'
import type { AttendanceStatus, SessionStatus } from '@/shared/types/domain'
import type { MonthlyFinanceEntry, MonthlySummary, MonthlySummaryPerformance, MonthlySummaryStaffPay, MonthlySummaryStudentFee } from '@/shared/utils/monthly-summary'
import { downloadMonthlySummaryWorkbook } from '@/modules/admin/utils/monthly-summary-export'
import { normalizeAppError } from '@/shared/utils/errors'
import { formatBusinessDate, getBusinessDateKey, formatBusinessMonth, shiftCalendarMonth } from '@/shared/utils/session-calendar'
import { monthlySummaryPaths, monthlySummaryScreens } from '@/modules/admin/monthly-summary-routes'

const sessionStatuses: Array<{ key: SessionStatus; label: string; color: string }> = [
  { key: 'COMPLETED', label: 'Hoàn tất', color: 'completed' },
  { key: 'IN_PROGRESS', label: 'Đang diễn ra', color: 'in-progress' },
  { key: 'SCHEDULED', label: 'Đã lên lịch', color: 'scheduled' },
  { key: 'CANCELLED', label: 'Đã hủy', color: 'cancelled' },
]

const attendanceStatuses: Array<{ key: AttendanceStatus; label: string; color: string }> = [
  { key: 'PRESENT', label: 'Có mặt', color: 'present' },
  { key: 'LATE', label: 'Đi muộn', color: 'late' },
  { key: 'ABSENT', label: 'Vắng', color: 'absent' },
  { key: 'EXCUSED', label: 'Có phép', color: 'excused' },
]

const paymentMethods: Array<{ value: MonthlyFinancePaymentMethod; label: string }> = [
  { value: 'CASH', label: 'Tiền mặt' },
  { value: 'BANK_TRANSFER', label: 'Chuyển khoản' },
  { value: 'OTHER', label: 'Khác' },
]

const percentageFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })
const moneyFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })
const route = useRoute()
const router = useRouter()
const learningScreens = monthlySummaryScreens.filter((item) => item.group === 'Học tập')
const financeScreens = monthlySummaryScreens.filter((item) => item.group === 'Tài chính')

type MonthlyScreen = 'learning-class' | 'learning-student' | 'finance-tuition' | 'finance-staff' | 'finance-cash'

const screen = computed<MonthlyScreen>(() => {
  if (route.path === monthlySummaryPaths.students) return 'learning-student'
  if (route.path === monthlySummaryPaths.tuition) return 'finance-tuition'
  if (route.path === monthlySummaryPaths.staffPay) return 'finance-staff'
  if (route.path === monthlySummaryPaths.cashFlow) return 'finance-cash'
  return 'learning-class'
})
const screenHeading = computed(() => ({
  'learning-class': { title: 'Tình hình học tập theo lớp', description: 'Theo dõi buổi học, chuyên cần và điểm BTVN từng lớp.' },
  'learning-student': { title: 'Tình hình học tập theo học sinh', description: 'So sánh chuyên cần và điểm BTVN theo từng học sinh.' },
  'finance-tuition': { title: 'Học phí', description: 'Quản lý mức thu, thanh toán và công nợ học phí trong tháng.' },
  'finance-staff': { title: 'Lương', description: 'Theo dõi số buổi, mức trả và thanh toán theo nhân sự, lớp.' },
  'finance-cash': { title: 'Thu chi khác', description: 'Ghi nhận và xem các khoản thu chi thực tế trong tháng.' },
}[screen.value]))

function monthFromRoute(value: unknown): string | null {
  const month = Array.isArray(value) ? value[0] : value
  return typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : null
}

const selectedMonth = ref(monthFromRoute(route.query.month) ?? getBusinessDateKey(new Date()).slice(0, 7))
const summary = ref<MonthlySummary | null>(null)
const loading = ref(false)
const exportBusy = ref(false)
const errorMessage = ref('')
const actionMessage = ref('')
const actionError = ref(false)
const actionBusy = ref(false)
const reportBusy = computed(() => actionBusy.value || exportBusy.value)
const paymentDate = ref(getBusinessDateKey(new Date()))
const paymentMethod = ref<MonthlyFinancePaymentMethod>('CASH')
const studentRateDrafts = reactive<Record<string, string>>({})
const classTuitionRateDrafts = reactive<Record<string, string | number>>({})
const tuitionDiscountDrafts = reactive<Record<string, string | number>>({})
const tuitionModeDrafts = reactive<Record<string, 'POSTPAID' | 'PREPAID'>>({})
const expandedTuitionClasses = ref<string[]>([])
const staffRateDrafts = reactive<Record<string, string>>({})
const paymentDrafts = reactive<Record<string, string>>({})
const entryForm = reactive({
  direction: 'INCOME' as MonthlyFinanceDirection,
  category: '',
  amount: '',
  transaction_date: getBusinessDateKey(new Date()),
  payment_method: '' as '' | MonthlyFinancePaymentMethod,
  description: '',
  class_id: '',
  staff_id: '',
})
const editingEntryId = ref('')
const studentSearch = ref('')
const studentClassFilter = ref('')
let requestVersion = 0

function defaultDateForMonth(monthKey: string) {
  const today = getBusinessDateKey(new Date())
  return today.startsWith(`${monthKey}-`) ? today : `${monthKey}-01`
}

const selectedMonthLabel = computed(() => formatBusinessMonth(`${selectedMonth.value}-01`))
const usesClassSessionTuition = computed(() => selectedMonth.value >= '2026-11')
const sessionTotal = computed(() => summary.value
  ? Object.values(summary.value.sessionCounts).reduce((total, count) => total + count, 0)
  : 0)
const hasSessions = computed(() => sessionTotal.value > 0)
const uniqueStaff = computed(() => {
  const byId = new Map<string, { id: string; name: string }>()
  for (const item of summary.value?.staffPays ?? []) byId.set(item.staffId, { id: item.staffId, name: item.staffName })
  return [...byId.values()].sort((left, right) => left.name.localeCompare(right.name, 'vi'))
})
const missingTuitionRateCount = computed(() => usesClassSessionTuition.value
  ? (summary.value?.tuitionClasses.filter((row) => row.sessionFee === null).length ?? 0)
  : (summary.value?.studentFees.filter((row) => row.monthlyFee === null).length ?? 0))
const missingStaffRateCount = computed(() => summary.value?.staffPays.filter((row) => row.sessionFee === null).length ?? 0)
const tuitionBalanceTotal = computed(() => (summary.value?.studentFees ?? []).reduce((total, row) => total + (row.balance ?? 0), 0))
const staffBalanceTotal = computed(() => (summary.value?.staffPays ?? []).reduce((total, row) => total + (row.balance ?? 0), 0))
const studentCharts = computed(() => {
  const search = studentSearch.value.trim().toLocaleLowerCase('vi')
  return (summary.value?.students ?? []).flatMap((student) => {
    const classRows = studentClassFilter.value
      ? student.classBreakdown.filter((row) => row.classId === studentClassFilter.value)
      : []
    const classLabel = studentClassFilter.value
      ? classRows.map((row) => row.classCode || row.className).join(', ')
      : student.classBreakdown.map((row) => row.classCode || row.className).join(', ')
    const rows = studentClassFilter.value
      ? classRows.map((performance) => ({
          id: `${student.id}:${performance.classId}`,
          name: student.name,
          code: student.code,
          classLabel,
          performance: performance as MonthlySummaryPerformance,
        }))
      : [{
          id: student.id,
          name: student.name,
          code: student.code,
          classLabel,
          performance: student as MonthlySummaryPerformance,
        }]
    return rows.filter((row) => !search || `${row.name} ${row.code ?? ''}`.toLocaleLowerCase('vi').includes(search))
  })
})

function formatRate(value: number | null) {
  return value === null ? '—' : `${percentageFormat.format(value * 100)}%`
}

function formatMoney(value: number | null | undefined) {
  return value === null || value === undefined ? '—' : `${moneyFormat.format(value)} ₫`
}

function moneyDraft(value: string | number | undefined): number | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? value : null
  if (value === undefined) return null
  if (!value.trim()) return null
  const number = Number(value)
  return Number.isSafeInteger(number) && number >= 0 ? number : null
}

function rateWidth(value: number | null) {
  if (value === null) return '0%'
  return `${Math.min(100, Math.max(0, value * 100))}%`
}

function studentKey(row: MonthlySummaryStudentFee) { return `${row.classId}:${row.studentId}` }
function staffKey(row: MonthlySummaryStaffPay) { return `${row.classId}:${row.staffId}` }
function studentPaymentKey(row: MonthlySummaryStudentFee) { return `${row.billingModel}:${row.rateId ?? 'unrated'}:${row.studentId}` }
function staffPaymentKey(row: MonthlySummaryStaffPay) { return row.rateId ?? `staff:${staffKey(row)}` }

function syncDrafts(result: MonthlySummary) {
  for (const row of result.studentFees) {
    studentRateDrafts[studentKey(row)] = row.monthlyFee === null ? '' : String(row.monthlyFee)
    tuitionDiscountDrafts[studentKey(row)] = String(row.discountPercent)
    paymentDrafts[studentPaymentKey(row)] = String(row.balance ?? '')
  }
  for (const rate of result.classTuitionRates) classTuitionRateDrafts[rate.classId] = String(rate.sessionFee)
  for (const classRow of result.tuitionClasses) {
    classTuitionRateDrafts[classRow.id] ??= ''
    tuitionModeDrafts[classRow.id] = classRow.collectionMode
  }
  for (const row of result.staffPays) {
    staffRateDrafts[staffKey(row)] = row.sessionFee === null ? '' : String(row.sessionFee)
    paymentDrafts[staffPaymentKey(row)] = String(row.balance ?? '')
  }
}

function toggleTuitionClass(classId: string) {
  expandedTuitionClasses.value = expandedTuitionClasses.value.includes(classId)
    ? expandedTuitionClasses.value.filter((id) => id !== classId)
    : [...expandedTuitionClasses.value, classId]
}

async function load(monthKey = selectedMonth.value) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) return false
  const currentRequest = ++requestVersion
  loading.value = true
  summary.value = null
  errorMessage.value = ''
  actionMessage.value = ''
  try {
    const result = screen.value.startsWith('learning-')
      ? await getMonthlyLearningSummary(monthKey)
      : await getMonthlyFinanceSummary(monthKey)
    if (currentRequest === requestVersion) {
      summary.value = result
      syncDrafts(result)
    }
    return true
  } catch (error) {
    if (currentRequest === requestVersion) {
      errorMessage.value = normalizeAppError(error, 'Không tải được tổng kết tháng. Vui lòng thử lại.').message
    }
    return false
  } finally {
    if (currentRequest === requestVersion) loading.value = false
  }
}

function changeMonth(amount: number) {
  selectedMonth.value = shiftCalendarMonth(`${selectedMonth.value}-01`, amount).slice(0, 7)
}

function screenDestination(path: string) {
  return { path, query: { ...route.query, month: selectedMonth.value } }
}

function navigateToScreen(event: Event) {
  const path = (event.target as HTMLSelectElement).value
  if (!monthlySummaryScreens.some((item) => item.path === path)) return
  void router.push(screenDestination(path))
}

async function exportMonthlySummary() {
  if (loading.value || actionBusy.value || exportBusy.value) return
  const monthKey = selectedMonth.value
  exportBusy.value = true
  actionMessage.value = ''
  actionError.value = false
  try {
    const completeSummary = await getMonthlySummary(monthKey)
    await downloadMonthlySummaryWorkbook(completeSummary)
    actionMessage.value = `Đã tạo báo cáo Excel tháng ${monthKey}.`
  } catch (error) {
    actionMessage.value = normalizeAppError(error, 'Không xuất được báo cáo Excel. Vui lòng thử lại.').message
    actionError.value = true
  } finally {
    exportBusy.value = false
  }
}

async function runAction(action: () => Promise<unknown>, successMessage: string | ((result: any) => string)) {
  actionBusy.value = true
  actionMessage.value = ''
  actionError.value = false
  try {
    const result = await action()
    const loaded = await load()
    actionMessage.value = loaded
      ? (typeof successMessage === 'function' ? successMessage(result) : successMessage)
      : 'Đã lưu nhưng chưa tải lại được số liệu.'
    actionError.value = !loaded
  } catch (error) {
    actionMessage.value = normalizeAppError(error, 'Không lưu được dữ liệu. Vui lòng thử lại.').message
    actionError.value = true
  } finally {
    actionBusy.value = false
  }
}

async function copyRates() {
  await runAction(
    () => copyPreviousMonthlyFinanceRates(selectedMonth.value),
    (result: any) => usesClassSessionTuition.value
      ? `Đã sao chép ${result.copied_collection_modes ?? 0} loại thu, ${result.copied_class_tuition_rates ?? 0} mức học phí lớp, ${result.copied_student_discounts ?? 0} giảm giá và ${result.copied_staff_rates} mức lương còn thiếu.`
      : `Đã sao chép ${result.copied_student_rates} mức học phí và ${result.copied_staff_rates} mức lương còn thiếu.`,
  )
}

async function saveStudentFee(row: MonthlySummaryStudentFee) {
  const amount = moneyDraft(studentRateDrafts[studentKey(row)] ?? '')
  if (amount === null) {
    actionMessage.value = 'Nhập học phí tháng bằng số nguyên VND không âm.'
    actionError.value = true
    return
  }
  await runAction(() => saveMonthlyStudentRate({ month_key: selectedMonth.value, class_id: row.classId, student_id: row.studentId, monthly_fee: amount }), 'Đã lưu học phí tháng.')
}

async function saveClassTuitionFee(classId: string) {
  const amount = moneyDraft(classTuitionRateDrafts[classId] ?? '')
  if (amount === null) {
    actionMessage.value = 'Nhập giá mỗi buổi bằng số nguyên VND không âm.'
    actionError.value = true
    return
  }
  await runAction(() => saveMonthlyClassTuitionRate({ month_key: selectedMonth.value, class_id: classId, session_fee: amount }), 'Đã lưu giá học phí mỗi buổi cho lớp.')
}

async function saveStudentDiscount(row: MonthlySummaryStudentFee) {
  const value = tuitionDiscountDrafts[studentKey(row)]
  const discount = typeof value === 'number' ? value : value === undefined || value.trim() === '' ? NaN : Number(value)
  if (!Number.isSafeInteger(discount) || discount < 0 || discount > 100) {
    actionMessage.value = 'Chọn học sinh và nhập mức giảm là số nguyên từ 0 đến 100%.'
    actionError.value = true
    return
  }
  await runAction(() => saveMonthlyStudentTuitionDiscount({
    month_key: selectedMonth.value,
    class_id: row.classId,
    student_id: row.studentId,
    discount_percent: discount,
  }), `Đã lưu giảm giá ${discount}% cho ${row.studentName}.`)
}

async function saveTuitionMode(classId: string) {
  const collectionMode = tuitionModeDrafts[classId] ?? 'POSTPAID'
  await runAction(() => saveMonthlyTuitionCollectionMode({
    month_key: selectedMonth.value,
    class_id: classId,
    collection_mode: collectionMode,
  }), collectionMode === 'PREPAID' ? 'Đã chuyển lớp sang thu trước.' : 'Đã chuyển lớp sang thu sau.')
}

async function confirmPrepaidSchedule(classId: string) {
  await runAction(() => confirmMonthlyPrepaidSchedule({ month_key: selectedMonth.value, class_id: classId }), 'Đã chốt lịch thu trước cho lớp.')
}

async function saveStaffFee(row: MonthlySummaryStaffPay) {
  const amount = moneyDraft(staffRateDrafts[staffKey(row)] ?? '')
  if (amount === null) {
    actionMessage.value = 'Nhập lương mỗi buổi bằng số nguyên VND không âm.'
    actionError.value = true
    return
  }
  await runAction(() => saveMonthlyStaffRate({ month_key: selectedMonth.value, class_id: row.classId, staff_id: row.staffId, session_fee: amount }), 'Đã lưu mức lương mỗi buổi.')
}

async function recordPayment(type: 'TUITION' | 'STAFF', row: MonthlySummaryStudentFee | MonthlySummaryStaffPay) {
  const key = type === 'TUITION'
    ? studentPaymentKey(row as MonthlySummaryStudentFee)
    : staffPaymentKey(row as MonthlySummaryStaffPay)
  const amount = moneyDraft(paymentDrafts[key] ?? '')
  const rateId = row.rateId
  const balance = row.balance
  if (!rateId || amount === null || amount < 1 || balance === null || amount > balance) {
    actionMessage.value = 'Số thanh toán phải lớn hơn 0 và không vượt số còn lại.'
    actionError.value = true
    return
  }
  const target = type === 'TUITION'
    ? (row as MonthlySummaryStudentFee).billingModel === 'CLASS_SESSION'
      ? {
          target_type: 'TUITION' as const,
          tuition_model: 'CLASS_SESSION' as const,
          target_id: rateId,
          student_id: (row as MonthlySummaryStudentFee).studentId,
        }
      : { target_type: 'TUITION' as const, tuition_model: 'MONTHLY' as const, target_id: rateId }
    : { target_type: 'STAFF' as const, target_id: rateId }
  await runAction(() => recordMonthlyFinancePayment({
    ...target,
    amount,
    transaction_date: paymentDate.value,
    payment_method: paymentMethod.value,
  }), type === 'TUITION' ? 'Đã ghi nhận khoản thu học phí.' : 'Đã ghi nhận khoản trả lương.')
}

function resetEntryForm() {
  editingEntryId.value = ''
  entryForm.direction = 'INCOME'
  entryForm.category = ''
  entryForm.amount = ''
  entryForm.transaction_date = defaultDateForMonth(selectedMonth.value)
  entryForm.payment_method = ''
  entryForm.description = ''
  entryForm.class_id = ''
  entryForm.staff_id = ''
}

function editEntry(entry: MonthlyFinanceEntry) {
  if (entry.entry_type !== 'MANUAL') return
  editingEntryId.value = entry.id
  entryForm.direction = entry.direction
  entryForm.category = entry.category
  entryForm.amount = String(entry.amount)
  entryForm.transaction_date = entry.transaction_date
  entryForm.payment_method = entry.payment_method ?? ''
  entryForm.description = entry.description ?? ''
  entryForm.class_id = entry.class_id ?? ''
  entryForm.staff_id = entry.staff_id ?? ''
  document.getElementById('monthly-finance-entry-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

async function saveEntry() {
  const amount = moneyDraft(entryForm.amount)
  if (!entryForm.category.trim() || !amount || amount < 1 || !entryForm.transaction_date) {
    actionMessage.value = 'Nhập danh mục, ngày và số tiền hợp lệ cho khoản thu/chi.'
    actionError.value = true
    return
  }
  const input = {
    direction: entryForm.direction,
    category: entryForm.category.trim(),
    amount,
    transaction_date: entryForm.transaction_date,
    payment_method: entryForm.payment_method || null,
    description: entryForm.description.trim() || null,
    class_id: entryForm.class_id || null,
    staff_id: entryForm.staff_id || null,
  }
  const wasEditing = Boolean(editingEntryId.value)
  await runAction(async () => {
    if (editingEntryId.value) await updateMonthlyFinanceEntry({ id: editingEntryId.value, ...input })
    else await createMonthlyFinanceEntry(input)
    resetEntryForm()
  }, wasEditing ? 'Đã cập nhật khoản thu/chi.' : 'Đã thêm khoản thu/chi.')
}

async function archiveEntry(entry: MonthlyFinanceEntry) {
  if (!window.confirm(`Ẩn khoản ${entry.category} trị giá ${formatMoney(Number(entry.amount))}? Khoản tiền sẽ không còn tính vào tổng tháng.`)) return
  if (editingEntryId.value === entry.id) resetEntryForm()
  await runAction(() => archiveMonthlyFinanceEntry({ id: entry.id, reason: 'Admin archived from monthly summary.' }), 'Đã ẩn khoản thu/chi.')
}

function entriesForClass(classId: string) {
  return summary.value?.studentFees.filter((row) => row.classId === classId) ?? []
}

const sessionTotalLabel = computed(() => moneyFormat.format(sessionTotal.value))
watch(selectedMonth, (monthKey) => {
  const date = defaultDateForMonth(monthKey)
  paymentDate.value = date
  if (!editingEntryId.value) entryForm.transaction_date = date
  if (monthFromRoute(route.query.month) !== monthKey) {
    void router.replace({ path: route.path, query: { ...route.query, month: monthKey } })
  }
  void load(monthKey)
})
watch(() => route.query.month, (value) => {
  const month = monthFromRoute(value)
  if (month && month !== selectedMonth.value) selectedMonth.value = month
})
onMounted(() => { void load() })
onBeforeUnmount(() => { requestVersion += 1 })
</script>

<template>
  <section class="monthly-summary-page" aria-labelledby="monthly-summary-title">
    <AppPageHeader
      id="monthly-summary-title"
      eyebrow="Hoạt động trung tâm"
      :title="screenHeading.title"
      :description="screenHeading.description"
    >
      <template #actions>
        <div class="monthly-summary-controls" aria-label="Chọn tháng tổng kết">
          <button class="btn btn-outline-primary" type="button" aria-label="Tháng trước" :disabled="loading || reportBusy" @click="changeMonth(-1)">
            <AppIcon name="chevron" :size="16" class="monthly-summary-controls__previous" />
          </button>
          <label class="visually-hidden" for="monthly-summary-month">Tháng</label>
          <input id="monthly-summary-month" v-model="selectedMonth" class="form-control monthly-summary-controls__input" type="month" :disabled="loading || reportBusy" />
          <button class="btn btn-outline-primary" type="button" aria-label="Tháng sau" :disabled="loading || reportBusy" @click="changeMonth(1)">
            <AppIcon name="chevron" :size="16" class="monthly-summary-controls__next" />
          </button>
          <button class="btn btn-outline-primary monthly-summary-controls__refresh" type="button" aria-label="Làm mới tổng kết" :disabled="loading || reportBusy" @click="load()">
            <AppIcon name="refresh" :size="16" /><span class="monthly-summary-controls__refresh-label">Làm mới</span>
          </button>
          <button class="btn btn-primary monthly-summary-controls__export" type="button" aria-label="Xuất báo cáo Excel" :aria-busy="exportBusy" :disabled="loading || reportBusy" @click="exportMonthlySummary">
            {{ exportBusy ? 'Đang xuất…' : 'Xuất Excel' }}
          </button>
        </div>
      </template>
    </AppPageHeader>

    <nav class="monthly-summary-navigation" aria-label="Màn hình tổng kết tháng">
      <div class="monthly-summary-navigation__group">
        <label for="monthly-summary-learning-screen">Học tập</label>
        <select id="monthly-summary-learning-screen" class="form-select" :value="screen.startsWith('learning-') ? route.path : ''" :disabled="loading || reportBusy" @change="navigateToScreen">
          <option value="">Chọn báo cáo học tập</option>
          <option v-for="item in learningScreens" :key="item.path" :value="item.path">{{ item.label }}</option>
        </select>
      </div>
      <div class="monthly-summary-navigation__group">
        <label for="monthly-summary-finance-screen">Tài chính</label>
        <select id="monthly-summary-finance-screen" class="form-select" :value="screen.startsWith('finance-') ? route.path : ''" :disabled="loading || reportBusy" @change="navigateToScreen">
          <option value="">Chọn báo cáo tài chính</option>
          <option v-for="item in financeScreens" :key="item.path" :value="item.path">{{ item.label }}</option>
        </select>
      </div>
    </nav>

    <AppState v-if="loading" kind="loading" title="Đang tải tổng kết" :message="`Đang tổng hợp dữ liệu ${selectedMonthLabel}.`" />
    <AppState v-else-if="errorMessage" kind="error" title="Chưa tải được tổng kết" :message="errorMessage" @retry="load()" />
    <template v-else-if="summary">
      <p v-if="actionMessage" class="monthly-summary-feedback" :class="{ 'monthly-summary-feedback--error': actionError }" role="status">{{ actionMessage }}</p>
      <div v-if="screen.startsWith('learning-') && !hasSessions" class="monthly-summary-empty-note" role="status">
        <AppIcon name="info" :size="19" />
        <span>Chưa có buổi học trong {{ selectedMonthLabel }}. Các chỉ số học tập đang bằng 0.</span>
      </div>

      <template v-if="screen === 'learning-class'">
      <section class="monthly-summary-session-card" aria-labelledby="monthly-summary-sessions-title">
        <div class="monthly-summary-section-heading">
          <div><p class="monthly-summary-eyebrow">{{ selectedMonthLabel }}</p><h2 id="monthly-summary-sessions-title">Buổi học</h2></div>
          <div class="monthly-summary-total"><span>Tổng cộng</span><strong>{{ sessionTotalLabel }}</strong></div>
        </div>
        <div class="monthly-summary-status-grid">
          <article v-for="status in sessionStatuses" :key="status.key" class="monthly-summary-status" :class="`monthly-summary-status--${status.color}`">
            <span class="monthly-summary-status__mark" aria-hidden="true"></span><span class="monthly-summary-status__label">{{ status.label }}</span><strong>{{ summary.sessionCounts[status.key] }}</strong>
          </article>
        </div>
        <div class="monthly-summary-activity-grid">
          <div><span>Lớp có lịch</span><strong>{{ summary.plannedClassCount }}</strong></div>
          <div><span>Học sinh trong lịch</span><strong>{{ summary.plannedStudentCount }}</strong></div>
          <div><span>Lớp có buổi hoàn tất</span><strong>{{ summary.completedClassCount }}</strong></div>
          <div><span>Học sinh có mặt/đi muộn</span><strong>{{ summary.attendedStudentCount }}</strong></div>
        </div>
      </section>

      <section class="monthly-summary-panel" aria-labelledby="monthly-summary-attendance-title">
        <div class="monthly-summary-section-heading">
          <div><p class="monthly-summary-eyebrow">Buổi đã hoàn tất</p><h2 id="monthly-summary-attendance-title">Chuyên cần toàn trung tâm</h2></div>
          <strong class="monthly-summary-large-rate">{{ formatRate(summary.attendanceRate) }}</strong>
        </div>
        <div class="monthly-summary-attendance-overview">
          <div v-for="status in attendanceStatuses" :key="status.key" class="monthly-summary-attendance-chip">
            <span class="monthly-summary-status__mark" :class="`monthly-summary-status__mark--${status.color}`" aria-hidden="true"></span>
            <span>{{ status.label }}</span><strong>{{ summary.attendanceCounts[status.key] }}</strong>
          </div>
        </div>
        <p class="monthly-summary-footnote">Tỷ lệ chuyên cần tính Có mặt + Đi muộn trên Có mặt + Đi muộn + Vắng; Có phép được hiển thị riêng. Độ phủ điểm danh {{ formatRate(summary.attendanceCoverageRate) }} ({{ summary.attendanceRecordedCount }}/{{ summary.attendanceRosterCount }} bản ghi).</p>
      </section>

      <section class="monthly-summary-section" aria-labelledby="monthly-summary-class-title">
        <div class="monthly-summary-section-heading">
          <div><p class="monthly-summary-eyebrow">Chuyên cần và bài tập về nhà</p><h2 id="monthly-summary-class-title">Tổng kết theo lớp</h2></div>
          <span class="monthly-summary-section-note">Điểm BTVN trung bình trên thang 10</span>
        </div>
        <div v-if="summary.classes.length" class="monthly-summary-class-grid">
          <article v-for="classRow in summary.classes" :key="classRow.id" class="monthly-summary-panel monthly-summary-class-card">
            <div class="monthly-summary-class-card__header"><div><h3>{{ classRow.code || classRow.name }}</h3><p>{{ classRow.name }}</p></div><span>{{ classRow.completedSessionCount }} buổi hoàn tất</span></div>
            <div class="monthly-summary-chart-pair">
              <div class="monthly-summary-chart" role="img" :aria-label="`Biểu đồ chuyên cần lớp ${classRow.name}`">
                <h4>Chuyên cần</h4>
                <div class="monthly-summary-bars">
                  <div v-for="status in attendanceStatuses" :key="status.key" class="monthly-summary-bar-column">
                    <strong>{{ classRow.attendanceCounts[status.key] }}</strong>
                    <div class="monthly-summary-bar-track"><span class="monthly-summary-bar" :class="`monthly-summary-bar--${status.color}`" :style="{ height: `${Math.max(4, (classRow.attendanceCounts[status.key] / Math.max(1, ...Object.values(classRow.attendanceCounts))) * 100)}%` }"></span></div>
                    <small>{{ status.label }}</small>
                  </div>
                </div>
                <p>Tỷ lệ: <strong>{{ formatRate(classRow.attendanceRate) }}</strong></p>
              </div>
              <div class="monthly-summary-chart monthly-summary-chart--homework" role="img" :aria-label="`Điểm BTVN trung bình lớp ${classRow.name}`">
                <h4>Điểm BTVN</h4>
                <div class="monthly-summary-score-chart">
                  <strong>{{ classRow.homeworkScoreAverage === null ? '—' : percentageFormat.format(classRow.homeworkScoreAverage) }}</strong>
                  <div class="monthly-summary-score-track"><span :style="{ height: `${classRow.homeworkScoreAverage === null ? 0 : Math.max(3, classRow.homeworkScoreAverage * 10)}%` }"></span></div>
                  <small>{{ classRow.homeworkScoreCount }} điểm đã nhập</small>
                </div>
              </div>
            </div>
          </article>
        </div>
        <AppState v-else kind="empty" title="Chưa có lớp trong tháng" message="Chưa có lịch học hoặc membership hiệu lực để hiển thị theo lớp." />
      </section>
      </template>

      <section v-else-if="screen === 'learning-student'" class="monthly-summary-section" aria-labelledby="monthly-summary-student-title">
        <div class="monthly-summary-section-heading">
          <div><p class="monthly-summary-eyebrow">{{ selectedMonthLabel }}</p><h2 id="monthly-summary-student-title">Biểu đồ theo học sinh</h2></div>
          <span class="monthly-summary-section-note">{{ studentCharts.length }} học sinh</span>
        </div>
        <div class="monthly-summary-student-filters">
          <label>Tìm học sinh<input v-model="studentSearch" type="search" placeholder="Nhập tên hoặc mã học sinh" /></label>
          <label>Lọc theo lớp<select v-model="studentClassFilter"><option value="">Tất cả lớp</option><option v-for="classRow in summary.classes" :key="classRow.id" :value="classRow.id">{{ classRow.code || classRow.name }}</option></select></label>
        </div>
        <div v-if="studentCharts.length" class="monthly-summary-class-grid monthly-summary-student-grid">
          <article v-for="row in studentCharts" :key="row.id" class="monthly-summary-panel monthly-summary-class-card monthly-summary-student-card">
            <div class="monthly-summary-class-card__header">
              <div><h3>{{ row.name }}</h3><p>{{ row.code || 'Chưa có mã học sinh' }}<span v-if="row.classLabel"> · {{ row.classLabel }}</span></p></div>
              <span>{{ row.performance.completedSessionCount }} buổi hoàn tất</span>
            </div>
            <div class="monthly-summary-chart-pair">
              <div class="monthly-summary-chart" role="img" :aria-label="`Biểu đồ chuyên cần của ${row.name}`">
                <h4>Chuyên cần</h4>
                <div class="monthly-summary-bars">
                  <div v-for="status in attendanceStatuses" :key="status.key" class="monthly-summary-bar-column">
                    <strong>{{ row.performance.attendanceCounts[status.key] }}</strong>
                    <div class="monthly-summary-bar-track"><span class="monthly-summary-bar" :class="`monthly-summary-bar--${status.color}`" :style="{ height: `${Math.max(4, (row.performance.attendanceCounts[status.key] / Math.max(1, ...Object.values(row.performance.attendanceCounts))) * 100)}%` }"></span></div>
                    <small>{{ status.label }}</small>
                  </div>
                </div>
                <p>Tỷ lệ: <strong>{{ formatRate(row.performance.attendanceRate) }}</strong> · Độ phủ {{ row.performance.attendanceRecordedCount }}/{{ row.performance.attendanceRosterCount }}</p>
              </div>
              <div class="monthly-summary-chart monthly-summary-chart--homework" role="img" :aria-label="`Điểm BTVN trung bình của ${row.name}`">
                <h4>Điểm BTVN</h4>
                <div class="monthly-summary-score-chart">
                  <strong>{{ row.performance.homeworkScoreAverage === null ? '—' : percentageFormat.format(row.performance.homeworkScoreAverage) }}</strong>
                  <div class="monthly-summary-score-track"><span :style="{ height: `${row.performance.homeworkScoreAverage === null ? 0 : Math.max(3, row.performance.homeworkScoreAverage * 10)}%` }"></span></div>
                  <small>{{ row.performance.homeworkScoreCount }} điểm đã nhập</small>
                </div>
              </div>
            </div>
          </article>
        </div>
        <AppState v-else kind="empty" title="Không có dữ liệu học sinh" message="Tháng này chưa có học sinh trong roster của buổi học hoàn tất phù hợp với bộ lọc." />
        <p class="monthly-summary-footnote">Tỷ lệ chuyên cần tính Có mặt + Đi muộn trên Có mặt + Đi muộn + Vắng; Có phép hiển thị riêng. Điểm BTVN chỉ tính các điểm đã nhập, trên thang 10.</p>
      </section>

      <section v-if="screen === 'finance-staff'" class="monthly-summary-panel" aria-labelledby="monthly-summary-staff-title">
        <div class="monthly-summary-section-heading"><div><p class="monthly-summary-eyebrow">Nhân sự</p><h2 id="monthly-summary-staff-title">Số buổi và lương theo lớp</h2></div></div>
        <div class="monthly-summary-cash-grid monthly-summary-cash-grid--three">
          <article><span>Lương phải trả</span><strong>{{ formatMoney(summary.staffDueTotal) }}</strong></article>
          <article><span>Đã trả</span><strong>{{ formatMoney(summary.staffPaidTotal) }}</strong></article>
          <article><span>Còn lại</span><strong>{{ formatMoney(staffBalanceTotal) }}</strong></article>
        </div>
        <div class="monthly-summary-payment-settings">
          <label>Ngày ghi trả<input v-model="paymentDate" type="date" /></label>
          <label>Hình thức thanh toán<select v-model="paymentMethod"><option v-for="method in paymentMethods" :key="method.value" :value="method.value">{{ method.label }}</option></select></label>
        </div>
        <p v-if="missingStaffRateCount" class="monthly-summary-missing-note">{{ missingStaffRateCount }} mức lương/buổi chưa nhập. Có thể sao chép mức tháng trước ở màn Học phí hoặc nhập trực tiếp trong bảng.</p>
        <div class="monthly-summary-table-wrap">
          <table class="monthly-summary-table">
            <thead><tr><th>Lớp</th><th>Nhân sự</th><th>Buổi hoàn tất</th><th>Lương/buổi</th><th>Phải trả</th><th>Đã trả</th><th>Còn lại</th><th></th></tr></thead>
            <tbody>
              <tr v-for="row in summary.staffPays" :key="staffKey(row)">
                <td data-label="Lớp">{{ row.classCode || row.className }}</td><td data-label="Nhân sự">{{ row.staffName }}</td><td data-label="Buổi hoàn tất">{{ row.sessionCount }}</td>
                <td data-label="Lương/buổi"><div class="monthly-summary-rate-editor"><input v-model="staffRateDrafts[staffKey(row)]" type="number" min="0" step="1000" :aria-label="`Lương mỗi buổi của ${row.staffName} lớp ${row.className}`" /><button class="btn btn-sm btn-outline-primary" type="button" :disabled="reportBusy" @click="saveStaffFee(row)">Lưu</button></div></td>
                <td data-label="Phải trả">{{ formatMoney(row.amountDue) }}</td><td data-label="Đã trả">{{ formatMoney(row.amountPaid) }}</td>
                <td data-label="Còn lại">{{ formatMoney(row.balance) }}</td>
                <td data-label="Thanh toán"><div class="monthly-summary-payment-editor"><input v-model="paymentDrafts[staffPaymentKey(row)]" type="number" min="1" step="1000" :aria-label="`Số tiền trả cho ${row.staffName}`" /><button class="btn btn-sm btn-primary" type="button" :disabled="reportBusy || !row.rateId || !row.balance" @click="recordPayment('STAFF', row)">Trả</button></div></td>
              </tr>
              <tr v-if="!summary.staffPays.length"><td colspan="8" class="monthly-summary-table-empty">Không có nhân sự được phân công trong tháng.</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-if="screen === 'finance-tuition'" class="monthly-summary-panel" aria-labelledby="monthly-summary-tuition-title">
        <div class="monthly-summary-section-heading">
          <div><p class="monthly-summary-eyebrow">Học phí</p><h2 id="monthly-summary-tuition-title">{{ usesClassSessionTuition ? 'Phải thu theo lớp' : 'Phải thu theo học sinh' }}</h2></div>
          <button class="btn btn-outline-primary" type="button" :disabled="reportBusy" @click="copyRates"><AppIcon name="refresh" :size="15" /> Sao chép mức tháng trước</button>
        </div>
        <p v-if="usesClassSessionTuition" class="monthly-summary-footnote monthly-summary-footnote--top">Thu sau chỉ tính buổi đã hoàn tất có học sinh trong roster và membership hiệu lực; trạng thái điểm danh không đổi phí. Thu trước dựa trên buổi đã lập cho tháng kế tiếp, lấy buổi có phép trong tháng thu để bù và cần chốt lịch trước khi thu.</p>
        <p v-else class="monthly-summary-footnote monthly-summary-footnote--top">Nhập mức tháng theo từng học sinh. Chỉ tính buổi không bị hủy có học sinh trong roster khi membership còn hiệu lực; điểm danh không ảnh hưởng số buổi phân bổ.</p>
        <div class="monthly-summary-cash-grid monthly-summary-cash-grid--three">
          <article><span>Học phí phải thu</span><strong>{{ formatMoney(summary.tuitionDueTotal) }}</strong></article>
          <article><span>Đã thu</span><strong>{{ formatMoney(summary.tuitionPaidTotal) }}</strong></article>
          <article><span>Còn lại</span><strong>{{ formatMoney(tuitionBalanceTotal) }}</strong></article>
        </div>
        <div class="monthly-summary-payment-settings">
          <label>Ngày ghi thu<input v-model="paymentDate" type="date" /></label>
          <label>Hình thức thanh toán<select v-model="paymentMethod"><option v-for="method in paymentMethods" :key="method.value" :value="method.value">{{ method.label }}</option></select></label>
        </div>
        <p v-if="missingTuitionRateCount" class="monthly-summary-missing-note">{{ missingTuitionRateCount }} mức học phí chưa nhập. Sao chép mức tháng trước hoặc nhập trực tiếp trong bảng.</p>
        <div class="monthly-summary-tuition-classes">
          <article v-for="classRow in summary.tuitionClasses" :key="`fees:${classRow.id}`" class="monthly-summary-tuition-class">
            <button
              class="monthly-summary-tuition-class__summary"
              type="button"
              :aria-expanded="expandedTuitionClasses.includes(classRow.id)"
              :aria-controls="`tuition-details-${classRow.id}`"
              @click="toggleTuitionClass(classRow.id)"
            >
              <span class="monthly-summary-tuition-class__name"><strong>{{ classRow.code || classRow.name }}</strong><small>{{ classRow.name }} · {{ classRow.activeStudentCount }} học sinh</small></span>
              <span class="monthly-summary-tuition-class__amount"><strong>{{ formatMoney(classRow.amountPaid) }} / {{ usesClassSessionTuition && classRow.sessionFee === null ? 'Chưa nhập giá' : formatMoney(usesClassSessionTuition && classRow.collectionMode === 'PREPAID' && !classRow.scheduleConfirmed ? classRow.provisionalAmount : classRow.amountDue) }}</strong><small>{{ usesClassSessionTuition && classRow.collectionMode === 'PREPAID' && !classRow.scheduleConfirmed ? 'Đã thu / Tạm tính' : 'Đã thu / Tổng học phí' }}</small></span>
              <AppIcon name="chevron" :class="{ 'monthly-summary-tuition-class__chevron--open': expandedTuitionClasses.includes(classRow.id) }" class="monthly-summary-tuition-class__chevron" :size="18" />
            </button>
            <div v-if="expandedTuitionClasses.includes(classRow.id)" :id="`tuition-details-${classRow.id}`" class="monthly-summary-tuition-class__details">
              <div v-if="usesClassSessionTuition" class="monthly-summary-class-tuition-controls">
                <div class="monthly-summary-class-tuition-controls__mode">
                  <label :for="`tuition-mode-${classRow.id}`">Phân loại thu học phí</label>
                  <div class="monthly-summary-rate-editor">
                    <select :id="`tuition-mode-${classRow.id}`" v-model="tuitionModeDrafts[classRow.id]" :disabled="reportBusy || classRow.amountPaid > 0" :aria-label="`Phân loại thu học phí lớp ${classRow.name}`">
                      <option value="POSTPAID">Thu sau · {{ selectedMonthLabel }}</option>
                      <option value="PREPAID">Thu trước · {{ formatBusinessMonth(shiftCalendarMonth(`${selectedMonth}-01`, 1)) }}</option>
                    </select>
                    <button class="btn btn-sm btn-outline-primary" type="button" :disabled="reportBusy || classRow.amountPaid > 0 || tuitionModeDrafts[classRow.id] === classRow.collectionMode" @click="saveTuitionMode(classRow.id)">Lưu loại thu</button>
                  </div>
                  <small>{{ classRow.collectionMode === 'PREPAID' ? `Tính theo lịch đã lập ${formatBusinessMonth(`${classRow.serviceMonthKey}-01`)}` : `Tính buổi đã hoàn tất ${selectedMonthLabel}` }}</small>
                </div>
                <div class="monthly-summary-class-tuition-controls__rate">
                  <label :for="`class-tuition-rate-${classRow.id}`">Giá học phí mỗi buổi (VND)</label>
                  <div class="monthly-summary-rate-editor">
                    <input :id="`class-tuition-rate-${classRow.id}`" v-model="classTuitionRateDrafts[classRow.id]" type="number" min="0" step="1000" :aria-label="`Giá học phí mỗi buổi của lớp ${classRow.name}`" />
                    <button class="btn btn-sm btn-outline-primary" type="button" :disabled="reportBusy" @click="saveClassTuitionFee(classRow.id)">Lưu giá lớp</button>
                  </div>
                </div>
                <div v-if="classRow.collectionMode === 'PREPAID'" class="monthly-summary-prepaid-status" :class="{ 'monthly-summary-prepaid-status--provisional': !classRow.scheduleConfirmed }">
                  <p v-if="classRow.scheduleConfirmed">Lịch {{ formatBusinessMonth(`${classRow.serviceMonthKey}-01`) }} đã chốt. {{ classRow.sessionCount }} buổi trong lịch thực tế.</p>
                  <template v-else>
                    <p><strong>Tạm tính.</strong> Lịch {{ formatBusinessMonth(`${classRow.serviceMonthKey}-01`) }} chưa được chốt; {{ classRow.sessionCount }} buổi hiện có, tạm thu {{ formatMoney(classRow.provisionalAmount) }}. Khoản này chưa cộng vào tổng phải thu.</p>
                    <button class="btn btn-sm btn-primary" type="button" :disabled="reportBusy" @click="confirmPrepaidSchedule(classRow.id)">Chốt lịch tháng tới</button>
                  </template>
                </div>
              </div>
              <div class="monthly-summary-table-wrap">
                <table class="monthly-summary-table">
                  <thead>
                    <tr v-if="usesClassSessionTuition"><th>Học sinh</th><th>Giảm giá</th><th>Buổi tính phí</th><th>Buổi được bù</th><th>Phải thu</th><th>Đã thu</th><th>Còn lại</th><th></th></tr>
                    <tr v-else><th>Học sinh</th><th>Mức học phí/tháng</th><th>Buổi tính phí</th><th>Phải thu</th><th>Đã thu</th><th>Còn lại</th><th></th></tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in entriesForClass(classRow.id)" :key="studentKey(row)">
                      <td data-label="Học sinh">{{ row.studentName }}</td>
                      <td v-if="usesClassSessionTuition" data-label="Giảm giá"><div class="monthly-summary-rate-editor"><input v-model="tuitionDiscountDrafts[studentKey(row)]" type="number" min="0" max="100" step="1" :aria-label="`Phần trăm giảm giá của ${row.studentName}`" /><span>%</span><button class="btn btn-sm btn-outline-primary" type="button" :disabled="reportBusy" @click="saveStudentDiscount(row)">Lưu</button></div></td>
                      <td v-else data-label="Mức học phí/tháng"><div class="monthly-summary-rate-editor"><input v-model="studentRateDrafts[studentKey(row)]" type="number" min="0" step="1000" :aria-label="`Học phí tháng của ${row.studentName} lớp ${row.className}`" /><button class="btn btn-sm btn-outline-primary" type="button" :disabled="reportBusy" @click="saveStudentFee(row)">Lưu</button></div></td>
                      <td data-label="Buổi tính phí">{{ usesClassSessionTuition ? row.billableSessionCount : row.eligibleSessionCount }}/{{ row.totalSessionCount }}</td>
                      <td v-if="usesClassSessionTuition" data-label="Buổi được bù">{{ row.collectionMode === 'PREPAID' ? row.makeupSessionCount : '—' }}</td>
                      <td data-label="Phải thu"><span v-if="row.isProvisional" class="monthly-summary-provisional-label">Tạm tính · </span>{{ formatMoney(row.amountDue) }}</td>
                      <td data-label="Đã thu">{{ formatMoney(row.amountPaid) }}</td>
                      <td data-label="Còn lại">{{ row.isProvisional ? '—' : formatMoney(row.balance) }}</td>
                      <td data-label="Thanh toán"><div class="monthly-summary-payment-editor"><input v-model="paymentDrafts[studentPaymentKey(row)]" type="number" min="1" step="1000" :aria-label="`Số tiền thu của ${row.studentName}`" /><button class="btn btn-sm btn-primary" type="button" :disabled="reportBusy || row.isProvisional || !row.rateId || !row.balance" @click="recordPayment('TUITION', row)">Thu</button></div></td>
                    </tr>
                    <tr v-if="!entriesForClass(classRow.id).length"><td :colspan="usesClassSessionTuition ? 8 : 7" class="monthly-summary-table-empty">Không có học sinh đang hoạt động với buổi đủ điều kiện trong kỳ dịch vụ.</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
          </article>
        </div>
        <AppState v-if="!summary.studentFees.length" kind="empty" title="Chưa có học sinh trong tháng" message="Tháng này không có học sinh đang hoạt động với buổi tính phí trong roster." />
      </section>

      <section v-if="screen === 'finance-cash'" class="monthly-summary-panel" aria-labelledby="monthly-summary-cash-title">
        <div class="monthly-summary-section-heading"><div><p class="monthly-summary-eyebrow">Dòng tiền thực tế</p><h2 id="monthly-summary-cash-title">Các khoản thu chi</h2></div></div>
        <div class="monthly-summary-cash-grid monthly-summary-cash-grid--three">
          <article><span>Tổng thu</span><strong>{{ formatMoney(summary.incomeTotal) }}</strong></article>
          <article><span>Tổng chi</span><strong>{{ formatMoney(summary.expenseTotal) }}</strong></article>
          <article><span>Chênh lệch</span><strong :class="{ 'monthly-summary-negative': summary.financeBalance < 0 }">{{ formatMoney(summary.financeBalance) }}</strong></article>
        </div>

        <form id="monthly-finance-entry-form" class="monthly-summary-entry-form" @submit.prevent="saveEntry">
          <h3>{{ editingEntryId ? 'Sửa khoản thu/chi' : 'Thêm khoản thu/chi' }}</h3>
          <div class="monthly-summary-entry-form__grid">
            <label>Loại<select v-model="entryForm.direction"><option value="INCOME">Khoản thu</option><option value="EXPENSE">Khoản chi</option></select></label>
            <label>Danh mục<input v-model="entryForm.category" type="text" maxlength="80" placeholder="VD: Tiền phòng, dụng cụ" required /></label>
            <label>Số tiền (VND)<input v-model="entryForm.amount" type="number" min="1" step="1000" required /></label>
            <label>Ngày<input v-model="entryForm.transaction_date" type="date" required /></label>
            <label>Hình thức<select v-model="entryForm.payment_method"><option value="">Chưa chọn</option><option v-for="method in paymentMethods" :key="method.value" :value="method.value">{{ method.label }}</option></select></label>
            <label>Lớp<select v-model="entryForm.class_id"><option value="">Không gắn lớp</option><option v-for="classRow in summary.classes" :key="classRow.id" :value="classRow.id">{{ classRow.code || classRow.name }}</option></select></label>
            <label>Nhân sự<select v-model="entryForm.staff_id"><option value="">Không gắn nhân sự</option><option v-for="person in uniqueStaff" :key="person.id" :value="person.id">{{ person.name }}</option></select></label>
            <label class="monthly-summary-entry-form__description">Nội dung<input v-model="entryForm.description" type="text" maxlength="1000" placeholder="Ghi chú ngắn" /></label>
          </div>
          <div class="monthly-summary-entry-form__actions"><button class="btn btn-primary" type="submit" :disabled="reportBusy">{{ editingEntryId ? 'Lưu thay đổi' : 'Thêm khoản' }}</button><button v-if="editingEntryId" class="btn btn-outline-secondary" type="button" @click="resetEntryForm">Hủy sửa</button></div>
        </form>

        <div class="monthly-summary-table-wrap">
          <table class="monthly-summary-table">
            <thead><tr><th>Ngày</th><th>Loại</th><th>Danh mục</th><th>Nội dung</th><th>Lớp/nhân sự</th><th>Số tiền</th><th>Hình thức</th><th></th></tr></thead>
            <tbody>
              <tr v-for="entry in summary.financeEntries" :key="entry.id">
                <td data-label="Ngày">{{ formatBusinessDate(entry.transaction_date) }}</td>
                <td data-label="Loại"><span class="monthly-summary-direction" :class="`monthly-summary-direction--${entry.direction.toLowerCase()}`">{{ entry.direction === 'INCOME' ? 'Thu' : 'Chi' }}</span></td>
                <td data-label="Danh mục">{{ entry.category }}<small v-if="entry.entry_type !== 'MANUAL'">{{ entry.entry_type === 'TUITION_PAYMENT' ? 'Thu học phí' : 'Trả lương' }}</small></td>
                <td data-label="Nội dung">{{ entry.description || '—' }}</td><td data-label="Lớp/nhân sự">{{ entry.classes?.name || entry.staff?.full_name || entry.students?.full_name || '—' }}</td>
                <td data-label="Số tiền">{{ formatMoney(Number(entry.amount)) }}</td><td data-label="Hình thức">{{ paymentMethods.find((method) => method.value === entry.payment_method)?.label || '—' }}</td>
                <td data-label="Thao tác"><div class="monthly-summary-row-actions"><button v-if="entry.entry_type === 'MANUAL'" class="btn btn-sm btn-outline-primary" type="button" @click="editEntry(entry)">Sửa</button><button class="btn btn-sm btn-outline-danger" type="button" :disabled="reportBusy" @click="archiveEntry(entry)">Ẩn</button></div></td>
              </tr>
              <tr v-if="!summary.financeEntries.length"><td colspan="8" class="monthly-summary-table-empty">Tháng này chưa có khoản thu chi thực tế.</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
    <AppState v-else kind="empty" title="Chọn tháng tổng kết" message="Chọn tháng để xem hoạt động, học tập và tài chính của trung tâm." />
  </section>
</template>

<style scoped>
.monthly-summary-page { display: grid; gap: 18px; }
.monthly-summary-navigation { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; border-bottom: 1px solid var(--color-border); padding: 0 0 14px; }
.monthly-summary-navigation__group { display: grid; gap: 6px; max-width: 300px; }
.monthly-summary-navigation__group label { color: var(--color-text-secondary); font-size: 11px; font-weight: 700; }
.monthly-summary-navigation__group select { min-height: 40px; font-weight: 600; }
.monthly-summary-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.monthly-summary-controls__input { width: 168px; min-height: 40px; font-weight: 650; }
.monthly-summary-controls__previous { transform: rotate(180deg); }
.monthly-summary-controls__refresh { display: inline-flex; align-items: center; gap: 6px; }
.monthly-summary-controls__export { min-height: 40px; white-space: nowrap; }
.monthly-summary-session-card, .monthly-summary-panel { min-width: 0; border: 1px solid var(--color-border); border-radius: 18px; padding: 22px; background: #fff; box-shadow: 0 8px 24px rgb(35 60 59 / 4%); }
.monthly-summary-section { display: grid; gap: 14px; }
.monthly-summary-section-heading { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
.monthly-summary-section-heading h2, .monthly-summary-panel h2 { margin: 0; font-size: 1.1rem; letter-spacing: -.02em; }
.monthly-summary-eyebrow { margin: 0 0 5px; color: var(--color-primary); font-size: 11px; font-weight: 750; letter-spacing: .08em; text-transform: uppercase; }
.monthly-summary-section-note { color: var(--color-text-secondary); font-size: 12px; }
.monthly-summary-total { display: grid; justify-items: end; color: var(--color-text-secondary); font-size: 12px; }
.monthly-summary-total strong { color: var(--color-text); font-size: 1.6rem; line-height: 1.15; }
.monthly-summary-status-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.monthly-summary-status { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 9px; min-width: 0; border-radius: 12px; padding: 13px 14px; background: #f7f9f8; }
.monthly-summary-status__mark { width: 9px; height: 9px; flex: 0 0 auto; border-radius: 50%; background: #8b9a97; }
.monthly-summary-status--completed .monthly-summary-status__mark, .monthly-summary-status__mark--present { background: #198754; }
.monthly-summary-status--in-progress .monthly-summary-status__mark, .monthly-summary-status__mark--late { background: #dc8c1b; }
.monthly-summary-status--scheduled .monthly-summary-status__mark { background: #5684d8; }
.monthly-summary-status--cancelled .monthly-summary-status__mark, .monthly-summary-status__mark--absent { background: #c95050; }
.monthly-summary-status__mark--excused { background: #82908e; }
.monthly-summary-status__label { overflow: hidden; color: var(--color-text-secondary); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.monthly-summary-status strong { font-size: 1.05rem; }
.monthly-summary-activity-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-top: 18px; }
.monthly-summary-activity-grid > div { display: grid; gap: 4px; border-top: 1px solid var(--color-border); padding-top: 11px; }
.monthly-summary-activity-grid span, .monthly-summary-cash-grid span { color: var(--color-text-secondary); font-size: 12px; }
.monthly-summary-activity-grid strong { font-size: 1.5rem; }
.monthly-summary-large-rate { color: #168364; font-size: 1.7rem; }
.monthly-summary-attendance-overview { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.monthly-summary-attendance-chip { display: flex; align-items: center; gap: 8px; border-radius: 10px; padding: 10px; background: #f7f9f8; font-size: 12px; }
.monthly-summary-attendance-chip strong { margin-left: auto; font-size: 15px; }
.monthly-summary-footnote { margin: 15px 0 0; border-top: 1px solid var(--color-border); padding-top: 12px; color: var(--color-text-secondary); font-size: 11px; line-height: 1.5; }
.monthly-summary-footnote--top { margin-top: -7px; margin-bottom: 14px; border: 0; padding: 0; }
.monthly-summary-class-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.monthly-summary-student-filters { display: grid; grid-template-columns: minmax(220px, 1fr) minmax(200px, .5fr); gap: 12px; margin: 0 0 14px; }
.monthly-summary-student-filters label { display: grid; gap: 5px; color: var(--color-text-secondary); font-size: 11px; font-weight: 650; }
.monthly-summary-student-filters input, .monthly-summary-student-filters select { min-height: 38px; border: 1px solid var(--color-border); border-radius: 8px; padding: 7px 9px; color: var(--color-text); background: #fff; font-size: 12px; }
.monthly-summary-student-card { padding: 17px; }
.monthly-summary-student-card .monthly-summary-class-card__header p span { display: inline; }
.monthly-summary-class-card { padding: 17px; }
.monthly-summary-class-card__header { display: flex; justify-content: space-between; gap: 10px; align-items: flex-start; }
.monthly-summary-class-card__header h3, .monthly-summary-class-fees h3, .monthly-summary-entry-form h3 { margin: 0; font-size: 15px; }
.monthly-summary-class-card__header p, .monthly-summary-class-fees h3 span { margin: 4px 0 0; color: var(--color-text-secondary); font-size: 12px; font-weight: 400; }
.monthly-summary-class-card__header > span { color: var(--color-text-secondary); font-size: 11px; white-space: nowrap; }
.monthly-summary-chart-pair { display: grid; grid-template-columns: 1.4fr .8fr; gap: 14px; margin-top: 16px; }
.monthly-summary-chart h4 { margin: 0 0 12px; color: var(--color-text-secondary); font-size: 12px; font-weight: 650; }
.monthly-summary-bars { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7px; height: 108px; border-bottom: 1px solid #dfe6e3; }
.monthly-summary-bar-column { display: grid; grid-template-rows: 18px 1fr 30px; justify-items: center; gap: 3px; min-width: 0; }
.monthly-summary-bar-column > strong { font-size: 11px; }
.monthly-summary-bar-track, .monthly-summary-score-track { display: flex; width: 24px; height: 100%; align-items: flex-end; overflow: hidden; border-radius: 6px 6px 0 0; background: #f0f4f2; }
.monthly-summary-bar { display: block; width: 100%; min-height: 3px; border-radius: 5px 5px 0 0; }
.monthly-summary-bar--present { background: #198754; }.monthly-summary-bar--late { background: #e7a43e; }.monthly-summary-bar--absent { background: #c95050; }.monthly-summary-bar--excused { background: #8f9d99; }
.monthly-summary-bar-column small { color: var(--color-text-secondary); font-size: 9px; text-align: center; }
.monthly-summary-chart > p { margin: 8px 0 0; color: var(--color-text-secondary); font-size: 11px; }
.monthly-summary-score-chart { display: grid; justify-items: center; grid-template-rows: 22px 1fr 20px; gap: 5px; height: 108px; }
.monthly-summary-score-chart > strong { color: #326eaf; font-size: 15px; }
.monthly-summary-score-track { width: 36px; }.monthly-summary-score-track span { display: block; width: 100%; border-radius: 5px 5px 0 0; background: linear-gradient(#82b3ec, #477dc0); }
.monthly-summary-score-chart small { color: var(--color-text-secondary); font-size: 10px; white-space: nowrap; }
.monthly-summary-table-wrap { overflow-x: auto; width: 100%; }
.monthly-summary-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.monthly-summary-table th { color: var(--color-text-secondary); font-size: 10px; font-weight: 650; text-align: left; white-space: nowrap; }
.monthly-summary-table th, .monthly-summary-table td { border-bottom: 1px solid #edf1ef; padding: 10px 8px; vertical-align: middle; }
.monthly-summary-table tbody tr:last-child td { border-bottom: 0; }
.monthly-summary-table td { white-space: nowrap; }
.monthly-summary-table td small { display: block; margin-top: 3px; color: var(--color-text-secondary); font-size: 10px; }
.monthly-summary-table-empty { padding: 20px !important; color: var(--color-text-secondary); text-align: center; white-space: normal !important; }
.monthly-summary-rate-editor, .monthly-summary-payment-editor, .monthly-summary-row-actions { display: flex; gap: 5px; align-items: center; }
.monthly-summary-rate-editor input, .monthly-summary-payment-editor input { width: 112px; min-width: 82px; border: 1px solid var(--color-border); border-radius: 7px; padding: 6px 7px; font-size: 12px; }
.monthly-summary-payment-editor input { width: 100px; }
.monthly-summary-class-fees + .monthly-summary-class-fees { margin-top: 18px; }
.monthly-summary-class-fees h3 { margin: 0 0 10px; }.monthly-summary-class-fees h3 span { margin-left: 6px; }
.monthly-summary-class-tuition-controls { display: grid; grid-template-columns: minmax(220px, .8fr) minmax(300px, 1.2fr); gap: 14px; margin: 0 0 12px; border: 1px solid #e7eeeb; border-radius: 10px; padding: 12px; background: #fbfdfc; }
.monthly-summary-class-tuition-controls > div { display: grid; align-content: start; gap: 6px; }
.monthly-summary-class-tuition-controls label { color: var(--color-text-secondary); font-size: 11px; font-weight: 650; }
.monthly-summary-class-tuition-controls select { min-height: 34px; border: 1px solid var(--color-border); border-radius: 7px; padding: 5px 8px; color: var(--color-text); background: #fff; font-size: 12px; }
.monthly-summary-class-tuition-controls__discount .monthly-summary-rate-editor { flex-wrap: wrap; }
.monthly-summary-class-tuition-controls__discount .monthly-summary-rate-editor input { width: 75px; min-width: 65px; }
.monthly-summary-tuition-classes { display: grid; gap: 10px; margin-top: 14px; }
.monthly-summary-tuition-class { overflow: hidden; border: 1px solid #dce8e4; border-radius: 12px; background: #fff; }
.monthly-summary-tuition-class__summary { display: grid; width: 100%; grid-template-columns: minmax(0, 1fr) auto auto; gap: 16px; align-items: center; border: 0; padding: 14px 16px; color: var(--color-text); background: #f8fbfa; text-align: left; }
.monthly-summary-tuition-class__summary:hover { background: #f1f8f5; }
.monthly-summary-tuition-class__name, .monthly-summary-tuition-class__amount { display: grid; gap: 3px; }
.monthly-summary-tuition-class__name strong, .monthly-summary-tuition-class__amount strong { font-size: 13px; }
.monthly-summary-tuition-class__name small, .monthly-summary-tuition-class__amount small { color: var(--color-text-secondary); font-size: 11px; }
.monthly-summary-tuition-class__chevron { color: var(--color-text-secondary); transform: rotate(90deg); transition: transform .15s ease; }
.monthly-summary-tuition-class__chevron--open { transform: rotate(-90deg); }
.monthly-summary-tuition-class__details { border-top: 1px solid #e9efed; padding: 14px; }
.monthly-summary-prepaid-status { display: flex; grid-column: 1 / -1; align-items: center; justify-content: space-between; gap: 12px; border-radius: 9px; padding: 10px 12px; color: #195f4d; background: #edf8f3; font-size: 12px; }
.monthly-summary-prepaid-status p { margin: 0; }
.monthly-summary-prepaid-status--provisional { color: #795719; background: #fff8e8; }
.monthly-summary-provisional-label { color: #916418; font-size: 10px; font-weight: 700; }
.monthly-summary-cash-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 9px; }
.monthly-summary-cash-grid--three { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-bottom: 14px; }
.monthly-summary-cash-grid article { display: grid; gap: 5px; border: 1px solid #e7eeeb; border-radius: 11px; padding: 11px; }
.monthly-summary-cash-grid strong { font-size: 14px; }.monthly-summary-cash-grid small { color: var(--color-text-secondary); font-size: 10px; }
.monthly-summary-negative { color: #be4040; }
.monthly-summary-payment-settings { display: flex; flex-wrap: wrap; gap: 12px; margin: 16px 0; }
.monthly-summary-payment-settings label, .monthly-summary-entry-form label { display: grid; gap: 5px; color: var(--color-text-secondary); font-size: 11px; }
.monthly-summary-payment-settings input, .monthly-summary-payment-settings select, .monthly-summary-entry-form input, .monthly-summary-entry-form select { min-height: 36px; border: 1px solid var(--color-border); border-radius: 8px; padding: 6px 9px; color: var(--color-text); background: #fff; font-size: 12px; }
.monthly-summary-missing-note { margin: 0 0 14px; border-left: 3px solid #d59c39; padding: 7px 10px; color: #795719; background: #fff8e8; font-size: 11px; }
.monthly-summary-entry-form { margin: 18px 0; border: 1px solid #e7eeeb; border-radius: 13px; padding: 15px; background: #fbfdfc; }
.monthly-summary-entry-form h3 { margin-bottom: 12px; }
.monthly-summary-entry-form__grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.monthly-summary-entry-form__description { grid-column: span 2; }
.monthly-summary-entry-form__actions { display: flex; gap: 8px; margin-top: 12px; }
.monthly-summary-direction { display: inline-flex; border-radius: 999px; padding: 4px 8px; font-size: 10px; font-weight: 700; }
.monthly-summary-direction--income { color: #186a4f; background: #e9f7ef; }.monthly-summary-direction--expense { color: #a33b3b; background: #fff0ef; }
.monthly-summary-feedback { margin: 0; border-radius: 10px; padding: 10px 12px; color: #176348; background: #eaf7ef; font-size: 12px; }
.monthly-summary-feedback--error { color: #8b3636; background: #fff0ef; }
.monthly-summary-empty-note { display: flex; align-items: flex-start; gap: 10px; border: 1px solid #d8e8e3; border-radius: 13px; padding: 13px 15px; color: #315f54; background: #f1f8f5; font-size: 13px; }
.monthly-summary-empty-note :deep(.app-icon) { flex: 0 0 auto; }
@media (max-width: 1100px) { .monthly-summary-cash-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 900px) { .monthly-summary-status-grid, .monthly-summary-attendance-overview { grid-template-columns: repeat(2, minmax(0, 1fr)); }.monthly-summary-activity-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }.monthly-summary-class-grid { grid-template-columns: 1fr; }.monthly-summary-entry-form__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 767.98px) {
  .monthly-summary-page { gap: 13px; }.monthly-summary-controls { width: 100%; }.monthly-summary-controls__input { min-width: 0; flex: 1; }.monthly-summary-controls__refresh { padding-inline: 10px; }.monthly-summary-controls__export { flex: 1; }
  .monthly-summary-session-card, .monthly-summary-panel { border-radius: 15px; padding: 16px; }.monthly-summary-status-grid { gap: 8px; }.monthly-summary-status { grid-template-columns: auto 1fr auto; gap: 6px; padding: 11px 9px; }.monthly-summary-status__label { font-size: 11px; }
  .monthly-summary-section-heading { align-items: flex-start; }.monthly-summary-section-heading > .btn { white-space: nowrap; font-size: 11px; }.monthly-summary-class-tuition-controls { grid-template-columns: 1fr; }.monthly-summary-tuition-class__summary { grid-template-columns: minmax(0, 1fr) auto; gap: 8px; padding: 12px; }.monthly-summary-tuition-class__amount { grid-column: 1; grid-row: 2; }.monthly-summary-tuition-class__chevron { grid-column: 2; grid-row: 1 / span 2; }.monthly-summary-prepaid-status { align-items: flex-start; flex-direction: column; }
  .monthly-summary-navigation { grid-template-columns: 1fr; gap: 10px; }.monthly-summary-navigation__group { max-width: none; }
  .monthly-summary-student-filters { grid-template-columns: 1fr; }.monthly-summary-cash-grid, .monthly-summary-cash-grid--three { grid-template-columns: repeat(2, minmax(0, 1fr)); }.monthly-summary-entry-form__grid { grid-template-columns: 1fr 1fr; }.monthly-summary-entry-form__description { grid-column: span 2; }
}
@media (max-width: 430px) { .monthly-summary-controls__refresh-label { display: none; } }
</style>
