<script setup lang="ts">
import { computed } from 'vue'
import AppState from '@/app/components/AppState.vue'
import DetailModal from '@/app/components/DetailModal.vue'
import type {
  MonthlyTuitionAuditDecision,
  MonthlyTuitionAuditReason,
  MonthlyTuitionAuditResult,
  MonthlyTuitionAuditSession,
} from '@/shared/utils/monthly-summary'
import { formatBusinessDate, formatBusinessMonth, formatBusinessTime, getBusinessDateKey } from '@/shared/utils/session-calendar'

const props = defineProps<{
  modelValue: boolean
  busy: boolean
  errorMessage: string
  result: MonthlyTuitionAuditResult | null
  monthKey: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  retry: []
}>()

const moneyFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })
const classGroups = computed(() => {
  if (!props.result) return []
  const byClass = new Map<string, { id: string; code: string | null; name: string; students: MonthlyTuitionAuditResult['students'] }>()
  for (const student of props.result.students) {
    const group = byClass.get(student.classId) ?? {
      id: student.classId,
      code: student.classCode,
      name: student.className,
      students: [],
    }
    group.students.push(student)
    byClass.set(student.classId, group)
  }
  return [...byClass.values()].sort((left, right) => (left.code ?? left.name).localeCompare(right.code ?? right.name, 'vi'))
})

const classSummary = computed(() => new Map((props.result?.summary.tuitionClasses ?? []).map((row) => [row.id, row])))
const provisionalTotal = computed(() => (props.result?.summary.tuitionClasses ?? [])
  .reduce((sum, row) => sum + row.provisionalAmount, 0))
const missingRateCount = computed(() => props.result?.students.filter((student) => student.amountDue === null).length ?? 0)

function missingRatesInClass(classId: string) {
  return props.result?.students.filter((student) => student.classId === classId && student.amountDue === null).length ?? 0
}

function formatMoney(value: number | null | undefined) {
  return value === null || value === undefined ? 'Chưa đủ mức giá' : `${moneyFormat.format(value)} ₫`
}

function decisionLabel(session: MonthlyTuitionAuditSession): string {
  const reasonLabels: Record<MonthlyTuitionAuditReason, string> = {
    ELIGIBLE: 'Đủ điều kiện',
    SESSION_CANCELLED: 'Buổi đã hủy',
    SESSION_NOT_COMPLETED: 'Buổi chưa hoàn tất',
    NOT_IN_ROSTER: 'Học sinh không có trong roster buổi này',
    MEMBERSHIP_NOT_EFFECTIVE: 'Membership chưa hiệu lực vào ngày học',
    ATTENDANCE_NOT_EXCUSED: 'Không phải buổi hoàn thành có phép',
    MAKEUP_LIMIT_REACHED: 'Đã vượt số buổi có thể bù',
  }
  const decisionLabels: Record<MonthlyTuitionAuditDecision, string> = {
    SERVICE_INCLUDED: session.purpose === 'SERVICE' ? 'Được tính vào kỳ phí' : '—',
    SERVICE_EXCLUDED: reasonLabels[session.reason],
    MAKEUP_APPLIED: 'Được dùng bù một buổi thu trước',
    MAKEUP_EXCLUDED: reasonLabels[session.reason],
  }
  return decisionLabels[session.decision]
}

function statusLabel(session: MonthlyTuitionAuditSession) {
  return {
    SCHEDULED: 'Đã lên lịch',
    IN_PROGRESS: 'Đang diễn ra',
    COMPLETED: 'Hoàn tất',
    CANCELLED: 'Đã hủy',
  }[session.status]
}

function attendanceLabel(session: MonthlyTuitionAuditSession) {
  if (!session.attendanceStatus) return '—'
  return {
    PRESENT: 'Có mặt',
    LATE: 'Đi muộn',
    ABSENT: 'Vắng',
    EXCUSED: 'Có phép',
  }[session.attendanceStatus]
}
</script>

