<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import AppIcon from '@/app/components/AppIcon.vue'
import AppPageHeader from '@/app/components/AppPageHeader.vue'
import AppState from '@/app/components/AppState.vue'
import {
  archiveMonthlyFinanceEntry,
  copyPreviousMonthlyFinanceRates,
  createMonthlyFinanceEntry,
  confirmMonthlyPrepaidSchedule,
  applyMonthlyFinanceBatch,
  setCompletedSessionTimesheetDecision,
  updateMonthlyFinanceEntry,
  type MonthlyFinanceDirection,
  type MonthlyFinanceBatchInput,
  type MonthlyFinancePaymentMethod,
} from '@/services/commands'
import { getMonthlyFinanceSummary, getMonthlyLearningSummary, getMonthlySummary } from '@/services/data-queries'
import type { AttendanceStatus, SessionStatus } from '@/shared/types/domain'
import type { MonthlyFinanceEntry, MonthlySummary, MonthlySummaryPerformance, MonthlySummaryStaffPay, MonthlySummaryStaffSession, MonthlySummaryStudentFee } from '@/shared/utils/monthly-summary'
import { downloadMonthlyClassTuitionWorkbook, downloadMonthlySummaryWorkbook } from '@/modules/admin/utils/monthly-summary-export'
import { downloadMonthlyClassTuitionPng } from '@/modules/admin/utils/monthly-class-tuition-image'
import { downloadMonthlyStaffPayPng, downloadMonthlyStaffPayWorkbook, type MonthlyStaffPayView } from '@/modules/admin/utils/monthly-staff-pay-export'
import { groupMonthlyStaffCalendar, groupMonthlyStaffPays } from '@/modules/admin/utils/monthly-staff-pay'
import { normalizeAppError } from '@/shared/utils/errors'
import { formatBusinessDate, getBusinessDateKey, getMonthGridDateKeys, formatBusinessMonth, shiftCalendarMonth } from '@/shared/utils/session-calendar'
import { summarizeMonthlyExpenses, summarizeMonthlyFinancialEstimate } from '@/shared/utils/monthly-summary'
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

type MonthlyScreen = 'learning-class' | 'learning-student' | 'finance-overview' | 'finance-tuition' | 'finance-staff' | 'finance-cash'

const screen = computed<MonthlyScreen>(() => {
  if (route.path === monthlySummaryPaths.students) return 'learning-student'
  if (route.path === monthlySummaryPaths.accountingOverview) return 'finance-overview'
  if (route.path === monthlySummaryPaths.tuition) return 'finance-tuition'
  if (route.path === monthlySummaryPaths.staffPay) return 'finance-staff'
  if (route.path === monthlySummaryPaths.cashFlow) return 'finance-cash'
  return 'learning-class'
})
const screenHeading = computed(() => ({
  'learning-class': { title: 'Tình hình học tập theo lớp', description: 'Theo dõi buổi học, chuyên cần và điểm BTVN từng lớp.' },
  'learning-student': { title: 'Tình hình học tập theo học sinh', description: 'So sánh chuyên cần và điểm BTVN theo từng học sinh.' },
  'finance-overview': { title: 'Tổng quan kế toán', description: 'Tổng hợp dòng tiền thực tế, tạm tính thu chi đến cuối kỳ, công nợ và giao dịch.' },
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
const tuitionClassExportBusy = ref('')
const tuitionClassPngBusy = ref('')
const staffWorkbookBusy = ref(false)
const staffPngBusy = ref(false)
const staffPayView = ref<MonthlyStaffPayView>('calendar')
const expandedStaffIds = ref<string[]>([])
const editingStaffTimesheetKey = ref('')
const staffTimesheetEligibleDraft = ref(true)
const errorMessage = ref('')
const actionMessage = ref('')
const actionError = ref(false)
const actionBusy = ref(false)
const reportBusy = computed(() => actionBusy.value || exportBusy.value || tuitionClassExportBusy.value !== '' || tuitionClassPngBusy.value !== '' || staffWorkbookBusy.value || staffPngBusy.value)
const paymentDate = ref(defaultDateForMonth(selectedMonth.value))
const paymentMethod = ref<MonthlyFinancePaymentMethod>('CASH')
const studentRateDrafts = reactive<Record<string, string>>({})
const originalStudentRateDrafts = reactive<Record<string, string>>({})
const classTuitionRateDrafts = reactive<Record<string, string | number>>({})
const originalClassTuitionRateDrafts = reactive<Record<string, string>>({})
const tuitionDiscountDrafts = reactive<Record<string, string | number>>({})
const originalTuitionDiscountDrafts = reactive<Record<string, string>>({})
const tuitionAdjustmentDrafts = reactive<Record<string, string | number>>({})
const originalTuitionAdjustmentDrafts = reactive<Record<string, string>>({})
const tuitionAdjustmentReasonDrafts = reactive<Record<string, string>>({})
const originalTuitionAdjustmentReasonDrafts = reactive<Record<string, string>>({})
const tuitionModeDrafts = reactive<Record<string, 'POSTPAID' | 'PREPAID'>>({})
const originalTuitionModeDrafts = reactive<Record<string, 'POSTPAID' | 'PREPAID'>>({})
const expandedTuitionClasses = ref<string[]>([])
const staffRateDrafts = reactive<Record<string, string>>({})
const originalStaffRateDrafts = reactive<Record<string, string>>({})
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
let confirmedTransition: { path: string; month: string } | null = null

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
const staffPayPeople = computed(() => summary.value ? groupMonthlyStaffPays(summary.value) : [])
const staffCalendarSessionsByDate = computed(() => groupMonthlyStaffCalendar(summary.value?.staffSessions ?? []))
const staffCalendarWeeks = computed(() => {
  const days = getMonthGridDateKeys(`${selectedMonth.value}-01`).map((dateKey) => ({
    dateKey,
    inMonth: dateKey.startsWith(`${selectedMonth.value}-`),
    sessions: staffCalendarSessionsByDate.value.get(dateKey) ?? [],
  }))
  return Array.from({ length: days.length / 7 }, (_, index) => days.slice(index * 7, index * 7 + 7))
})
const expenseBreakdown = computed(() => summarizeMonthlyExpenses(summary.value?.financeEntries ?? []))
const financialEstimate = computed(() => summary.value ? summarizeMonthlyFinancialEstimate(summary.value) : null)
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

const financeEntries = computed(() => summary.value?.financeEntries ?? [])
const tuitionReceiptsThisMonth = computed(() => financeEntries.value
  .filter((entry) => entry.direction === 'INCOME' && entry.entry_type === 'TUITION_PAYMENT')
  .reduce((total, entry) => total + Number(entry.amount), 0))
const teacherPaymentsThisMonth = computed(() => financeEntries.value
  .filter((entry) => entry.direction === 'EXPENSE' && entry.entry_type === 'STAFF_PAYMENT')
  .reduce((total, entry) => total + Number(entry.amount), 0))
const provisionalTuitionTotal = computed(() => (summary.value?.tuitionClasses ?? [])
  .filter((row) => row.collectionMode === 'PREPAID' && !row.scheduleConfirmed)
  .reduce((total, row) => total + row.provisionalAmount, 0))

type BatchIssue = { key: string; label: string; message: string }
const preparedBatch = computed(() => {
  const result: MonthlyFinanceBatchInput = {
    month_key: selectedMonth.value,
    scope: screen.value === 'finance-staff' ? 'STAFF' : 'TUITION',
  }
  const issues: BatchIssue[] = []
  const invalid = (key: string, label: string, message: string) => issues.push({ key, label, message })
  let settingsCount = 0

  if (screen.value === 'finance-tuition' && summary.value) {
    result.student_tuition_adjustments = []
    for (const row of summary.value.studentFees) {
      const key = studentKey(row)
      const amountDraft = tuitionAdjustmentDrafts[key] ?? '0'
      const amount = signedMoneyDraft(amountDraft)
      const originalAmount = Number(originalTuitionAdjustmentDrafts[key] ?? '0')
      const reason = (tuitionAdjustmentReasonDrafts[key] ?? '').trim()
      const originalReason = originalTuitionAdjustmentReasonDrafts[key] ?? ''
      if (amount === null) {
        invalid(key, `${row.studentName} · ${row.classCode || row.className}`, 'Phụ thu/giảm phải là số nguyên VND, có thể nhập số âm.')
        continue
      }
      if (amount === 0) {
        if (originalAmount !== 0) result.student_tuition_adjustments.push({
          class_id: row.classId, student_id: row.studentId, adjustment_amount: 0, reason: '',
        })
        continue
      }
      if (!reason) {
        invalid(key, `${row.studentName} · ${row.classCode || row.className}`, 'Cần ghi lý do khi có phụ thu hoặc giảm học phí.')
        continue
      }
      if (reason.length > 500) {
        invalid(key, `${row.studentName} · ${row.classCode || row.className}`, 'Lý do tối đa 500 ký tự.')
        continue
      }
      if (amount !== originalAmount || reason !== originalReason) result.student_tuition_adjustments.push({
        class_id: row.classId, student_id: row.studentId, adjustment_amount: amount, reason,
      })
    }
    settingsCount += result.student_tuition_adjustments.length

    if (!usesClassSessionTuition.value) {
      result.student_rates = []
      for (const row of summary.value.studentFees) {
        const key = studentKey(row)
        const draft = studentRateDrafts[key] ?? ''
        if (String(draft) === originalStudentRateDrafts[key]) continue
        const amount = moneyDraft(draft)
        if (amount === null) invalid(key, `${row.studentName} · ${row.classCode || row.className}`, 'Nhập học phí tháng bằng số nguyên VND không âm.')
        else result.student_rates.push({ class_id: row.classId, student_id: row.studentId, monthly_fee: amount })
      }
      settingsCount += result.student_rates.length
    } else {
      result.class_tuition_rates = []
      for (const row of summary.value.tuitionClasses) {
        const draft = classTuitionRateDrafts[row.id] ?? ''
        if (String(draft) === originalClassTuitionRateDrafts[row.id]) continue
        const amount = moneyDraft(draft)
        if (amount === null) invalid(row.id, `${row.code || row.name} · giá học phí`, 'Nhập giá mỗi buổi bằng số nguyên VND không âm.')
        else result.class_tuition_rates.push({ class_id: row.id, session_fee: amount })
      }
      result.student_discounts = []
      for (const row of summary.value.studentFees) {
        const key = studentKey(row)
        const draft = tuitionDiscountDrafts[key] ?? ''
        if (String(draft) === originalTuitionDiscountDrafts[key]) continue
        const discount = draft === '' ? NaN : Number(draft)
        if (!Number.isSafeInteger(discount) || discount < 0 || discount > 100) {
          invalid(key, `${row.studentName} · ${row.classCode || row.className}`, 'Mức giảm phải là số nguyên từ 0 đến 100%.')
        } else result.student_discounts.push({ class_id: row.classId, student_id: row.studentId, discount_percent: discount })
      }
      result.collection_modes = []
      for (const row of summary.value.tuitionClasses) {
        const mode = tuitionModeDrafts[row.id] ?? row.collectionMode
        if (mode === originalTuitionModeDrafts[row.id]) continue
        if (row.amountPaid > 0) {
          invalid(row.id, `${row.code || row.name} · loại thu`, 'Không thể đổi loại thu sau khi lớp đã có giao dịch học phí.')
        } else result.collection_modes.push({ class_id: row.id, collection_mode: mode })
      }
      settingsCount += result.class_tuition_rates.length + result.student_discounts.length + result.collection_modes.length
    }

    result.payments = []
    for (const row of summary.value.studentFees) {
      const key = studentPaymentKey(row)
      const draft = paymentDrafts[key] ?? ''
      if (!hasEnteredDraft(draft)) continue
      const amount = moneyDraft(draft)
      const rateChanged = usesClassSessionTuition.value
        ? String(classTuitionRateDrafts[row.classId] ?? '') !== originalClassTuitionRateDrafts[row.classId]
          || String(tuitionDiscountDrafts[studentKey(row)] ?? '') !== originalTuitionDiscountDrafts[studentKey(row)]
          || tuitionAdjustmentChanged(row)
          || (tuitionModeDrafts[row.classId] ?? row.collectionMode) !== originalTuitionModeDrafts[row.classId]
        : String(studentRateDrafts[studentKey(row)] ?? '') !== originalStudentRateDrafts[studentKey(row)]
          || tuitionAdjustmentChanged(row)
      if (amount === null || amount < 1) invalid(key, `${row.studentName} · ${row.classCode || row.className}`, 'Số tiền thu phải là số nguyên VND lớn hơn 0.')
      else if (!row.rateId && !rateChanged) invalid(key, `${row.studentName} · ${row.classCode || row.className}`, 'Chưa có mức học phí cho dòng này.')
      else if (!rateChanged && (row.balance === null || amount > row.balance)) invalid(key, `${row.studentName} · ${row.classCode || row.className}`, 'Số tiền thu vượt số còn lại hiện tại.')
      else result.payments.push({ class_id: row.classId, student_id: row.studentId, amount })
    }
  }

  if (screen.value === 'finance-staff' && summary.value) {
    result.staff_rates = []
    for (const row of summary.value.staffPays) {
      const key = staffKey(row)
      const draft = staffRateDrafts[key] ?? ''
      if (String(draft) === originalStaffRateDrafts[key]) continue
      const amount = moneyDraft(draft)
      if (amount === null) invalid(key, `${row.staffName} · ${row.classCode || row.className}`, 'Nhập lương mỗi buổi bằng số nguyên VND không âm.')
      else result.staff_rates.push({ class_id: row.classId, staff_id: row.staffId, session_fee: amount })
    }
    settingsCount += result.staff_rates.length
    result.payments = []
    for (const row of summary.value.staffPays) {
      const key = staffPaymentKey(row)
      const draft = paymentDrafts[key] ?? ''
      if (!hasEnteredDraft(draft)) continue
      const amount = moneyDraft(draft)
      const rateChanged = String(staffRateDrafts[staffKey(row)] ?? '') !== originalStaffRateDrafts[staffKey(row)]
      if (amount === null || amount < 1) invalid(key, `${row.staffName} · ${row.classCode || row.className}`, 'Số tiền trả phải là số nguyên VND lớn hơn 0.')
      else if (!row.rateId && !rateChanged) invalid(key, `${row.staffName} · ${row.classCode || row.className}`, 'Chưa có mức lương cho dòng này.')
      else if (!rateChanged && (row.balance === null || amount > row.balance)) invalid(key, `${row.staffName} · ${row.classCode || row.className}`, 'Số tiền trả vượt số còn lại hiện tại.')
      else result.payments.push({ class_id: row.classId, staff_id: row.staffId, amount })
    }
  }

  const paymentCount = result.payments?.length ?? 0
  if (paymentCount) {
    result.transaction_date = paymentDate.value
    result.payment_method = paymentMethod.value
  }
  return {
    input: result,
    issues,
    settingsCount,
    paymentCount,
    paymentTotal: result.payments?.reduce((total, row) => total + row.amount, 0) ?? 0,
    operationCount: settingsCount + paymentCount,
  }
})
const hasPendingBatchDrafts = computed(() => preparedBatch.value.operationCount > 0 || preparedBatch.value.issues.length > 0)
const canSubmitBatch = computed(() => preparedBatch.value.operationCount > 0 && preparedBatch.value.issues.length === 0 && !actionBusy.value)

function formatRate(value: number | null) {
  return value === null ? '—' : `${percentageFormat.format(value * 100)}%`
}

function formatMoney(value: number | null | undefined) {
  return value === null || value === undefined ? '—' : `${moneyFormat.format(value)} ₫`
}

function formatBusinessTime(value: string | null | undefined) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(date)
}

function sessionStatusLabel(status: SessionStatus) {
  return sessionStatuses.find((item) => item.key === status)?.label ?? status
}

function toggleStaffBreakdown(staffId: string) {
  expandedStaffIds.value = expandedStaffIds.value.includes(staffId)
    ? expandedStaffIds.value.filter((id) => id !== staffId)
    : [...expandedStaffIds.value, staffId]
}

function completedStaffSessions(person: { sessions: MonthlySummaryStaffSession[] }) {
  return person.sessions.filter((session) => session.status === 'COMPLETED')
}

function staffSessionKey(session: MonthlySummaryStaffSession) {
  return `${session.sessionId}:${session.staffId}`
}

function staffTimesheetStatusLabel(status: MonthlySummaryStaffSession['timesheetStatus']) {
  if (status === 'APPROVED') return 'Đã duyệt · tính lương'
  if (status === 'PENDING') return 'Chờ duyệt · chưa tính'
  if (status === 'REJECTED') return 'Bị từ chối · chưa tính'
  if (status === 'REVOKED') return 'Đã thu hồi · chưa tính'
  return 'Chưa có chấm công · chưa tính'
}

function startEditingStaffTimesheet(session: MonthlySummaryStaffSession) {
  editingStaffTimesheetKey.value = staffSessionKey(session)
  staffTimesheetEligibleDraft.value = session.timesheetStatus === 'APPROVED'
}

function cancelEditingStaffTimesheet() {
  editingStaffTimesheetKey.value = ''
}

async function saveStaffTimesheetDecision(
  session: MonthlySummaryStaffSession,
  eligible: boolean,
  action: 'add' | 'edit' | 'remove',
) {
  if (!summary.value || session.status !== 'COMPLETED' || session.assignmentRole !== 'TEACHER' || reportBusy.value) return
  const label = action === 'add'
    ? session.timesheetStatus === null ? 'thêm chấm công và tính lương' : session.timesheetStatus === 'REVOKED' ? 'khôi phục chấm công và tính lương' : 'duyệt chấm công và tính lương'
    : action === 'remove' ? 'xóa chấm công khỏi lương' : eligible ? 'tính công' : 'không tính công'
  const fee = summary.value.staffPays.find((row) => row.classId === session.classId && row.staffId === session.staffId)?.sessionFee
  const effect = eligible
    ? fee === null || fee === undefined ? 'Buổi này chưa có mức lương, nên chưa thể cộng tiền phải trả.' : `Tiền phải trả tăng ${formatMoney(fee)}.`
    : 'Tiền phải trả sẽ giảm theo buổi này.'
  if (!window.confirm(`Xác nhận ${label} cho ${session.staffName} · ${session.className} ngày ${formatBusinessDate(getBusinessDateKey(session.scheduledStartAt))}? ${effect}`)) return

  const monthKey = selectedMonth.value
  actionBusy.value = true
  actionMessage.value = ''
  actionError.value = false
  try {
    await setCompletedSessionTimesheetDecision({ session_id: session.sessionId, staff_id: session.staffId, eligible })
    editingStaffTimesheetKey.value = ''
    const loaded = await load(monthKey)
    if (!loaded || summary.value?.monthKey !== monthKey) {
      actionMessage.value = 'Đã lưu quyết định chấm công nhưng chưa tải lại được lương. Hãy bấm Cập nhật lương.'
      actionError.value = true
      return
    }
    actionMessage.value = eligible
      ? `Đã duyệt chấm công cho ${session.staffName}; lương tháng ${monthKey} đã được tính lại.`
      : `Đã gỡ chấm công tính lương của ${session.staffName}; lịch sử chấm công được giữ lại.`
  } catch (error) {
    actionMessage.value = normalizeAppError(error, 'Không cập nhật được chấm công. Vui lòng tải lại lương rồi thử lại.').message
    actionError.value = true
  } finally {
    actionBusy.value = false
  }
}

function moneyDraft(value: string | number | undefined): number | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? value : null
  if (value === undefined) return null
  if (!value.trim()) return null
  const number = Number(value)
  return Number.isSafeInteger(number) && number >= 0 ? number : null
}

function signedMoneyDraft(value: string | number | undefined): number | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) ? value : null
  if (value === undefined) return null
  if (!value.trim()) return 0
  const number = Number(value)
  return Number.isSafeInteger(number) ? number : null
}