<template>
  <DetailModal
    :model-value="modelValue"
    title="Đối soát học phí"
    :description="`Tính lại từ dữ liệu hiện tại · ${formatBusinessMonth(`${monthKey}-01`)}`"
    size="xl"
    :busy="busy"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <AppState v-if="busy" kind="loading" title="Đang đối soát học phí" message="Đang tải toàn bộ buổi, roster và membership trong kỳ dịch vụ." />
    <AppState v-else-if="errorMessage" kind="error" title="Chưa đối soát được học phí" :message="errorMessage" retry-label="Thử đối soát lại" @retry="emit('retry')" />
    <template v-else-if="result">
      <p class="tuition-audit-note">Đây là kết quả tính lại để kiểm tra. Học phí phải thu được tính từ mức giá, roster, membership và buổi học; đối soát không sửa mức giá, khoản đã thu hoặc sổ giao dịch.</p>
      <div class="tuition-audit-totals">
        <article><span>Học phí đã tính được</span><strong>{{ formatMoney(result.summary.tuitionDueTotal) }}</strong></article>
        <article><span>Thu trước đang tạm tính</span><strong>{{ formatMoney(provisionalTotal) }}</strong></article>
        <article><span>Học sinh có buổi đủ điều kiện</span><strong>{{ result.students.length }}</strong></article>
      </div>
      <p v-if="missingRateCount" class="tuition-audit-warning">{{ missingRateCount }} lượt học sinh chưa có mức giá hợp lệ. Tổng đã tính không bao gồm các lượt này.</p>
      <AppState v-if="!result.students.length" kind="empty" title="Không có học phí đủ điều kiện" message="Không có học sinh đang hoạt động với buổi đủ điều kiện trong kỳ dịch vụ này." />
      <div v-else class="tuition-audit-classes">
        <details v-for="group in classGroups" :key="group.id" class="tuition-audit-class" open>
          <summary>
            <span><strong>{{ group.code || group.name }}</strong><small>{{ group.name }} · {{ group.students.length }} học sinh</small></span>
            <span class="tuition-audit-class__amount">{{ formatMoney(classSummary.get(group.id)?.amountDue) }}<small v-if="missingRatesInClass(group.id)">{{ missingRatesInClass(group.id) }} lượt thiếu mức giá</small><small v-if="(classSummary.get(group.id)?.provisionalAmount ?? 0) > 0">Tạm tính: {{ formatMoney(classSummary.get(group.id)?.provisionalAmount) }}</small></span>
          </summary>
          <div class="tuition-audit-students">
            <details v-for="student in group.students" :key="`${student.classId}:${student.studentId}`" class="tuition-audit-student">
              <summary>
                <span><strong>{{ student.studentName }}</strong><small>{{ student.billingModel === 'MONTHLY' ? `Phân bổ ${student.eligibleSessionCount}/${student.totalSessionCount} buổi · mức tháng ${formatMoney(student.monthlyFee)}` : `${student.billableSessionCount} buổi tính phí · ${student.makeupSessionCount} buổi bù · ${student.eligibleSessionCount}/${student.totalSessionCount} buổi dịch vụ` }}</small></span>
                <span class="tuition-audit-student__amount"><strong>{{ student.isProvisional ? 'Tạm tính · ' : '' }}{{ formatMoney(student.amountDue) }}</strong><small v-if="student.billingModel === 'CLASS_SESSION'">{{ formatMoney(student.sessionFee) }}/buổi · giảm {{ student.discountPercent }}%</small></span>
              </summary>
              <div class="tuition-audit-table-wrap">
                <table class="tuition-audit-table">
                  <thead><tr><th>Ngày học</th><th>Loại buổi</th><th>Trạng thái</th><th>Điểm danh</th><th>Roster</th><th>Membership</th><th>Kết quả đối soát</th></tr></thead>
                  <tbody>
                    <tr v-for="session in student.sessions" :key="`${session.purpose}:${session.sessionId}`" :class="{ 'tuition-audit-row--excluded': session.decision === 'SERVICE_EXCLUDED' || (session.decision === 'MAKEUP_EXCLUDED' && session.reason !== 'MAKEUP_LIMIT_REACHED') }">
                      <td>{{ formatBusinessDate(getBusinessDateKey(session.scheduledStartAt)) }} · {{ formatBusinessTime(session.scheduledStartAt) }}</td>
                      <td>{{ session.purpose === 'MAKEUP' ? 'Xét bù' : 'Kỳ dịch vụ' }}</td>
                      <td>{{ statusLabel(session) }}</td>
                      <td>{{ attendanceLabel(session) }}</td>
                      <td>{{ session.inRoster ? 'Có' : 'Không' }}</td>
                      <td>{{ session.membershipEffective ? 'Có hiệu lực' : 'Không hiệu lực' }}</td>
                      <td>{{ decisionLabel(session) }}</td>
                    </tr>
                    <tr v-if="!student.sessions.length"><td colspan="7" class="tuition-audit-empty">Không có buổi trong nguồn tính phí.</td></tr>
                  </tbody>
                </table>
              </div>
            </details>
          </div>
        </details>
      </div>
    </template>
    <AppState v-else kind="empty" title="Chưa có kết quả đối soát" message="Thử đối soát lại để tải dữ liệu tháng mới nhất." />
    <template #footer>
      <button class="btn btn-outline-primary" type="button" :disabled="busy" @click="emit('update:modelValue', false)">Đóng</button>
    </template>
  </DetailModal>