function hasEnteredDraft(value: string | number | undefined) {
  return value !== undefined && value !== '' && !(typeof value === 'string' && value.trim() === '')
}

function rateWidth(value: number | null) {
  if (value === null) return '0%'
  return `${Math.min(100, Math.max(0, value * 100))}%`
}

function studentKey(row: MonthlySummaryStudentFee) { return `${row.classId}:${row.studentId}` }
function tuitionAdjustmentChanged(row: MonthlySummaryStudentFee) {
  const key = studentKey(row)
  const amount = signedMoneyDraft(tuitionAdjustmentDrafts[key] ?? '0')
  const originalAmount = Number(originalTuitionAdjustmentDrafts[key] ?? '0')
  const reason = (tuitionAdjustmentReasonDrafts[key] ?? '').trim()
  return amount !== originalAmount || (amount !== 0 && reason !== (originalTuitionAdjustmentReasonDrafts[key] ?? ''))
}
function staffKey(row: MonthlySummaryStaffPay) { return `${row.classId}:${row.staffId}` }
function studentPaymentKey(row: MonthlySummaryStudentFee) { return `${row.billingModel}:${row.classId}:${row.studentId}` }
function staffPaymentKey(row: MonthlySummaryStaffPay) { return row.rateId ?? `staff:${staffKey(row)}` }

function clearRecord(record: Record<string, unknown>) {
  for (const key of Object.keys(record)) delete record[key]
}