</template>

<style scoped>
.tuition-audit-note { margin: 0 0 14px; border-left: 3px solid #0c7983; padding: 8px 11px; color: #51656a; background: #f4f9f8; font-size: 12px; line-height: 1.5; }
.tuition-audit-warning { margin: -7px 0 14px; color: #8a4b2d; font-size: 12px; }
.tuition-audit-totals { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px; margin-bottom: 16px; }
.tuition-audit-totals article { display: grid; gap: 5px; border: 1px solid #e2ebe8; border-radius: 10px; padding: 11px; }
.tuition-audit-totals span, .tuition-audit-class summary small, .tuition-audit-student summary small { color: #5c7073; font-size: 11px; }
.tuition-audit-totals strong { color: #1d3033; font-size: 15px; }
.tuition-audit-classes, .tuition-audit-students { display: grid; gap: 9px; }
.tuition-audit-class, .tuition-audit-student { border: 1px solid #dfe9e5; border-radius: 10px; background: #fff; }
.tuition-audit-class > summary, .tuition-audit-student > summary { display: flex; align-items: center; justify-content: space-between; gap: 12px; cursor: pointer; list-style: none; }
.tuition-audit-class > summary::-webkit-details-marker, .tuition-audit-student > summary::-webkit-details-marker { display: none; }
.tuition-audit-class > summary { padding: 12px 14px; background: #f7faf9; }
.tuition-audit-class > summary > span:first-child, .tuition-audit-student > summary > span:first-child { display: grid; gap: 3px; }
.tuition-audit-class__amount, .tuition-audit-student__amount { display: grid; gap: 3px; justify-items: end; font-size: 12px; font-weight: 700; text-align: right; }
.tuition-audit-class__amount small, .tuition-audit-student__amount small { font-weight: 400; }
.tuition-audit-students { padding: 10px; }
.tuition-audit-student > summary { padding: 10px 12px; }
.tuition-audit-table-wrap { overflow-x: auto; padding: 0 10px 10px; }
.tuition-audit-table { width: 100%; border-collapse: collapse; font-size: 11px; }
.tuition-audit-table th, .tuition-audit-table td { border-bottom: 1px solid #edf1ef; padding: 8px 7px; text-align: left; white-space: nowrap; }
.tuition-audit-table th { color: #5c7073; font-size: 10px; font-weight: 700; }
.tuition-audit-row--excluded td:last-child { color: #8a4b4b; }
.tuition-audit-empty { color: #657a7d; text-align: center !important; }
@media (max-width: 680px) {
  .tuition-audit-totals { grid-template-columns: 1fr; }
  .tuition-audit-class > summary, .tuition-audit-student > summary { align-items: flex-start; }
  .tuition-audit-class__amount, .tuition-audit-student__amount { white-space: nowrap; }
}
</style>