function syncDrafts(result: MonthlySummary) {
  for (const record of [studentRateDrafts, originalStudentRateDrafts, classTuitionRateDrafts, originalClassTuitionRateDrafts,
    tuitionDiscountDrafts, originalTuitionDiscountDrafts, tuitionModeDrafts, originalTuitionModeDrafts,
    tuitionAdjustmentDrafts, originalTuitionAdjustmentDrafts, tuitionAdjustmentReasonDrafts, originalTuitionAdjustmentReasonDrafts,
    staffRateDrafts, originalStaffRateDrafts, paymentDrafts]) clearRecord(record)
  for (const row of result.studentFees) {
    const key = studentKey(row)
    studentRateDrafts[key] = row.monthlyFee === null ? '' : String(row.monthlyFee)
    originalStudentRateDrafts[key] = studentRateDrafts[key]
    tuitionDiscountDrafts[key] = String(row.discountPercent)
    originalTuitionDiscountDrafts[key] = String(row.discountPercent)
    tuitionAdjustmentDrafts[key] = String(row.adjustmentAmount)
    originalTuitionAdjustmentDrafts[key] = String(row.adjustmentAmount)
    tuitionAdjustmentReasonDrafts[key] = row.adjustmentReason ?? ''
    originalTuitionAdjustmentReasonDrafts[key] = row.adjustmentReason ?? ''
    paymentDrafts[studentPaymentKey(row)] = ''
  }
  for (const rate of result.classTuitionRates) {
    classTuitionRateDrafts[rate.classId] = String(rate.sessionFee)
    originalClassTuitionRateDrafts[rate.classId] = String(rate.sessionFee)
  }
  for (const classRow of result.tuitionClasses) {
    const sessionFee = classRow.sessionFee === null ? '' : String(classRow.sessionFee)
    classTuitionRateDrafts[classRow.id] ??= sessionFee
    originalClassTuitionRateDrafts[classRow.id] ??= sessionFee
    tuitionModeDrafts[classRow.id] = classRow.collectionMode
    originalTuitionModeDrafts[classRow.id] = classRow.collectionMode
  }
  for (const row of result.staffPays) {
    const key = staffKey(row)
    staffRateDrafts[key] = row.sessionFee === null ? '' : String(row.sessionFee)
    originalStaffRateDrafts[key] = staffRateDrafts[key]
    paymentDrafts[staffPaymentKey(row)] = ''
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
  requestMonthChange(shiftCalendarMonth(`${selectedMonth.value}-01`, amount).slice(0, 7))
}

function confirmPendingDrafts(action: string) {
  if (!hasPendingBatchDrafts.value) return true
  const count = preparedBatch.value.operationCount || preparedBatch.value.issues.length
  return window.confirm(`Có ${count} thay đổi chưa gửi. Bỏ bản nháp để ${action}?`)
}

function requestMonthChange(monthKey: string) {
  if (!monthKey || monthKey === selectedMonth.value || !/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) return
  if (!confirmPendingDrafts('chuyển tháng')) return
  confirmedTransition = { path: route.path, month: monthKey }
  selectedMonth.value = monthKey
}

const monthInput = computed({
  get: () => selectedMonth.value,
  set: (monthKey: string) => requestMonthChange(monthKey),
})

async function refreshSummary() {
  if (!confirmPendingDrafts('làm mới dữ liệu')) return
  await load()
}

async function updateTuitionSummary() {
  if (loading.value || reportBusy.value) return
  if (!confirmPendingDrafts('cập nhật học phí')) return
  const monthKey = selectedMonth.value
  const loaded = await load(monthKey)
  if (!loaded || monthKey !== selectedMonth.value || summary.value?.monthKey !== monthKey) return
  const studentCount = summary.value.studentFees.length
  const billableSessionCount = summary.value.studentFees.reduce((total, row) => total + (
    row.billingModel === 'CLASS_SESSION' ? row.billableSessionCount : row.eligibleSessionCount
  ), 0)
  actionMessage.value = `Đã cập nhật học phí tháng ${monthKey}: ${studentCount} lượt học sinh, ${billableSessionCount} lượt buổi tính phí.`
  actionError.value = false
}

async function updateStaffPaySummary() {
  if (loading.value || reportBusy.value) return
  if (!confirmPendingDrafts('cập nhật lương')) return
  const monthKey = selectedMonth.value
  actionMessage.value = ''
  actionError.value = false
  const loaded = await load(monthKey)
  if (!loaded || monthKey !== selectedMonth.value || summary.value?.monthKey !== monthKey) return
  const approvedSessionCount = summary.value.staffSessions.filter((session) =>
    session.status === 'COMPLETED' && session.timesheetStatus === 'APPROVED'
  ).length
  actionMessage.value = `Đã cập nhật lương tháng ${monthKey}: ${approvedSessionCount} buổi chấm công đã duyệt, phải trả ${formatMoney(summary.value.staffDueTotal)}.`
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

async function exportTuitionClassWorkbook(classId: string) {
  if (!summary.value || reportBusy.value || hasPendingBatchDrafts.value || loading.value) return
  const monthKey = selectedMonth.value
  tuitionClassExportBusy.value = classId
  actionMessage.value = ''
  actionError.value = false
  try {
    const savedSummary = await getMonthlySummary(monthKey)
    await downloadMonthlyClassTuitionWorkbook(savedSummary, classId)
    const classRow = savedSummary.tuitionClasses.find((row) => row.id === classId)
    actionMessage.value = `Đã tạo Excel học phí lớp ${classRow?.code || classRow?.name || ''} tháng ${monthKey}.`
  } catch (error) {
    actionMessage.value = normalizeAppError(error, 'Không xuất được Excel học phí lớp. Vui lòng thử lại.').message
    actionError.value = true
  } finally {
    tuitionClassExportBusy.value = ''
  }
}

async function exportTuitionClassPng(classId: string) {
  if (!summary.value || reportBusy.value || hasPendingBatchDrafts.value || loading.value) return
  const monthKey = selectedMonth.value
  tuitionClassPngBusy.value = classId
  actionMessage.value = ''
  actionError.value = false
  try {
    const savedSummary = await getMonthlySummary(monthKey)
    await downloadMonthlyClassTuitionPng(savedSummary, classId)
    const classRow = savedSummary.tuitionClasses.find((row) => row.id === classId)
    actionMessage.value = `Đã tạo ảnh PNG học phí lớp ${classRow?.code || classRow?.name || ''} tháng ${monthKey}.`
  } catch (error) {
    actionMessage.value = normalizeAppError(error, 'Không xuất được ảnh PNG học phí lớp. Vui lòng thử lại hoặc tải Excel.').message
    actionError.value = true
  } finally {
    tuitionClassPngBusy.value = ''
  }
}

async function exportStaffWorkbook() {
  if (!summary.value || reportBusy.value || hasPendingBatchDrafts.value) return
  staffWorkbookBusy.value = true
  actionMessage.value = ''
  actionError.value = false
  try {
    await downloadMonthlyStaffPayWorkbook(summary.value)
    actionMessage.value = `Đã tạo Excel lương và lịch phân công tháng ${selectedMonth.value}.`
  } catch (error) {
    actionMessage.value = normalizeAppError(error, 'Không xuất được Excel lương. Vui lòng thử lại.').message
    actionError.value = true
  } finally {
    staffWorkbookBusy.value = false
  }
}

async function exportStaffPng() {
  if (!summary.value || reportBusy.value || hasPendingBatchDrafts.value) return
  staffPngBusy.value = true
  actionMessage.value = ''
  actionError.value = false
  try {
    await downloadMonthlyStaffPayPng(summary.value, staffPayView.value)
    actionMessage.value = `Đã tạo ảnh ${staffPayView.value === 'calendar' ? 'lịch phân công' : 'danh sách lương'} tháng ${selectedMonth.value}.`
  } catch (error) {
    actionMessage.value = normalizeAppError(error, 'Không xuất được ảnh lương. Vui lòng thử lại.').message
    actionError.value = true
  } finally {
    staffPngBusy.value = false
  }
}

async function runAction(action: () => Promise<unknown>, successMessage: string | ((result: any) => string)) {
  if (!confirmPendingDrafts('tiếp tục thao tác này')) return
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

function rowLabelForBatchError(details: Record<string, unknown>) {
  const itemType = String(details.item_type ?? '')
  const key = String(details.row_key ?? '')
  if (itemType === 'class_tuition_rate' || itemType === 'collection_mode') {
    const row = summary.value?.tuitionClasses.find((item) => item.id === key)
    return row ? `${row.code || row.name} · ${itemType === 'collection_mode' ? 'loại thu' : 'giá học phí'}` : key
  }
  if (itemType === 'staff_rate' || itemType === 'staff_payment') {
    const row = (summary.value?.staffPays ?? []).find((item) => `${item.classId}:${item.staffId}` === key)
    return row ? `${row.staffName} · ${row.classCode || row.className}` : key
  }
  if (itemType === 'student_rate' || itemType === 'student_discount' || itemType === 'tuition_payment') {
    const row = (summary.value?.studentFees ?? []).find((item) => `${item.classId}:${item.studentId}` === key)
    return row ? `${row.studentName} · ${row.classCode || row.className}` : key
  }
  return key
}

const batchReasonMessages: Record<string, string> = {
  PAYMENT_EXCEEDS_BALANCE: 'số tiền vượt công nợ sau khi áp dụng mức mới',
  NO_OUTSTANDING_BALANCE: 'dòng này không còn công nợ',
  TUITION_RATE_NOT_FOUND: 'chưa có mức học phí hợp lệ',
  STAFF_RATE_NOT_FOUND: 'chưa có mức lương hợp lệ',
  TUITION_COLLECTION_MODE_LOCKED: 'không thể đổi loại thu sau khi đã phát sinh giao dịch',
  PREPAID_SCHEDULE_NOT_CONFIRMED: 'cần chốt lịch thu trước riêng trước khi ghi thu',
  STUDENT_NOT_IN_CLASS_MONTH: 'học sinh không có membership hiệu lực trong kỳ',
  STAFF_NOT_ASSIGNED_TO_CLASS: 'nhân sự không được phân công trong tháng',
}

async function submitBatch() {
  if (!canSubmitBatch.value) return
  actionBusy.value = true
  actionMessage.value = ''
  actionError.value = false
  try {
    const result = await applyMonthlyFinanceBatch(preparedBatch.value.input)
    const loaded = await load()
    actionMessage.value = loaded
      ? `Đã gửi một lần: ${result.saved_settings} thiết lập, ${result.saved_payments} khoản thanh toán${result.saved_payments ? ` (${formatMoney(result.payment_total)})` : ''}.`
      : 'Đã lưu toàn bộ thay đổi nhưng chưa tải lại được số liệu.'
    actionError.value = !loaded
  } catch (error) {
    const details = error && typeof error === 'object' && 'details' in error
      ? (error as { details?: unknown }).details
      : undefined
    if (details && typeof details === 'object') {
      const detail = details as Record<string, unknown>
      const label = rowLabelForBatchError(detail)
      const reason = batchReasonMessages[String(detail.reason_code ?? '')] ?? 'dữ liệu đã thay đổi hoặc không hợp lệ'
      actionMessage.value = `Không có thay đổi nào được lưu. Dòng ${label}: ${reason}. Sửa bản nháp rồi gửi lại.`
    } else {
      actionMessage.value = normalizeAppError(error, 'Không gửi được dữ liệu. Không có thay đổi nào được lưu.').message
    }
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

async function confirmPrepaidSchedule(classId: string) {
  await runAction(() => confirmMonthlyPrepaidSchedule({ month_key: selectedMonth.value, class_id: classId }), 'Đã chốt lịch thu trước cho lớp.')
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
watch(() => route.path, () => { void load() })
onBeforeRouteUpdate((to, from) => {
  const nextMonth = monthFromRoute(to.query.month) ?? selectedMonth.value
  if (confirmedTransition?.path === to.path && confirmedTransition.month === nextMonth) {
    confirmedTransition = null
    return true
  }
  if (!hasPendingBatchDrafts.value) return true
  if (to.path === from.path && nextMonth === selectedMonth.value) return true
  const action = to.path !== from.path ? 'mở báo cáo khác' : 'chuyển tháng'
  return confirmPendingDrafts(action)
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
          <input id="monthly-summary-month" v-model="monthInput" class="form-control monthly-summary-controls__input" type="month" :disabled="loading || reportBusy" />
          <button class="btn btn-outline-primary" type="button" aria-label="Tháng sau" :disabled="loading || reportBusy" @click="changeMonth(1)">
            <AppIcon name="chevron" :size="16" class="monthly-summary-controls__next" />
          </button>
          <button class="btn btn-outline-primary monthly-summary-controls__refresh" type="button" aria-label="Làm mới tổng kết" :disabled="loading || reportBusy" @click="refreshSummary">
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
    <AppState v-else-if="errorMessage" kind="error" title="Chưa tải được tổng kết" :message="errorMessage" @retry="refreshSummary" />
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

      <template v-if="screen === 'finance-overview'">
        <section class="monthly-summary-panel" aria-labelledby="monthly-summary-accounting-title">
          <div class="monthly-summary-section-heading">
            <div><p class="monthly-summary-eyebrow">Dòng tiền theo ngày giao dịch</p><h2 id="monthly-summary-accounting-title">Tài chính thực tế · {{ selectedMonthLabel }}</h2></div>
          </div>
          <div class="monthly-summary-cash-grid monthly-summary-cash-grid--five">
            <article><span>Tổng thu thực tế</span><strong>{{ formatMoney(summary.incomeTotal) }}</strong></article>
            <article><span>Tổng chi thực tế</span><strong>{{ formatMoney(summary.expenseTotal) }}</strong></article>
            <article><span>Thu còn lại sau chi phí</span><strong :class="{ 'monthly-summary-negative': summary.financeBalance < 0 }">{{ formatMoney(summary.financeBalance) }}</strong></article>
            <article><span>Trong đó · thu học phí</span><strong>{{ formatMoney(tuitionReceiptsThisMonth) }}</strong><small>Đã nằm trong tổng thu</small></article>
            <article><span>Trong đó · trả lương giáo viên</span><strong>{{ formatMoney(teacherPaymentsThisMonth) }}</strong><small>Đã nằm trong tổng chi</small></article>
          </div>
          <p class="monthly-summary-footnote">Các khoản trên lấy theo ngày giao dịch trong {{ selectedMonthLabel }}. Thu học phí và trả lương là phần cấu thành của tổng thu/chi, không cộng thêm lần nữa.</p>
          <div class="monthly-summary-expense-breakdown" aria-labelledby="monthly-summary-expense-breakdown-title">
            <div class="monthly-summary-section-heading"><div><p class="monthly-summary-eyebrow">Phân bổ chi phí</p><h3 id="monthly-summary-expense-breakdown-title">Tỷ trọng theo danh mục</h3></div><span class="monthly-summary-section-note">Trên tổng chi thực tế</span></div>
            <div class="monthly-summary-table-wrap">
              <table class="monthly-summary-table">
                <thead><tr><th>Danh mục</th><th>Số tiền</th><th>Tỷ trọng tổng chi</th></tr></thead>
                <tbody>
                  <tr v-for="row in expenseBreakdown" :key="`expense-share:${row.category}`">
                    <td data-label="Danh mục">{{ row.category }}</td><td data-label="Số tiền">{{ formatMoney(row.amount) }}</td>
                    <td data-label="Tỷ trọng tổng chi"><div class="monthly-summary-expense-share"><span class="monthly-summary-expense-share__track"><span :style="{ width: `${row.share * 100}%` }"></span></span><strong>{{ formatRate(row.share) }}</strong></div></td>
                  </tr>
                  <tr v-if="!expenseBreakdown.length"><td colspan="3" class="monthly-summary-table-empty">Tháng này chưa ghi nhận khoản chi thực tế.</td></tr>
                </tbody>
              </table>
            </div>
          </div>
          <p v-if="missingStaffRateCount" class="monthly-summary-missing-note">Có {{ missingStaffRateCount }} mức lương/buổi chưa nhập; tổng lương theo kỳ hiện chỉ phản ánh các dòng đã đủ mức.</p>
        </section>

        <section v-if="financialEstimate" class="monthly-summary-panel" aria-labelledby="monthly-summary-estimate-title">
          <div class="monthly-summary-section-heading">
            <div><p class="monthly-summary-eyebrow">Ước lượng đến cuối kỳ</p><h2 id="monthly-summary-estimate-title">Tạm tính · {{ selectedMonthLabel }}</h2></div>
          </div>
          <div class="monthly-summary-cash-grid monthly-summary-cash-grid--three">
            <article>
              <span>Thu dự kiến</span><strong>{{ formatMoney(financialEstimate.incomeTotal) }}</strong>
              <small>Học phí {{ formatMoney(financialEstimate.tuitionTotal) }} · Thu khác đã ghi {{ formatMoney(financialEstimate.otherIncomeTotal) }}</small>
            </article>
            <article>
              <span>Chi dự kiến</span><strong>{{ formatMoney(financialEstimate.expenseTotal) }}</strong>
              <small>Lương {{ formatMoney(financialEstimate.staffTotal) }} · Chi khác đã ghi {{ formatMoney(financialEstimate.otherExpenseTotal) }}</small>
            </article>
            <article>
              <span>Còn lại dự kiến</span>
              <strong :class="{ 'monthly-summary-negative': financialEstimate.netTotal !== null && financialEstimate.netTotal < 0 }">{{ formatMoney(financialEstimate.netTotal) }}</strong>
              <small>{{ financialEstimate.isComplete ? 'Thu dự kiến trừ chi dự kiến' : 'Chưa đủ dữ liệu để tính số ròng' }}</small>
            </article>
          </div>
          <p class="monthly-summary-footnote">Học phí và lương tính theo lịch buổi hiện có cùng mức giá đã nhập; lớp thu trước được gắn với kỳ dịch vụ tháng kế tiếp. Thu chi thủ công lấy theo tháng giao dịch. Giao dịch thu học phí/trả lương đã được tính trong mức phí dự kiến và không cộng lần hai; khoản chưa ghi nhận không được ước đoán.</p>
          <p v-if="!financialEstimate.isComplete" class="monthly-summary-missing-note">
            Ước tính chưa đầy đủ
            <span v-if="financialEstimate.missingTuitionRateCount">· thiếu mức học phí của {{ financialEstimate.missingTuitionRateCount }} học sinh</span>
            <span v-if="financialEstimate.missingStaffRateCount">· thiếu mức lương của {{ financialEstimate.missingStaffRateCount }} nhân sự/lớp</span>
            <span v-if="financialEstimate.unconfirmedPrepaidClassCount">· {{ financialEstimate.unconfirmedPrepaidClassCount }} lớp thu trước chưa chốt lịch; khoản này chưa cộng vào thu dự kiến</span>
            <span v-if="financialEstimate.unconfirmedPrepaidClassCount && financialEstimate.provisionalTuitionTotal > 0">· Giá trị tạm tính hiện có {{ formatMoney(financialEstimate.provisionalTuitionTotal) }}</span>
          </p>

          <div class="monthly-summary-expense-breakdown" aria-labelledby="monthly-summary-estimate-expenses-title">
            <div class="monthly-summary-section-heading"><div><p class="monthly-summary-eyebrow">Chi phí đã biết</p><h3 id="monthly-summary-estimate-expenses-title">Tỷ trọng chi dự kiến</h3></div><span class="monthly-summary-section-note">Trên tổng chi đã tính</span></div>
            <div class="monthly-summary-table-wrap">
              <table class="monthly-summary-table">
                <thead><tr><th>Danh mục</th><th>Số tiền</th><th>Tỷ trọng chi</th></tr></thead>
                <tbody>
                  <tr v-for="row in financialEstimate.expenseBreakdown" :key="`estimate-expense-share:${row.category}`">
                    <td data-label="Danh mục">{{ row.category }}</td><td data-label="Số tiền">{{ formatMoney(row.amount) }}</td>
                    <td data-label="Tỷ trọng chi"><div class="monthly-summary-expense-share"><span class="monthly-summary-expense-share__track"><span :style="{ width: `${row.share * 100}%` }"></span></span><strong>{{ formatRate(row.share) }}</strong></div></td>
                  </tr>
                  <tr v-if="!financialEstimate.expenseBreakdown.length"><td colspan="3" class="monthly-summary-table-empty">Chưa có chi phí theo lịch buổi hoặc khoản chi thủ công đã ghi.</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="monthly-summary-estimate-detail">
            <div class="monthly-summary-section-heading"><div><p class="monthly-summary-eyebrow">Theo học sinh và lớp</p><h3>Học phí dự kiến</h3></div><span class="monthly-summary-section-note">{{ financialEstimate.tuitionRows.length }} dòng</span></div>
            <div class="monthly-summary-table-wrap">
              <table class="monthly-summary-table">
                <thead><tr><th>Kỳ dịch vụ</th><th>Lớp</th><th>Học sinh</th><th>Loại thu</th><th>Buổi đủ điều kiện</th><th>Buổi tính phí</th><th>Buổi bù</th><th>Mức phí</th><th>Giảm giá</th><th>Tạm tính</th><th>Trạng thái</th></tr></thead>
                <tbody>
                  <tr v-for="row in financialEstimate.tuitionRows" :key="`estimate-tuition:${row.classId}:${row.studentId}`">
                    <td data-label="Kỳ dịch vụ">{{ formatBusinessMonth(`${row.serviceMonthKey}-01`) }}</td>
                    <td data-label="Lớp">{{ row.classCode || row.className }}</td>
                    <td data-label="Học sinh">{{ row.studentName }}</td>
                    <td data-label="Loại thu">{{ row.collectionMode === 'PREPAID' ? 'Thu trước' : 'Thu sau' }}</td>
                    <td data-label="Buổi đủ điều kiện">{{ row.eligibleSessionCount }}</td>
                    <td data-label="Buổi tính phí">{{ row.billableSessionCount }}</td>
                    <td data-label="Buổi bù">{{ row.makeupSessionCount }}</td>
                    <td data-label="Mức phí">{{ formatMoney(row.billingModel === 'MONTHLY' ? row.monthlyFee : row.sessionFee) }}{{ row.billingModel === 'MONTHLY' ? ' / tháng' : ' / buổi' }}</td>
                    <td data-label="Giảm giá">{{ row.discountPercent }}%</td>
                    <td data-label="Tạm tính">{{ formatMoney(row.amount) }}</td>
                    <td data-label="Trạng thái">{{ row.amount === null ? 'Thiếu mức học phí' : row.isProvisional ? 'Lịch thu trước chưa chốt' : 'Dự kiến' }}</td>
                  </tr>
                  <tr v-if="!financialEstimate.tuitionRows.length"><td colspan="11" class="monthly-summary-table-empty">Chưa có học sinh đủ điều kiện tính học phí từ lịch hiện có.</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="monthly-summary-estimate-detail">
            <div class="monthly-summary-section-heading"><div><p class="monthly-summary-eyebrow">Theo nhân sự và lớp</p><h3>Lương dự kiến</h3></div><span class="monthly-summary-section-note">{{ financialEstimate.staffRows.length }} dòng</span></div>
            <div class="monthly-summary-table-wrap">
              <table class="monthly-summary-table">
                <thead><tr><th>Lớp</th><th>Nhân sự</th><th>Buổi hoàn tất</th><th>Buổi đang lên lịch</th><th>Lương/buổi</th><th>Tạm tính</th><th>Trạng thái</th></tr></thead>
                <tbody>
                  <tr v-for="row in financialEstimate.staffRows" :key="`estimate-staff:${staffKey(row)}`">
                    <td data-label="Lớp">{{ row.classCode || row.className }}</td><td data-label="Nhân sự">{{ row.staffName }}</td>
                    <td data-label="Buổi hoàn tất">{{ row.sessionCount }}</td><td data-label="Buổi đang lên lịch">{{ row.forecastSessionCount - row.sessionCount }}</td>
                    <td data-label="Lương/buổi">{{ formatMoney(row.sessionFee) }}</td><td data-label="Tạm tính">{{ formatMoney(row.forecastAmount) }}</td>
                    <td data-label="Trạng thái">{{ row.forecastAmount === null ? 'Thiếu mức lương/buổi' : 'Dự kiến' }}</td>
                  </tr>
                  <tr v-if="!financialEstimate.staffRows.length"><td colspan="7" class="monthly-summary-table-empty">Chưa có nhân sự được phân công trong các buổi hiện có.</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="monthly-summary-estimate-detail">
            <div class="monthly-summary-section-heading"><div><p class="monthly-summary-eyebrow">Các khoản khác đã ghi</p><h3>Thu chi thủ công được tính vào tạm tính</h3></div><span class="monthly-summary-section-note">{{ financialEstimate.otherIncomeEntries.length + financialEstimate.otherExpenseEntries.length }} khoản</span></div>
            <div class="monthly-summary-table-wrap">
              <table class="monthly-summary-table">
                <thead><tr><th>Ngày giao dịch</th><th>Loại</th><th>Danh mục</th><th>Nội dung</th><th>Số tiền</th></tr></thead>
                <tbody>
                  <tr v-for="entry in [...financialEstimate.otherIncomeEntries, ...financialEstimate.otherExpenseEntries]" :key="`estimate-manual:${entry.id}`">
                    <td data-label="Ngày giao dịch">{{ formatBusinessDate(entry.transaction_date) }}</td>
                    <td data-label="Loại"><span class="monthly-summary-direction" :class="`monthly-summary-direction--${entry.direction.toLowerCase()}`">{{ entry.direction === 'INCOME' ? 'Thu' : 'Chi' }}</span></td>
                    <td data-label="Danh mục">{{ entry.category }}</td><td data-label="Nội dung">{{ entry.description || '—' }}</td>
                    <td data-label="Số tiền">{{ formatMoney(Number(entry.amount)) }}</td>
                  </tr>
                  <tr v-if="!financialEstimate.otherIncomeEntries.length && !financialEstimate.otherExpenseEntries.length"><td colspan="5" class="monthly-summary-table-empty">Chưa có khoản thu chi thủ công được ghi trong tháng.</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section class="monthly-summary-panel" aria-labelledby="monthly-summary-obligations-title">
          <div class="monthly-summary-section-heading">
            <div><p class="monthly-summary-eyebrow">Kỳ dịch vụ {{ selectedMonthLabel }}</p><h2 id="monthly-summary-obligations-title">Học phí và tiền công theo kỳ</h2></div>
          </div>
          <div class="monthly-summary-cash-grid monthly-summary-cash-grid--five">
            <article><span>Học phí phải thu</span><strong>{{ formatMoney(summary.tuitionDueTotal) }}</strong><small>Kỳ dịch vụ của tháng chọn</small></article>
            <article><span>Đã thu lũy kế cho kỳ</span><strong>{{ formatMoney(summary.tuitionPaidTotal) }}</strong><small>Các giao dịch gắn với kỳ dịch vụ</small></article>
            <article><span>Học phí còn lại</span><strong>{{ formatMoney(tuitionBalanceTotal) }}</strong></article>
          <article><span>{{ missingStaffRateCount ? 'Lương đã tính ở dòng đủ mức' : 'Lương phải trả' }}</span><strong>{{ formatMoney(summary.staffDueTotal) }}</strong><small>Theo buổi hoàn tất trong kỳ</small></article>
            <article><span>Đã trả lũy kế cho kỳ lương</span><strong>{{ formatMoney(summary.staffPaidTotal) }}</strong><small>Các giao dịch gắn với kỳ lương</small></article>
          </div>
          <div class="monthly-summary-cash-grid monthly-summary-cash-grid--three monthly-summary-accounting-secondary">
            <article><span>Lương còn lại theo kỳ</span><strong>{{ formatMoney(staffBalanceTotal) }}</strong></article>
            <article><span>Đã trả lương trong tháng giao dịch</span><strong>{{ formatMoney(teacherPaymentsThisMonth) }}</strong><small>Là phần của tổng chi thực tế phía trên</small></article>
            <article><span>Thu học phí trong tháng giao dịch</span><strong>{{ formatMoney(tuitionReceiptsThisMonth) }}</strong><small>Là phần của tổng thu thực tế phía trên</small></article>
          </div>
          <p v-if="provisionalTuitionTotal" class="monthly-summary-missing-note">{{ formatMoney(provisionalTuitionTotal) }} học phí thu trước đang tạm tính do lịch tháng kế tiếp chưa được chốt; khoản này chưa nằm trong học phí phải thu.</p>
          <p class="monthly-summary-footnote">“Đã thu/đã trả lũy kế cho kỳ” gắn với kỳ dịch vụ/lương của tháng chọn và có thể bao gồm giao dịch ở tháng khác. Số thu/chi thực tế trong tháng được tính riêng theo ngày giao dịch.</p>
        </section>

        <section class="monthly-summary-panel" aria-labelledby="monthly-summary-accounting-tuition-title">
          <div class="monthly-summary-section-heading"><div><p class="monthly-summary-eyebrow">Chi tiết theo lớp</p><h2 id="monthly-summary-accounting-tuition-title">Học phí theo kỳ dịch vụ</h2></div></div>
          <div class="monthly-summary-table-wrap">
            <table class="monthly-summary-table">
              <thead><tr><th>Kỳ dịch vụ</th><th>Lớp</th><th>Loại thu</th><th>Buổi</th><th>Phải thu</th><th>Đã thu lũy kế</th><th>Còn lại</th></tr></thead>
              <tbody>
                <tr v-for="row in summary.tuitionClasses" :key="`accounting-tuition:${row.id}`">
                  <td data-label="Kỳ dịch vụ">{{ formatBusinessMonth(`${row.serviceMonthKey}-01`) }}</td>
                  <td data-label="Lớp">{{ row.code || row.name }}</td>
                  <td data-label="Loại thu">{{ row.collectionMode === 'PREPAID' ? 'Thu trước' : 'Thu sau' }}<small v-if="row.collectionMode === 'PREPAID' && !row.scheduleConfirmed">Lịch chưa chốt · tạm tính {{ formatMoney(row.provisionalAmount) }}</small></td>
                  <td data-label="Buổi">{{ row.sessionCount }}</td><td data-label="Phải thu">{{ formatMoney(row.amountDue) }}</td><td data-label="Đã thu lũy kế">{{ formatMoney(row.amountPaid) }}</td><td data-label="Còn lại">{{ formatMoney(row.balance) }}</td>
                </tr>
                <tr v-if="!summary.tuitionClasses.length"><td colspan="7" class="monthly-summary-table-empty">Không có nghĩa vụ học phí theo lớp trong kỳ dịch vụ này.</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="monthly-summary-panel" aria-labelledby="monthly-summary-accounting-staff-title">
          <div class="monthly-summary-section-heading"><div><p class="monthly-summary-eyebrow">Chi tiết theo nhân sự</p><h2 id="monthly-summary-accounting-staff-title">Tiền công theo kỳ lương</h2></div></div>
          <div class="monthly-summary-table-wrap">
            <table class="monthly-summary-table">
              <thead><tr><th>Lớp</th><th>Giáo viên</th><th>Buổi hoàn tất</th><th>Lương/buổi</th><th>Phải trả theo kỳ</th><th>Đã trả lũy kế</th><th>Còn lại</th></tr></thead>
              <tbody>
                <tr v-for="row in summary.staffPays" :key="`accounting-staff:${staffKey(row)}`">
                  <td data-label="Lớp">{{ row.classCode || row.className }}</td><td data-label="Giáo viên">{{ row.staffName }}</td><td data-label="Buổi hoàn tất">{{ row.sessionCount }}</td><td data-label="Lương/buổi">{{ formatMoney(row.sessionFee) }}</td><td data-label="Phải trả theo kỳ">{{ formatMoney(row.amountDue) }}</td><td data-label="Đã trả lũy kế">{{ formatMoney(row.amountPaid) }}</td><td data-label="Còn lại">{{ formatMoney(row.balance) }}</td>
                </tr>
                <tr v-if="!summary.staffPays.length"><td colspan="7" class="monthly-summary-table-empty">Không có giáo viên được phân công trong kỳ lương này.</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="monthly-summary-panel" aria-labelledby="monthly-summary-accounting-ledger-title">
          <div class="monthly-summary-section-heading"><div><p class="monthly-summary-eyebrow">Sổ giao dịch</p><h2 id="monthly-summary-accounting-ledger-title">Thu chi trong {{ selectedMonthLabel }}</h2></div><span class="monthly-summary-section-note">{{ summary.financeEntries.length }} giao dịch</span></div>
          <div class="monthly-summary-table-wrap">
            <table class="monthly-summary-table">
              <thead><tr><th>Ngày</th><th>Loại</th><th>Danh mục</th><th>Liên quan</th><th>Nội dung</th><th>Số tiền</th><th>Hình thức</th></tr></thead>
              <tbody>
                <tr v-for="entry in summary.financeEntries" :key="`accounting-ledger:${entry.id}`">
                  <td data-label="Ngày">{{ formatBusinessDate(entry.transaction_date) }}</td><td data-label="Loại"><span class="monthly-summary-direction" :class="`monthly-summary-direction--${entry.direction.toLowerCase()}`">{{ entry.direction === 'INCOME' ? 'Thu' : 'Chi' }}</span></td><td data-label="Danh mục">{{ entry.category }}<small>{{ entry.entry_type === 'TUITION_PAYMENT' ? 'Thu học phí' : entry.entry_type === 'STAFF_PAYMENT' ? 'Trả lương' : 'Thu chi thủ công' }}</small></td><td data-label="Liên quan">{{ entry.classes?.name || entry.staff?.full_name || entry.students?.full_name || '—' }}</td><td data-label="Nội dung">{{ entry.description || '—' }}</td><td data-label="Số tiền">{{ formatMoney(Number(entry.amount)) }}</td><td data-label="Hình thức">{{ paymentMethods.find((method) => method.value === entry.payment_method)?.label || '—' }}</td>
                </tr>
                <tr v-if="!summary.financeEntries.length"><td colspan="7" class="monthly-summary-table-empty">Tháng này chưa có giao dịch tài chính.</td></tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>

      <section v-if="screen === 'finance-staff'" class="monthly-summary-panel" aria-labelledby="monthly-summary-staff-title">
        <div class="monthly-summary-section-heading">
          <div><p class="monthly-summary-eyebrow">Nhân sự</p><h2 id="monthly-summary-staff-title">Lịch phân công và lương</h2></div>
          <div class="monthly-summary-staff-exports">
            <button class="btn btn-primary" type="button" aria-label="Cập nhật lương" :aria-busy="loading" :disabled="loading || reportBusy" @click="updateStaffPaySummary"><AppIcon name="refresh" :size="15" /> {{ loading ? 'Đang cập nhật…' : 'Cập nhật lương' }}</button>
            <button class="btn btn-outline-primary" type="button" :aria-label="`Xuất ảnh ${staffPayView === 'calendar' ? 'lịch' : 'danh sách'}`" :disabled="reportBusy || hasPendingBatchDrafts || (staffPayView === 'calendar' ? !summary.staffSessions.length : !staffPayPeople.length)" @click="exportStaffPng">
              {{ staffPngBusy ? 'Đang tạo ảnh…' : `Xuất ảnh ${staffPayView === 'calendar' ? 'lịch' : 'danh sách'}` }}
            </button>
            <button class="btn btn-primary" type="button" aria-label="Xuất Excel lương" :disabled="reportBusy || hasPendingBatchDrafts" @click="exportStaffWorkbook">
              {{ staffWorkbookBusy ? 'Đang tạo Excel…' : 'Xuất Excel lương' }}
            </button>
          </div>
        </div>
        <p v-if="hasPendingBatchDrafts" class="monthly-summary-footnote monthly-summary-footnote--top">Gửi hoặc sửa các thay đổi đang nhập trước khi xuất để file phản ánh mức lương đã lưu.</p>
        <div class="monthly-summary-cash-grid monthly-summary-cash-grid--three">
          <article><span>{{ missingStaffRateCount ? 'Lương đã tính ở dòng đủ mức' : 'Lương phải trả' }}</span><strong>{{ formatMoney(summary.staffDueTotal) }}</strong></article>
          <article><span>Đã trả lũy kế cho kỳ lương</span><strong>{{ formatMoney(summary.staffPaidTotal) }}</strong></article>
          <article><span>Còn lại theo mức đã nhập</span><strong>{{ formatMoney(staffBalanceTotal) }}</strong></article>
        </div>
        <p class="monthly-summary-footnote monthly-summary-footnote--top">Lương phải trả chỉ tính chấm công đã duyệt của buổi hoàn tất. Đã trả lũy kế gắn với kỳ lương tháng {{ selectedMonthLabel }} và có thể gồm giao dịch ở tháng khác. Tháng này đã chi {{ formatMoney(teacherPaymentsThisMonth) }} cho giáo viên; khoản đó đã nằm trong tổng chi thực tế.</p>
        <div class="monthly-summary-payment-settings">
          <label>Ngày ghi trả<input v-model="paymentDate" type="date" /></label>
          <label>Hình thức thanh toán<select v-model="paymentMethod"><option v-for="method in paymentMethods" :key="method.value" :value="method.value">{{ method.label }}</option></select></label>
        </div>
        <p v-if="missingStaffRateCount" class="monthly-summary-missing-note">{{ missingStaffRateCount }} mức lương/buổi chưa nhập. Có thể sao chép mức tháng trước ở màn Học phí hoặc nhập trực tiếp trong bảng.</p>
        <div class="monthly-summary-batch-submit">
          <div><strong>{{ preparedBatch.operationCount }} thay đổi chờ gửi</strong><small>{{ preparedBatch.paymentCount }} khoản trả · {{ formatMoney(preparedBatch.paymentTotal) }}</small></div>
          <button class="btn btn-primary" type="button" :disabled="!canSubmitBatch" :aria-busy="actionBusy" @click="submitBatch">{{ actionBusy ? 'Đang gửi…' : `Gửi tất cả (${preparedBatch.operationCount})` }}</button>
        </div>
        <ul v-if="preparedBatch.issues.length" class="monthly-summary-batch-errors" role="alert">
          <li v-for="issue in preparedBatch.issues" :key="`${issue.key}:${issue.message}`"><strong>{{ issue.label }}:</strong> {{ issue.message }}</li>
        </ul>
        <div class="monthly-summary-staff-view-toggle" role="group" aria-label="Kiểu xem báo cáo lương">
          <button type="button" :aria-pressed="staffPayView === 'calendar'" :class="{ 'monthly-summary-staff-view-toggle__active': staffPayView === 'calendar' }" @click="staffPayView = 'calendar'">Lịch</button>
          <button type="button" :aria-pressed="staffPayView === 'list'" :class="{ 'monthly-summary-staff-view-toggle__active': staffPayView === 'list' }" @click="staffPayView = 'list'">Danh sách</button>
        </div>

        <div v-if="staffPayView === 'calendar'" class="monthly-summary-staff-calendar" aria-label="Lịch phân công nhân sự trong tháng">
          <div class="monthly-summary-staff-calendar__weekdays" aria-hidden="true"><span v-for="day in ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật']" :key="day">{{ day }}</span></div>
          <div v-for="(week, weekIndex) in staffCalendarWeeks" :key="`staff-week:${weekIndex}`" class="monthly-summary-staff-calendar__week">
            <article v-for="day in week" :key="day.dateKey" class="monthly-summary-staff-calendar__day" :class="{ 'monthly-summary-staff-calendar__day--outside': !day.inMonth }">
              <strong>{{ Number(day.dateKey.slice(-2)) }}</strong>
              <div class="monthly-summary-staff-calendar__events">
                <article v-for="session in day.sessions" :key="session.sessionId" class="monthly-summary-staff-calendar__event" :class="`monthly-summary-staff-calendar__event--${session.status.toLowerCase().replace('_', '-')}`">
                  <strong>{{ formatBusinessTime(session.scheduledStartAt) }}<template v-if="session.scheduledEndAt">–{{ formatBusinessTime(session.scheduledEndAt) }}</template> · {{ session.classCode || session.className }}</strong>
                  <small>{{ sessionStatusLabel(session.status) }}</small>
                  <span v-for="person in session.staff" :key="person.staffId">{{ person.staffName }}<small>{{ person.assignmentRole === 'ASSISTANT' ? 'Trợ giảng' : person.assignmentRole === 'TEACHER' ? 'Giáo viên' : 'Nhân sự' }} · {{ staffTimesheetStatusLabel(person.timesheetStatus) }}</small></span>
                </article>
              </div>
            </article>
          </div>
          <p v-if="!summary.staffSessions.length" class="monthly-summary-table-empty">Tháng này chưa có buổi nào được phân công cho nhân sự.</p>
        </div>

        <div v-else class="monthly-summary-staff-people">
          <article v-for="person in staffPayPeople" :key="person.staffId" class="monthly-summary-staff-person">
            <button class="monthly-summary-staff-person__summary" type="button" :aria-expanded="expandedStaffIds.includes(person.staffId)" :aria-controls="`staff-pay-details-${person.staffId}`" @click="toggleStaffBreakdown(person.staffId)">
              <span class="monthly-summary-staff-person__name"><strong>{{ person.staffName }}</strong><small>{{ person.staffCode || 'Chưa có mã' }} · {{ person.assignedSessionCount }} buổi được phân công · {{ person.completedSessionCount }} buổi chấm công đã duyệt</small></span>
              <span><small>Phải trả</small><strong>{{ person.missingRateCount ? 'Chưa đủ mức lương' : formatMoney(person.amountDue) }}</strong></span>
              <span><small>Đã trả lũy kế</small><strong>{{ formatMoney(person.amountPaid) }}</strong></span>
              <span><small>Còn lại</small><strong>{{ person.missingRateCount ? 'Chưa đủ mức lương' : formatMoney(person.balance) }}</strong></span>
              <span class="monthly-summary-staff-person__toggle">{{ expandedStaffIds.includes(person.staffId) ? 'Thu gọn' : 'Chi tiết' }}</span>
            </button>
            <div v-if="expandedStaffIds.includes(person.staffId)" :id="`staff-pay-details-${person.staffId}`" class="monthly-summary-staff-person__details">
              <div class="monthly-summary-table-wrap">
                <table class="monthly-summary-table">
                  <thead><tr><th>Lớp</th><th>Buổi chấm công đã duyệt</th><th>Lương/buổi</th><th>Phải trả</th><th>Đã trả lũy kế</th><th>Còn lại</th><th>Nhập số tiền trả</th></tr></thead>
                  <tbody>
                    <tr v-for="row in person.classRows" :key="staffKey(row)">
                      <td data-label="Lớp">{{ row.classCode || row.className }}</td><td data-label="Buổi chấm công đã duyệt">{{ row.sessionCount }}</td>
                      <td data-label="Lương/buổi"><div class="monthly-summary-rate-editor"><input v-model="staffRateDrafts[staffKey(row)]" type="number" min="0" step="1000" :aria-label="`Lương mỗi buổi của ${row.staffName} lớp ${row.className}`" /></div><small v-if="row.sessionFee === null" class="monthly-summary-staff-person__missing">Chưa nhập mức lương</small></td>
                      <td data-label="Phải trả">{{ formatMoney(row.amountDue) }}</td><td data-label="Đã trả lũy kế">{{ formatMoney(row.amountPaid) }}</td>
                      <td data-label="Còn lại">{{ formatMoney(row.balance) }}</td>
                      <td data-label="Nhập số tiền trả"><div class="monthly-summary-payment-editor"><input v-model="paymentDrafts[staffPaymentKey(row)]" type="number" min="1" step="1000" :aria-label="`Số tiền trả cho ${row.staffName} lớp ${row.className}`" /></div></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div class="monthly-summary-staff-timesheets">
                <h3>Các buổi đã hoàn tất trong tháng</h3>
                <div class="monthly-summary-table-wrap">
                  <table class="monthly-summary-table">
                    <thead><tr><th>Ngày</th><th>Lớp và giờ</th><th>Chấm công</th><th>Thao tác</th></tr></thead>
                    <tbody>
                      <tr v-for="session in completedStaffSessions(person)" :key="staffSessionKey(session)">
                        <td data-label="Ngày">{{ formatBusinessDate(getBusinessDateKey(session.scheduledStartAt)) }}</td>
                        <td data-label="Lớp và giờ">{{ session.classCode || session.className }} · {{ formatBusinessTime(session.scheduledStartAt) }}<template v-if="session.scheduledEndAt">–{{ formatBusinessTime(session.scheduledEndAt) }}</template></td>
                        <td data-label="Chấm công">{{ staffTimesheetStatusLabel(session.timesheetStatus) }}</td>
                        <td data-label="Thao tác">
                          <div v-if="session.assignmentRole === 'TEACHER'" class="monthly-summary-row-actions">
                            <template v-if="editingStaffTimesheetKey === staffSessionKey(session)">
                              <select v-model="staffTimesheetEligibleDraft" :aria-label="`Trạng thái tính lương của ${session.staffName} ngày ${formatBusinessDate(getBusinessDateKey(session.scheduledStartAt))}`" :disabled="reportBusy">
                                <option :value="true">Tính lương</option><option :value="false">Không tính lương</option>
                              </select>
                              <button class="btn btn-sm btn-primary" type="button" :disabled="reportBusy" @click="saveStaffTimesheetDecision(session, staffTimesheetEligibleDraft, 'edit')">Lưu sửa</button>
                              <button class="btn btn-sm btn-outline-secondary" type="button" :disabled="reportBusy" @click="cancelEditingStaffTimesheet">Hủy</button>
                            </template>
                            <template v-else-if="session.timesheetStatus === 'APPROVED'">
                              <button class="btn btn-sm btn-outline-primary" type="button" :disabled="reportBusy" @click="startEditingStaffTimesheet(session)">Sửa chấm công</button>
                              <button class="btn btn-sm btn-outline-danger" type="button" :disabled="reportBusy" @click="saveStaffTimesheetDecision(session, false, 'remove')">Xóa chấm công</button>
                            </template>
                            <button v-else class="btn btn-sm btn-outline-primary" type="button" :disabled="reportBusy" @click="saveStaffTimesheetDecision(session, true, 'add')">{{ session.timesheetStatus === null ? 'Thêm chấm công' : session.timesheetStatus === 'REVOKED' ? 'Khôi phục chấm công' : 'Duyệt chấm công' }}</button>
                          </div>
                          <span v-else>Chỉ chấm công cho giáo viên được phân công</span>
                        </td>
                      </tr>
                      <tr v-if="!completedStaffSessions(person).length"><td colspan="4" class="monthly-summary-table-empty">Nhân sự chưa có buổi hoàn tất trong tháng.</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </article>
          <AppState v-if="!staffPayPeople.length" kind="empty" title="Chưa có nhân sự được phân công" message="Tháng này không có nhân sự nào được gán vào buổi học." />
        </div>
      </section>

      <section v-if="screen === 'finance-tuition'" class="monthly-summary-panel" aria-labelledby="monthly-summary-tuition-title">
        <div class="monthly-summary-section-heading">
          <div><p class="monthly-summary-eyebrow">Học phí</p><h2 id="monthly-summary-tuition-title">{{ usesClassSessionTuition ? 'Phải thu theo lớp' : 'Phải thu theo học sinh' }}</h2></div>
          <div class="monthly-summary-section-actions">
            <button class="btn btn-primary" type="button" aria-label="Cập nhật học phí" :disabled="loading || reportBusy" :aria-busy="loading" @click="updateTuitionSummary"><AppIcon name="refresh" :size="15" /> Cập nhật học phí</button>
            <button class="btn btn-outline-primary" type="button" :disabled="reportBusy" @click="copyRates"><AppIcon name="refresh" :size="15" /> Sao chép mức tháng trước</button>
          </div>
        </div>
        <p v-if="usesClassSessionTuition" class="monthly-summary-footnote monthly-summary-footnote--top">Thu sau chỉ tính buổi đã hoàn tất có học sinh trong roster và membership hiệu lực; vắng hoặc vắng có phép không tính học phí, các trạng thái khác được tính. Thu trước dựa trên buổi đã lập cho tháng kế tiếp; buổi hoàn tất vắng hoặc vắng có phép trong tháng thu được bù tối đa bằng số buổi dịch vụ và cần chốt lịch trước khi thu.</p>
        <p v-else class="monthly-summary-footnote monthly-summary-footnote--top">Nhập mức tháng theo từng học sinh. Số buổi phân bổ lấy các buổi không hủy có học sinh trong roster và membership hiệu lực, trừ buổi vắng hoặc vắng có phép.</p>
        <p class="monthly-summary-footnote monthly-summary-footnote--top">Phụ thu/giảm nhập theo VND có dấu (+ hoặc −), kèm lý do; áp dụng riêng cho tháng đang chọn. Số phải thu tối thiểu là 0 ₫. Điều chỉnh không sửa các giao dịch đã thu.</p>
        <div class="monthly-summary-cash-grid monthly-summary-cash-grid--three">
          <article><span>Học phí phải thu</span><strong>{{ formatMoney(summary.tuitionDueTotal) }}</strong></article>
          <article><span>Đã thu lũy kế cho kỳ dịch vụ</span><strong>{{ formatMoney(summary.tuitionPaidTotal) }}</strong></article>
          <article><span>Còn lại</span><strong>{{ formatMoney(tuitionBalanceTotal) }}</strong></article>
        </div>
        <p class="monthly-summary-footnote monthly-summary-footnote--top">Đã thu lũy kế gắn với kỳ dịch vụ {{ selectedMonthLabel }} và có thể gồm giao dịch ở tháng khác. Tháng này đã thu {{ formatMoney(tuitionReceiptsThisMonth) }} học phí theo ngày giao dịch.</p>
        <div class="monthly-summary-payment-settings">
          <label>Ngày ghi thu<input v-model="paymentDate" type="date" /></label>
          <label>Hình thức thanh toán<select v-model="paymentMethod"><option v-for="method in paymentMethods" :key="method.value" :value="method.value">{{ method.label }}</option></select></label>
        </div>
        <p v-if="missingTuitionRateCount" class="monthly-summary-missing-note">{{ missingTuitionRateCount }} mức học phí chưa nhập. Sao chép mức tháng trước hoặc nhập trực tiếp trong bảng.</p>
        <div class="monthly-summary-batch-submit">
          <div><strong>{{ preparedBatch.operationCount }} thay đổi chờ gửi</strong><small>{{ preparedBatch.paymentCount }} khoản thu · {{ formatMoney(preparedBatch.paymentTotal) }}</small></div>
          <button class="btn btn-primary" type="button" :disabled="!canSubmitBatch" :aria-busy="actionBusy" @click="submitBatch">{{ actionBusy ? 'Đang gửi…' : `Gửi tất cả (${preparedBatch.operationCount})` }}</button>
        </div>
        <ul v-if="preparedBatch.issues.length" class="monthly-summary-batch-errors" role="alert">
          <li v-for="issue in preparedBatch.issues" :key="`${issue.key}:${issue.message}`"><strong>{{ issue.label }}:</strong> {{ issue.message }}</li>
        </ul>
        <div class="monthly-summary-tuition-classes">
          <article v-for="classRow in summary.tuitionClasses" :key="`fees:${classRow.id}`" class="monthly-summary-tuition-class">
            <div class="monthly-summary-tuition-class__header">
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
              <div class="monthly-summary-tuition-class__exports">
                <button class="btn btn-sm btn-outline-primary monthly-summary-tuition-class__export" type="button" :aria-label="`Xuất Excel học phí lớp ${classRow.code || classRow.name}`" :disabled="reportBusy || hasPendingBatchDrafts || loading" @click="exportTuitionClassWorkbook(classRow.id)">
                  {{ tuitionClassExportBusy === classRow.id ? 'Đang xuất…' : 'Xuất Excel' }}
                </button>
                <button class="btn btn-sm btn-outline-primary monthly-summary-tuition-class__export" type="button" :aria-label="`Xuất ảnh PNG học phí lớp ${classRow.code || classRow.name}`" :disabled="reportBusy || hasPendingBatchDrafts || loading" @click="exportTuitionClassPng(classRow.id)">
                  {{ tuitionClassPngBusy === classRow.id ? 'Đang tạo ảnh…' : 'Xuất ảnh' }}
                </button>
              </div>
            </div>
            <div v-if="expandedTuitionClasses.includes(classRow.id)" :id="`tuition-details-${classRow.id}`" class="monthly-summary-tuition-class__details">
              <div v-if="usesClassSessionTuition" class="monthly-summary-class-tuition-controls">
                <div class="monthly-summary-class-tuition-controls__mode">
                  <label :for="`tuition-mode-${classRow.id}`">Phân loại thu học phí</label>
                  <div class="monthly-summary-rate-editor">
                    <select :id="`tuition-mode-${classRow.id}`" v-model="tuitionModeDrafts[classRow.id]" :disabled="reportBusy || classRow.amountPaid > 0" :aria-label="`Phân loại thu học phí lớp ${classRow.name}`">
                      <option value="POSTPAID">Thu sau · {{ selectedMonthLabel }}</option>
                      <option value="PREPAID">Thu trước · {{ formatBusinessMonth(shiftCalendarMonth(`${selectedMonth}-01`, 1)) }}</option>
                    </select>
                  </div>
                  <small>{{ classRow.collectionMode === 'PREPAID' ? `Tính theo lịch đã lập ${formatBusinessMonth(`${classRow.serviceMonthKey}-01`)}` : `Tính buổi đã hoàn tất ${selectedMonthLabel}` }}</small>
                </div>
                <div class="monthly-summary-class-tuition-controls__rate">
                  <label :for="`class-tuition-rate-${classRow.id}`">Giá học phí mỗi buổi (VND)</label>
                  <div class="monthly-summary-rate-editor">
                    <input :id="`class-tuition-rate-${classRow.id}`" v-model="classTuitionRateDrafts[classRow.id]" type="number" min="0" step="1000" :aria-label="`Giá học phí mỗi buổi của lớp ${classRow.name}`" />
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
                    <tr v-if="usesClassSessionTuition"><th>Học sinh</th><th>Giảm giá</th><th>Phụ thu/giảm (VND)</th><th>Lý do</th><th>Buổi tính phí</th><th>Buổi được bù</th><th>Phải thu</th><th>Đã thu</th><th>Còn lại</th><th>Nhập số tiền thu</th></tr>
                    <tr v-else><th>Học sinh</th><th>Mức học phí/tháng</th><th>Phụ thu/giảm (VND)</th><th>Lý do</th><th>Buổi tính phí</th><th>Phải thu</th><th>Đã thu</th><th>Còn lại</th><th>Nhập số tiền thu</th></tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in entriesForClass(classRow.id)" :key="studentKey(row)">
                      <td data-label="Học sinh">{{ row.studentName }}</td>
                      <td v-if="usesClassSessionTuition" data-label="Giảm giá"><div class="monthly-summary-rate-editor"><input v-model="tuitionDiscountDrafts[studentKey(row)]" type="number" min="0" max="100" step="1" :aria-label="`Phần trăm giảm giá của ${row.studentName}`" /><span>%</span></div></td>
                      <td v-else data-label="Mức học phí/tháng"><div class="monthly-summary-rate-editor"><input v-model="studentRateDrafts[studentKey(row)]" type="number" min="0" step="1000" :aria-label="`Học phí tháng của ${row.studentName} lớp ${row.className}`" /></div></td>
                      <td data-label="Phụ thu/giảm (VND)"><div class="monthly-summary-rate-editor"><input v-model="tuitionAdjustmentDrafts[studentKey(row)]" type="number" step="1000" :aria-label="`Phụ thu hoặc giảm học phí của ${row.studentName} lớp ${row.className}, nhập số âm để giảm`" /></div></td>
                      <td data-label="Lý do"><input v-model="tuitionAdjustmentReasonDrafts[studentKey(row)]" class="monthly-summary-adjustment-reason" type="text" maxlength="500" :aria-label="`Lý do phụ thu hoặc giảm học phí của ${row.studentName} lớp ${row.className}`" placeholder="Lý do" /></td>
                      <td data-label="Buổi tính phí">{{ usesClassSessionTuition ? row.billableSessionCount : row.eligibleSessionCount }}/{{ row.totalSessionCount }}</td>
                      <td v-if="usesClassSessionTuition" data-label="Buổi được bù">{{ row.collectionMode === 'PREPAID' ? row.makeupSessionCount : '—' }}</td>
                      <td data-label="Phải thu"><span v-if="row.isProvisional" class="monthly-summary-provisional-label">Tạm tính · </span>{{ formatMoney(row.amountDue) }}</td>
                      <td data-label="Đã thu">{{ formatMoney(row.amountPaid) }}</td>
                      <td data-label="Còn lại">{{ row.isProvisional ? '—' : formatMoney(row.balance) }}</td>
                      <td data-label="Nhập số tiền thu"><div class="monthly-summary-payment-editor"><input v-model="paymentDrafts[studentPaymentKey(row)]" type="number" min="1" step="1000" :disabled="row.isProvisional" :aria-label="`Số tiền thu của ${row.studentName} lớp ${row.className}`" /></div></td>
                    </tr>
                    <tr v-if="!entriesForClass(classRow.id).length"><td :colspan="usesClassSessionTuition ? 10 : 9" class="monthly-summary-table-empty">Không có học sinh đang hoạt động với buổi đủ điều kiện trong kỳ dịch vụ.</td></tr>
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
.monthly-summary-section-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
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
.monthly-summary-tuition-class__header { display: flex; align-items: stretch; background: #f8fbfa; }
.monthly-summary-tuition-class__summary { display: grid; flex: 1; min-width: 0; grid-template-columns: minmax(0, 1fr) auto auto; gap: 16px; align-items: center; border: 0; padding: 14px 16px; color: var(--color-text); background: #f8fbfa; text-align: left; }
.monthly-summary-tuition-class__summary:hover { background: #f1f8f5; }
.monthly-summary-tuition-class__exports { display: flex; flex: 0 0 auto; align-items: center; gap: 6px; margin: 8px 12px 8px 0; }
.monthly-summary-tuition-class__export { flex: 0 0 auto; white-space: nowrap; }
.monthly-summary-tuition-class__name, .monthly-summary-tuition-class__amount { display: grid; gap: 3px; }
.monthly-summary-tuition-class__name strong, .monthly-summary-tuition-class__amount strong { font-size: 13px; }
.monthly-summary-tuition-class__name small, .monthly-summary-tuition-class__amount small { color: var(--color-text-secondary); font-size: 11px; }
.monthly-summary-tuition-class__chevron { color: var(--color-text-secondary); transform: rotate(90deg); transition: transform .15s ease; }
.monthly-summary-tuition-class__chevron--open { transform: rotate(-90deg); }
.monthly-summary-tuition-class__details { border-top: 1px solid #e9efed; padding: 14px; }
.monthly-summary-tuition-class__details .monthly-summary-table { min-width: 1180px; }
.monthly-summary-adjustment-reason { width: 190px; min-height: 32px; border: 1px solid var(--color-border); border-radius: 7px; padding: 5px 7px; font-size: 12px; }
.monthly-summary-prepaid-status { display: flex; grid-column: 1 / -1; align-items: center; justify-content: space-between; gap: 12px; border-radius: 9px; padding: 10px 12px; color: #195f4d; background: #edf8f3; font-size: 12px; }
.monthly-summary-prepaid-status p { margin: 0; }
.monthly-summary-prepaid-status--provisional { color: #795719; background: #fff8e8; }
.monthly-summary-provisional-label { color: #916418; font-size: 10px; font-weight: 700; }
.monthly-summary-cash-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 9px; }
.monthly-summary-cash-grid--three { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-bottom: 14px; }
.monthly-summary-cash-grid--five { grid-template-columns: repeat(5, minmax(0, 1fr)); }
.monthly-summary-cash-grid article { display: grid; gap: 5px; border: 1px solid #e7eeeb; border-radius: 11px; padding: 11px; }
.monthly-summary-cash-grid strong { font-size: 14px; }.monthly-summary-cash-grid small { color: var(--color-text-secondary); font-size: 10px; }
.monthly-summary-accounting-secondary { margin-top: 12px; }
.monthly-summary-batch-submit { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin: 14px 0; border: 1px solid #cfe2dc; border-radius: 12px; padding: 12px 14px; background: #f3faf7; }
.monthly-summary-batch-submit > div { display: grid; gap: 4px; }
.monthly-summary-batch-submit strong { font-size: 13px; }
.monthly-summary-batch-submit small { color: var(--color-text-secondary); font-size: 11px; }
.monthly-summary-batch-submit .btn { min-height: 40px; white-space: nowrap; }
.monthly-summary-batch-errors { display: grid; gap: 5px; margin: -4px 0 14px; border-left: 3px solid #c95050; padding: 9px 12px 9px 28px; color: #8b3636; background: #fff5f4; font-size: 11px; }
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
.monthly-summary-expense-breakdown { margin-top: 20px; border-top: 1px solid var(--color-border); padding-top: 16px; }
.monthly-summary-expense-breakdown .monthly-summary-section-heading { margin-bottom: 8px; }
.monthly-summary-expense-breakdown h3 { margin: 0; font-size: 1rem; }
.monthly-summary-estimate-detail { margin-top: 20px; border-top: 1px solid var(--color-border); padding-top: 16px; }
.monthly-summary-estimate-detail .monthly-summary-section-heading { margin-bottom: 8px; }
.monthly-summary-estimate-detail h3 { margin: 0; font-size: 1rem; }
.monthly-summary-expense-share { display: grid; grid-template-columns: minmax(90px, 220px) 54px; align-items: center; gap: 10px; }
.monthly-summary-expense-share__track { display: block; height: 8px; overflow: hidden; border-radius: 999px; background: #edf1ef; }
.monthly-summary-expense-share__track span { display: block; height: 100%; border-radius: inherit; background: #c95050; }
.monthly-summary-expense-share strong { color: #8d3434; font-size: 11px; }
.monthly-summary-staff-exports { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.monthly-summary-staff-view-toggle { display: inline-flex; gap: 4px; margin: 0 0 14px; border: 1px solid var(--color-border); border-radius: 10px; padding: 3px; background: #f7faf8; }
.monthly-summary-staff-view-toggle button { min-height: 34px; border: 0; border-radius: 7px; padding: 6px 13px; color: var(--color-text-secondary); background: transparent; font-size: 12px; font-weight: 650; }
.monthly-summary-staff-view-toggle button[aria-pressed="true"] { color: var(--color-primary); background: #e6f2ef; box-shadow: inset 0 0 0 1px #d4e8e2; }
.monthly-summary-staff-calendar { overflow-x: auto; }
.monthly-summary-staff-calendar__weekdays, .monthly-summary-staff-calendar__week { display: grid; min-width: 840px; grid-template-columns: repeat(7, minmax(118px, 1fr)); }
.monthly-summary-staff-calendar__weekdays { overflow: hidden; border-radius: 9px 9px 0 0; background: #0e6f7b; color: #fff; }
.monthly-summary-staff-calendar__weekdays span { padding: 9px 8px; font-size: 11px; font-weight: 700; text-align: center; }
.monthly-summary-staff-calendar__day { min-width: 0; min-height: 130px; border: 1px solid #e6ece9; padding: 7px; background: #fff; }
.monthly-summary-staff-calendar__day--outside { background: #f7f9f8; color: #98a4a1; }
.monthly-summary-staff-calendar__day > strong { display: inline-grid; min-width: 25px; height: 25px; place-items: center; border-radius: 50%; font-size: 11px; }
.monthly-summary-staff-calendar__events { display: grid; gap: 5px; margin-top: 3px; }
.monthly-summary-staff-calendar__event { display: grid; gap: 3px; min-width: 0; border-left: 3px solid #0e6f7b; border-radius: 5px; padding: 6px; background: #f1f8f6; }
.monthly-summary-staff-calendar__event--completed { border-left-color: #198754; background: #eef8f1; }
.monthly-summary-staff-calendar__event--in-progress { border-left-color: #ba7a18; background: #fff8ea; }
.monthly-summary-staff-calendar__event strong { overflow-wrap: anywhere; font-size: 10px; }
.monthly-summary-staff-calendar__event > small { color: var(--color-primary); font-size: 9px; font-weight: 700; }
.monthly-summary-staff-calendar__event > span { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 3px; font-size: 10px; }
.monthly-summary-staff-calendar__event > span small { color: var(--color-text-secondary); font-size: 9px; }
.monthly-summary-staff-people { display: grid; gap: 9px; }
.monthly-summary-staff-person { overflow: hidden; border: 1px solid #dce8e4; border-radius: 12px; background: #fff; }
.monthly-summary-staff-person__summary { display: grid; width: 100%; grid-template-columns: minmax(190px, 1.5fr) repeat(3, minmax(120px, 1fr)) auto; gap: 14px; align-items: center; border: 0; padding: 13px 15px; color: var(--color-text); background: #f8fbfa; text-align: left; }
.monthly-summary-staff-person__summary:hover { background: #f1f8f5; }
.monthly-summary-staff-person__summary > span { display: grid; gap: 3px; }
.monthly-summary-staff-person__summary strong { font-size: 12px; }
.monthly-summary-staff-person__summary small { color: var(--color-text-secondary); font-size: 10px; }
.monthly-summary-staff-person__name strong { font-size: 14px; }
.monthly-summary-staff-person__toggle { color: var(--color-primary); font-size: 11px; font-weight: 700; white-space: nowrap; }
.monthly-summary-staff-person__details { border-top: 1px solid #e9efed; padding: 8px 13px; }
.monthly-summary-staff-timesheets { margin-top: 16px; border-top: 1px solid #e9efed; padding-top: 12px; }
.monthly-summary-staff-timesheets h3 { margin: 0 0 8px; font-size: 13px; }
.monthly-summary-staff-timesheets select { min-height: 32px; border: 1px solid var(--color-border); border-radius: 7px; padding: 4px 7px; color: var(--color-text); background: #fff; font-size: 11px; }
.monthly-summary-staff-person__missing { color: #795719 !important; font-size: 10px; }
.monthly-summary-staff-person__details .monthly-summary-rate-editor { display: grid; align-items: start; }
@media (max-width: 1100px) { .monthly-summary-cash-grid, .monthly-summary-cash-grid--five { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 900px) { .monthly-summary-status-grid, .monthly-summary-attendance-overview { grid-template-columns: repeat(2, minmax(0, 1fr)); }.monthly-summary-activity-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }.monthly-summary-class-grid { grid-template-columns: 1fr; }.monthly-summary-entry-form__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 767.98px) {
  .monthly-summary-page { gap: 13px; }.monthly-summary-controls { width: 100%; }.monthly-summary-controls__input { min-width: 0; flex: 1; }.monthly-summary-controls__refresh { padding-inline: 10px; }.monthly-summary-controls__export { flex: 1; }
  .monthly-summary-session-card, .monthly-summary-panel { border-radius: 15px; padding: 16px; }.monthly-summary-status-grid { gap: 8px; }.monthly-summary-status { grid-template-columns: auto 1fr auto; gap: 6px; padding: 11px 9px; }.monthly-summary-status__label { font-size: 11px; }
  .monthly-summary-section-heading { align-items: flex-start; flex-direction: column; }.monthly-summary-section-actions { width: 100%; justify-content: flex-start; }.monthly-summary-section-actions .btn { flex: 1; white-space: nowrap; font-size: 11px; }.monthly-summary-class-tuition-controls { grid-template-columns: 1fr; }.monthly-summary-tuition-class__header { flex-wrap: wrap; }.monthly-summary-tuition-class__summary { flex: 1 1 100%; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; padding: 12px; }.monthly-summary-tuition-class__amount { grid-column: 1; grid-row: 2; }.monthly-summary-tuition-class__chevron { grid-column: 2; grid-row: 1 / span 2; }.monthly-summary-tuition-class__exports { width: 100%; margin: 0; padding: 0 8px 8px; }.monthly-summary-tuition-class__export { flex: 1 1 0; padding-inline: 8px; font-size: 10px; }.monthly-summary-prepaid-status { align-items: flex-start; flex-direction: column; }
  .monthly-summary-navigation { grid-template-columns: 1fr; gap: 10px; }.monthly-summary-navigation__group { max-width: none; }
  .monthly-summary-staff-exports { width: 100%; justify-content: flex-start; }.monthly-summary-staff-exports .btn { flex: 1; }.monthly-summary-staff-person__summary { grid-template-columns: 1fr 1fr; gap: 10px; }.monthly-summary-staff-person__name { grid-column: 1 / -1; }.monthly-summary-staff-person__toggle { justify-self: end; }
  .monthly-summary-student-filters { grid-template-columns: 1fr; }.monthly-summary-cash-grid, .monthly-summary-cash-grid--three, .monthly-summary-cash-grid--five { grid-template-columns: repeat(2, minmax(0, 1fr)); }.monthly-summary-entry-form__grid { grid-template-columns: 1fr 1fr; }.monthly-summary-entry-form__description { grid-column: span 2; }
}
@media (max-width: 430px) { .monthly-summary-controls__refresh-label { display: none; } }
</style>
