import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MonthlySummary } from '@/shared/utils/monthly-summary'
import { monthlySummaryPaths } from '@/modules/admin/monthly-summary-routes'
import AdminMonthlySummaryPage from './AdminMonthlySummaryPage.vue'

const mocks = vi.hoisted(() => ({
  route: { path: '/admin/monthly-summary/learning/classes', query: { month: '2026-11' } as Record<string, string> },
  router: { replace: vi.fn(), push: vi.fn() },
  getMonthlyLearningSummary: vi.fn(),
  getMonthlyFinanceSummary: vi.fn(),
  getMonthlySummary: vi.fn(),
  downloadMonthlyClassTuitionWorkbook: vi.fn(),
  downloadMonthlyClassTuitionPng: vi.fn(),
  downloadMonthlySummaryWorkbook: vi.fn(),
  applyMonthlyFinanceBatch: vi.fn(),
  copyPreviousMonthlyFinanceRates: vi.fn(),
  confirmMonthlyPrepaidSchedule: vi.fn(),
  createMonthlyFinanceEntry: vi.fn(),
  setCompletedSessionTimesheetDecision: vi.fn(),
  downloadMonthlyStaffPayPng: vi.fn(),
  downloadMonthlyStaffPayWorkbook: vi.fn(),
}))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route, useRouter: () => mocks.router, onBeforeRouteUpdate: vi.fn() }))
vi.mock('@/services/data-queries', () => ({
  getMonthlyLearningSummary: mocks.getMonthlyLearningSummary,
  getMonthlyFinanceSummary: mocks.getMonthlyFinanceSummary,
  getMonthlySummary: mocks.getMonthlySummary,
}))
vi.mock('@/modules/admin/utils/monthly-summary-export', () => ({
  downloadMonthlyClassTuitionWorkbook: mocks.downloadMonthlyClassTuitionWorkbook,
  downloadMonthlySummaryWorkbook: mocks.downloadMonthlySummaryWorkbook,
}))
vi.mock('@/modules/admin/utils/monthly-class-tuition-image', () => ({
  downloadMonthlyClassTuitionPng: mocks.downloadMonthlyClassTuitionPng,
}))
vi.mock('@/modules/admin/utils/monthly-staff-pay-export', () => ({
  downloadMonthlyStaffPayPng: mocks.downloadMonthlyStaffPayPng,
  downloadMonthlyStaffPayWorkbook: mocks.downloadMonthlyStaffPayWorkbook,
}))
vi.mock('@/services/commands', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/services/commands')>(),
  applyMonthlyFinanceBatch: mocks.applyMonthlyFinanceBatch,
  copyPreviousMonthlyFinanceRates: mocks.copyPreviousMonthlyFinanceRates,
  confirmMonthlyPrepaidSchedule: mocks.confirmMonthlyPrepaidSchedule,
  createMonthlyFinanceEntry: mocks.createMonthlyFinanceEntry,
  setCompletedSessionTimesheetDecision: mocks.setCompletedSessionTimesheetDecision,
}))

function summary(monthKey = '2026-11', overrides: Partial<MonthlySummary> = {}): MonthlySummary {
  return {
    monthKey,
    sessionCounts: { SCHEDULED: 2, IN_PROGRESS: 1, COMPLETED: 4, CANCELLED: 1 },
    plannedClassCount: 2,
    plannedStudentCount: 4,
    completedClassCount: 2,
    attendedStudentCount: 3,
    attendanceCounts: { PRESENT: 3, LATE: 1, ABSENT: 1, EXCUSED: 1 },
    attendanceRosterCount: 6,
    attendanceRecordedCount: 5,
    attendanceCoverageRate: 5 / 6,
    attendanceRate: 4 / 5,
    classes: [{
      id: 'qa-class-1', code: 'QA-MATH', name: 'QA Toán 5A', completedSessionCount: 2,
      attendanceCounts: { PRESENT: 3, LATE: 1, ABSENT: 1, EXCUSED: 0 }, attendanceRate: 0.8,
      homeworkScoreAverage: 8.5, homeworkScoreCount: 4,
    }],
    students: [{
      id: 'qa-student-1', code: 'QA-S-001', name: 'QA An', completedSessionCount: 2,
      attendanceCounts: { PRESENT: 1, LATE: 1, ABSENT: 0, EXCUSED: 0 }, attendanceRate: 1,
      attendanceRosterCount: 2, attendanceRecordedCount: 2, attendanceCoverageRate: 1,
      homeworkScoreAverage: 8, homeworkScoreCount: 2,
      classBreakdown: [{
        classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A', completedSessionCount: 2,
        attendanceCounts: { PRESENT: 1, LATE: 1, ABSENT: 0, EXCUSED: 0 }, attendanceRate: 1,
        attendanceRosterCount: 2, attendanceRecordedCount: 2, attendanceCoverageRate: 1,
        homeworkScoreAverage: 8, homeworkScoreCount: 2,
      }],
    }],
    classTuitionRates: [{ id: 'qa-rate-tuition', classId: 'qa-class-1', sessionFee: 250000 }],
    tuitionClasses: [{
      id: 'qa-class-1', code: 'QA-MATH', name: 'QA Toán 5A', collectionMode: 'POSTPAID', serviceMonthKey: monthKey,
      activeStudentCount: 1, sessionFee: 250000, sessionCount: 4, scheduleConfirmed: true,
      scheduleConfirmedAt: null, provisionalAmount: 0, amountDue: 900000, amountPaid: 250000, balance: 650000,
    }],
    studentFees: [{
      billingModel: 'CLASS_SESSION', collectionMode: 'POSTPAID', serviceMonthKey: monthKey, isProvisional: false,
      rateId: 'qa-rate-tuition', classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A',
      studentId: 'qa-student-1', studentCode: 'QA-S-001', studentName: 'QA An', monthlyFee: null, sessionFee: 250000, discountPercent: 10,
      adjustmentAmount: 0, adjustmentReason: null,
      eligibleSessionCount: 4, billableSessionCount: 4, makeupSessionCount: 0, totalSessionCount: 4, amountDue: 900000, amountPaid: 250000, balance: 650000,
    }],
    tuitionEstimates: [{
      billingModel: 'CLASS_SESSION', collectionMode: 'POSTPAID', serviceMonthKey: monthKey, isProvisional: false, scheduleConfirmed: true,
      classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A', studentId: 'qa-student-1', studentCode: 'QA-S-001', studentName: 'QA An',
      monthlyFee: null, sessionFee: 250000, discountPercent: 10, adjustmentAmount: 0, adjustmentReason: null,
      eligibleSessionCount: 4, billableSessionCount: 4,
      makeupSessionCount: 0, totalSessionCount: 4, amount: 900000,
    }],
    staffPays: [{
      rateId: 'qa-rate-staff', classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A',
      staffId: 'qa-teacher-1', staffCode: 'QA-T-001', staffName: 'QA Giáo viên', sessionCount: 1, forecastSessionCount: 2,
      sessionFee: 300000, amountDue: 300000, forecastAmount: 600000, amountPaid: 0, balance: 300000,
    }],
    staffSessions: [
      { sessionId: 'qa-session-1', classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A', status: 'SCHEDULED', scheduledStartAt: `${monthKey}-12T10:00:00+07:00`, scheduledEndAt: `${monthKey}-12T11:00:00+07:00`, staffId: 'qa-teacher-1', staffCode: 'QA-T-001', staffName: 'QA Giáo viên', assignmentRole: 'TEACHER', timesheetStatus: null },
      { sessionId: 'qa-session-2', classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A', status: 'COMPLETED', scheduledStartAt: `${monthKey}-05T10:00:00+07:00`, scheduledEndAt: `${monthKey}-05T11:00:00+07:00`, staffId: 'qa-teacher-1', staffCode: 'QA-T-001', staffName: 'QA Giáo viên', assignmentRole: 'TEACHER', timesheetStatus: 'APPROVED' },
      { sessionId: 'qa-session-3', classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A', status: 'COMPLETED', scheduledStartAt: `${monthKey}-19T10:00:00+07:00`, scheduledEndAt: `${monthKey}-19T11:00:00+07:00`, staffId: 'qa-teacher-1', staffCode: 'QA-T-001', staffName: 'QA Giáo viên', assignmentRole: 'TEACHER', timesheetStatus: null },
    ],
    financeEntries: [{
      id: 'qa-entry-1', direction: 'INCOME', entry_type: 'TUITION_PAYMENT', category: 'Học phí',
      amount: 250000, transaction_date: `${monthKey}-15`, payment_method: 'CASH', description: 'QA- Thu học phí đợt 1',
      class_id: 'qa-class-1', student_id: 'qa-student-1', staff_id: null, student_rate_id: null,
      class_tuition_rate_id: 'qa-rate-tuition', staff_rate_id: null,
      classes: { id: 'qa-class-1', code: 'QA-MATH', name: 'QA Toán 5A' },
    }, {
      id: 'qa-entry-expense', direction: 'EXPENSE', entry_type: 'MANUAL', category: 'Chi phí khác', amount: 100000,
      transaction_date: `${monthKey}-16`, payment_method: 'CASH', description: 'QA- Chi phí', class_id: null, student_id: null,
      staff_id: null, student_rate_id: null, class_tuition_rate_id: null, staff_rate_id: null,
    }],
    incomeTotal: 250000,
    expenseTotal: 0,
    financeBalance: 250000,
    tuitionDueTotal: 900000,
    tuitionPaidTotal: 250000,
    staffDueTotal: 300000,
    staffPaidTotal: 0,
    ...overrides,
  }
}

const mounted: Array<{ unmount: () => void }> = []
function setRoute(path: string, month = '2026-11') {
  mocks.route.path = path
  mocks.route.query = { month }
}
function mountPage() {
  const wrapper = mount(AdminMonthlySummaryPage, { global: { stubs: { RouterLink: true } } })
  mounted.push(wrapper)
  return wrapper
}

describe('AdminMonthlySummaryPage child screens', () => {
  beforeEach(() => {
    setRoute(monthlySummaryPaths.classes)
    mocks.router.replace.mockReset()
    mocks.router.push.mockReset()
    mocks.getMonthlyLearningSummary.mockReset().mockImplementation(async (monthKey: string) => summary(monthKey))
    mocks.getMonthlyFinanceSummary.mockReset().mockImplementation(async (monthKey: string) => summary(monthKey))
    mocks.getMonthlySummary.mockReset().mockImplementation(async (monthKey: string) => summary(monthKey))
    mocks.downloadMonthlyClassTuitionWorkbook.mockReset().mockResolvedValue(undefined)
    mocks.downloadMonthlyClassTuitionPng.mockReset().mockResolvedValue(undefined)
    mocks.downloadMonthlySummaryWorkbook.mockReset().mockResolvedValue(undefined)
    mocks.downloadMonthlyStaffPayPng.mockReset().mockResolvedValue(undefined)
    mocks.downloadMonthlyStaffPayWorkbook.mockReset().mockResolvedValue(undefined)
    mocks.applyMonthlyFinanceBatch.mockReset().mockResolvedValue({ saved: true, saved_settings: 0, saved_payments: 0, payment_total: 0 })
    mocks.copyPreviousMonthlyFinanceRates.mockReset().mockResolvedValue({ copied_student_rates: 0, copied_class_tuition_rates: 1, copied_student_discounts: 1, copied_collection_modes: 1, copied_staff_rates: 1 })
    mocks.confirmMonthlyPrepaidSchedule.mockReset().mockResolvedValue({ saved: true })
    mocks.createMonthlyFinanceEntry.mockReset().mockResolvedValue({ saved: true })
    mocks.setCompletedSessionTimesheetDecision.mockReset().mockResolvedValue({ status: 'COMPLETED' })
    vi.stubGlobal('confirm', vi.fn(() => true))
  })
  afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
    vi.unstubAllGlobals()
  })

  it('loads class learning charts without loading the financial screen', async () => {
    const wrapper = mountPage()
    await flushPromises()

    expect(mocks.getMonthlyLearningSummary).toHaveBeenCalledWith('2026-11')
    expect(mocks.getMonthlyFinanceSummary).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Tình hình học tập theo lớp')
    expect(wrapper.text()).toContain('Chuyên cần toàn trung tâm')
    expect(wrapper.text()).toContain('Điểm BTVN')
    expect(wrapper.text()).not.toContain('Sao chép mức tháng trước')
  })

  it('keeps the selected month in the URL when the month changes', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await wrapper.get('#monthly-summary-month').setValue('2026-10')
    await flushPromises()

    expect(mocks.getMonthlyLearningSummary).toHaveBeenLastCalledWith('2026-10')
    expect(mocks.router.replace).toHaveBeenCalledWith({
      path: monthlySummaryPaths.classes,
      query: { month: '2026-10' },
    })
  })

  it('uses two grouped dropdowns and preserves the selected month when navigating', async () => {
    setRoute(monthlySummaryPaths.students)
    const wrapper = mountPage()
    await flushPromises()

    const learningSelect = wrapper.get('#monthly-summary-learning-screen')
    const financeSelect = wrapper.get('#monthly-summary-finance-screen')
    expect((learningSelect.element as HTMLSelectElement).value).toBe(monthlySummaryPaths.students)
    expect((financeSelect.element as HTMLSelectElement).value).toBe('')
    expect(learningSelect.text()).toContain('Theo lớp')
    expect(learningSelect.text()).toContain('Theo học sinh')
    expect(financeSelect.text()).toContain('Học phí')
    expect(financeSelect.text()).toContain('Tổng quan kế toán')
    expect(financeSelect.text()).toContain('Lương')
    expect(financeSelect.text()).toContain('Thu chi khác')

    await financeSelect.setValue(monthlySummaryPaths.cashFlow)
    expect(mocks.router.push).toHaveBeenCalledWith({
      path: monthlySummaryPaths.cashFlow,
      query: { month: '2026-11' },
    })
  })

  it('updates tuition from fresh selected-month data and reports the recalculated amount and counts', async () => {
    setRoute(monthlySummaryPaths.tuition)
    const wrapper = mountPage()
    await flushPromises()

    const updatedSummary = summary('2026-11', {
      studentFees: [{ ...summary('2026-11').studentFees[0]!, eligibleSessionCount: 2, billableSessionCount: 2, amountDue: 500000 }],
      tuitionDueTotal: 500000,
    })
    mocks.getMonthlyFinanceSummary.mockResolvedValueOnce(updatedSummary)
    await wrapper.get('[aria-label="Cập nhật học phí"]').trigger('click')
    await flushPromises()

    expect(mocks.getMonthlyFinanceSummary).toHaveBeenCalledTimes(2)
    expect(mocks.getMonthlyFinanceSummary).toHaveBeenLastCalledWith('2026-11')
    expect(wrapper.text()).toContain('Đã cập nhật học phí tháng 2026-11: 1 lượt học sinh, 2 lượt buổi tính phí.')
    expect(wrapper.text()).toContain('500.000')
    expect(mocks.applyMonthlyFinanceBatch).not.toHaveBeenCalled()
    expect(mocks.createMonthlyFinanceEntry).not.toHaveBeenCalled()
  })

  it('exports a fresh full tuition report for the selected class as a PNG image', async () => {
    setRoute(monthlySummaryPaths.tuition)
    const wrapper = mountPage()
    await flushPromises()

    await wrapper.get('[aria-label="Xuất ảnh PNG học phí lớp QA-MATH"]').trigger('click')
    await flushPromises()

    expect(mocks.getMonthlySummary).toHaveBeenCalledWith('2026-11')
    expect(mocks.downloadMonthlyClassTuitionPng).toHaveBeenCalledWith(summary('2026-11'), 'qa-class-1')
    expect(wrapper.text()).toContain('Đã tạo ảnh PNG học phí lớp QA-MATH tháng 2026-11.')
  })

  it('reports PNG tuition export errors without claiming that an image was created', async () => {
    setRoute(monthlySummaryPaths.tuition)
    mocks.downloadMonthlyClassTuitionPng.mockRejectedValueOnce(new Error('QA PNG export failure'))
    const wrapper = mountPage()
    await flushPromises()

    await wrapper.get('[aria-label="Xuất ảnh PNG học phí lớp QA-MATH"]').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Không xuất được ảnh PNG học phí lớp. Vui lòng thử lại hoặc tải Excel.')
  })

  it('shows a fresh-load failure without changing financial records', async () => {
    setRoute(monthlySummaryPaths.tuition)
    const wrapper = mountPage()
    await flushPromises()
    mocks.getMonthlyFinanceSummary.mockRejectedValueOnce(new Error('QA tuition refresh failure'))

    await wrapper.get('[aria-label="Cập nhật học phí"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Không tải được tổng kết tháng')
    expect(mocks.applyMonthlyFinanceBatch).not.toHaveBeenCalled()
    expect(mocks.createMonthlyFinanceEntry).not.toHaveBeenCalled()
  })

  it('exports the complete selected-month report independently of visible student filters', async () => {
    setRoute(monthlySummaryPaths.students)
    const wrapper = mountPage()
    await flushPromises()
    await wrapper.get('input[type="search"]').setValue('No matching QA student')
    expect(wrapper.text()).toContain('Không có dữ liệu học sinh')

    await wrapper.get('[aria-label="Xuất báo cáo Excel"]').trigger('click')
    await flushPromises()

    expect(mocks.getMonthlySummary).toHaveBeenCalledWith('2026-11')
    expect(mocks.downloadMonthlySummaryWorkbook).toHaveBeenCalledWith(summary('2026-11'))
    expect(wrapper.text()).toContain('Đã tạo báo cáo Excel tháng 2026-11.')
  })

  it('reports Excel export errors without claiming that a file was created', async () => {
    mocks.getMonthlySummary.mockRejectedValueOnce(new Error('QA export failure'))
    const wrapper = mountPage()
    await flushPromises()

    await wrapper.get('[aria-label="Xuất báo cáo Excel"]').trigger('click')
    await flushPromises()

    expect(mocks.downloadMonthlySummaryWorkbook).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Không xuất được báo cáo Excel')
  })

  it('filters student charts by class and student name', async () => {
    const secondStudent = {
      id: 'qa-student-2', code: 'QA-S-002', name: 'QA Linh', completedSessionCount: 1,
      attendanceCounts: { PRESENT: 0, LATE: 0, ABSENT: 1, EXCUSED: 0 }, attendanceRate: 0,
      attendanceRosterCount: 1, attendanceRecordedCount: 1, attendanceCoverageRate: 1,
      homeworkScoreAverage: null, homeworkScoreCount: 0,
      classBreakdown: [{
        classId: 'qa-class-2', classCode: 'QA-ENG', className: 'QA Anh 8B', completedSessionCount: 1,
        attendanceCounts: { PRESENT: 0, LATE: 0, ABSENT: 1, EXCUSED: 0 }, attendanceRate: 0,
        attendanceRosterCount: 1, attendanceRecordedCount: 1, attendanceCoverageRate: 1,
        homeworkScoreAverage: null, homeworkScoreCount: 0,
      }],
    }
    mocks.getMonthlyLearningSummary.mockResolvedValue(summary('2026-11', {
      classes: [...summary().classes, { id: 'qa-class-2', code: 'QA-ENG', name: 'QA Anh 8B', completedSessionCount: 1, attendanceCounts: { PRESENT: 0, LATE: 0, ABSENT: 1, EXCUSED: 0 }, attendanceRate: 0, homeworkScoreAverage: null, homeworkScoreCount: 0 }],
      students: [...summary().students, secondStudent],
    }))
    setRoute(monthlySummaryPaths.students)
    const wrapper = mountPage()
    await flushPromises()

    await wrapper.get('input[type="search"]').setValue('Linh')
    expect(wrapper.text()).toContain('QA Linh')
    expect(wrapper.text()).not.toContain('QA An')

    await wrapper.get('input[type="search"]').setValue('')
    await wrapper.get('.monthly-summary-student-filters select').setValue('qa-class-2')
    expect(wrapper.text()).toContain('QA Linh')
    expect(wrapper.text()).not.toContain('QA An')
    expect(wrapper.text()).toContain('QA-ENG')
  })

  it('sends changed tuition settings and only explicitly entered payment amounts in one batch', async () => {
    setRoute(monthlySummaryPaths.tuition)
    const wrapper = mountPage()
    await flushPromises()
    await wrapper.get('.monthly-summary-tuition-class__summary').trigger('click')
    expect(wrapper.get('[aria-label="Phân loại thu học phí lớp QA Toán 5A"]').isDisabled()).toBe(true)
    await wrapper.get('[aria-label="Giá học phí mỗi buổi của lớp QA Toán 5A"]').setValue('280000')
    await wrapper.get('[aria-label="Phần trăm giảm giá của QA An"]').setValue('35')
    const payment = wrapper.get('[aria-label="Số tiền thu của QA An lớp QA Toán 5A"]')
    expect((payment.element as HTMLInputElement).value).toBe('')
    await payment.setValue('100000')
    const submit = wrapper.findAll('button').find((button) => button.text().startsWith('Gửi tất cả'))
    mocks.applyMonthlyFinanceBatch.mockResolvedValueOnce({ saved: true, saved_settings: 2, saved_payments: 1, payment_total: 100000 })
    await submit!.trigger('click')
    await flushPromises()
    expect(mocks.applyMonthlyFinanceBatch).toHaveBeenCalledWith({
      month_key: '2026-11', scope: 'TUITION',
      class_tuition_rates: [{ class_id: 'qa-class-1', session_fee: 280000 }],
      student_discounts: [{ class_id: 'qa-class-1', student_id: 'qa-student-1', discount_percent: 35 }],
      student_tuition_adjustments: [],
      collection_modes: [],
      payments: [{ class_id: 'qa-class-1', student_id: 'qa-student-1', amount: 100000 }],
      transaction_date: '2026-11-01', payment_method: 'CASH',
    })
    expect(wrapper.text()).toContain('Đã gửi một lần: 2 thiết lập, 1 khoản thanh toán')
  })

  it('keeps prepaid tuition provisional until schedule confirmation and disables payment', async () => {
    const prepaidSummary = summary('2026-11', {
      tuitionClasses: [{
        id: 'qa-class-1', code: 'QA-MATH', name: 'QA Toán 5A', collectionMode: 'PREPAID', serviceMonthKey: '2026-12',
        activeStudentCount: 1, sessionFee: 250000, sessionCount: 4, scheduleConfirmed: false,
        scheduleConfirmedAt: null, provisionalAmount: 900000, amountDue: 0, amountPaid: 0, balance: 0,
      }],
      studentFees: [{
        ...summary().studentFees[0]!, collectionMode: 'PREPAID', serviceMonthKey: '2026-12', isProvisional: true,
        makeupSessionCount: 1, billableSessionCount: 3, amountPaid: 0, balance: null,
      }],
      tuitionDueTotal: 0,
    })
    mocks.getMonthlyFinanceSummary.mockResolvedValue(prepaidSummary)
    setRoute(monthlySummaryPaths.tuition)
    const wrapper = mountPage()
    await flushPromises()
    await wrapper.get('.monthly-summary-tuition-class__summary').trigger('click')

    expect(wrapper.text()).toContain('Tạm tính.')
    expect(wrapper.text()).toContain('Chốt lịch tháng tới')
    expect(wrapper.text()).toContain('Buổi được bù')
    const tuitionPayment = wrapper.get('[aria-label="Số tiền thu của QA An lớp QA Toán 5A"]')
    expect(tuitionPayment.isDisabled()).toBe(true)
    expect(wrapper.text()).toContain('0 ₫')

    await wrapper.get('[aria-label="Phân loại thu học phí lớp QA Toán 5A"]').setValue('POSTPAID')
    const submit = wrapper.findAll('button').find((button) => button.text().startsWith('Gửi tất cả'))
    await submit!.trigger('click')
    await flushPromises()
    expect(mocks.applyMonthlyFinanceBatch).toHaveBeenCalledWith(expect.objectContaining({
      month_key: '2026-11', scope: 'TUITION', collection_modes: [{ class_id: 'qa-class-1', collection_mode: 'POSTPAID' }],
    }))

    const confirm = wrapper.findAll('button').find((button) => button.text().trim() === 'Chốt lịch tháng tới')
    await confirm!.trigger('click')
    await flushPromises()
    expect(mocks.confirmMonthlyPrepaidSchedule).toHaveBeenCalledWith({ month_key: '2026-11', class_id: 'qa-class-1' })
  })

  it('sends salary rates and explicit partial payments in a single batch', async () => {
    setRoute(monthlySummaryPaths.staffPay)
    const wrapper = mountPage()
    await flushPromises()

    expect(mocks.getMonthlyFinanceSummary).toHaveBeenCalledWith('2026-11')
    expect(wrapper.text()).toContain('Lương phải trả')
    expect(wrapper.text()).toContain('QA Giáo viên')
    await wrapper.get('[aria-label="Kiểu xem báo cáo lương"] button:nth-child(2)').trigger('click')
    await wrapper.get('.monthly-summary-staff-person__summary').trigger('click')
    await wrapper.get('[aria-label="Lương mỗi buổi của QA Giáo viên lớp QA Toán 5A"]').setValue('320000')
    await wrapper.get('[aria-label="Số tiền trả cho QA Giáo viên lớp QA Toán 5A"]').setValue('100000')
    const submit = wrapper.findAll('button').find((button) => button.text().startsWith('Gửi tất cả'))
    await submit!.trigger('click')
    await flushPromises()
    expect(mocks.applyMonthlyFinanceBatch).toHaveBeenCalledWith(expect.objectContaining({
      month_key: '2026-11', scope: 'STAFF',
      staff_rates: [{ class_id: 'qa-class-1', staff_id: 'qa-teacher-1', session_fee: 320000 }],
      payments: [{ class_id: 'qa-class-1', staff_id: 'qa-teacher-1', amount: 100000 }],
      transaction_date: '2026-11-01', payment_method: 'CASH',
    }))
  })

  it('refreshes salary from source data without writing a salary transaction', async () => {
    setRoute(monthlySummaryPaths.staffPay)
    const wrapper = mountPage()
    await flushPromises()
    mocks.getMonthlyFinanceSummary.mockResolvedValueOnce(summary('2026-11', {
      staffPays: [{ ...summary().staffPays[0]!, sessionCount: 0, amountDue: 0, balance: 0 }],
      staffDueTotal: 0,
    }))

    await wrapper.get('[aria-label="Cập nhật lương"]').trigger('click')
    await flushPromises()

    expect(mocks.getMonthlyFinanceSummary).toHaveBeenCalledTimes(2)
    expect(mocks.getMonthlyFinanceSummary).toHaveBeenLastCalledWith('2026-11')
    expect(wrapper.text()).toContain('Đã cập nhật lương tháng 2026-11: 1 buổi chấm công đã duyệt, phải trả 0 ₫.')
    expect(mocks.applyMonthlyFinanceBatch).not.toHaveBeenCalled()
    expect(mocks.setCompletedSessionTimesheetDecision).not.toHaveBeenCalled()
  })

  it('shows completed work dates and allows adding, editing, and removing timesheet decisions', async () => {
    setRoute(monthlySummaryPaths.staffPay)
    const wrapper = mountPage()
    await flushPromises()
    await wrapper.get('[aria-label="Kiểu xem báo cáo lương"] button:nth-child(2)').trigger('click')
    await wrapper.get('.monthly-summary-staff-person__summary').trigger('click')

    const details = wrapper.get('.monthly-summary-staff-timesheets')
    expect(details.text()).toContain('5 thg 11, 2026')
    expect(details.text()).toContain('Đã duyệt · tính lương')
    expect(details.text()).toContain('19 thg 11, 2026')
    expect(details.text()).toContain('Thêm chấm công')
    await details.findAll('button').find((button) => button.text() === 'Thêm chấm công')!.trigger('click')
    await flushPromises()
    expect(mocks.setCompletedSessionTimesheetDecision).toHaveBeenNthCalledWith(1, {
      session_id: 'qa-session-3', staff_id: 'qa-teacher-1', eligible: true,
    })

    const refreshedDetails = wrapper.get('.monthly-summary-staff-timesheets')
    await refreshedDetails.findAll('button').find((button) => button.text() === 'Sửa chấm công')!.trigger('click')
    await refreshedDetails.get('select').setValue('false')
    await refreshedDetails.findAll('button').find((button) => button.text() === 'Lưu sửa')!.trigger('click')
    await flushPromises()
    expect(mocks.setCompletedSessionTimesheetDecision).toHaveBeenNthCalledWith(2, {
      session_id: 'qa-session-2', staff_id: 'qa-teacher-1', eligible: false,
    })

    const finalDetails = wrapper.get('.monthly-summary-staff-timesheets')
    await finalDetails.findAll('button').find((button) => button.text() === 'Xóa chấm công')!.trigger('click')
    await flushPromises()
    expect(mocks.setCompletedSessionTimesheetDecision).toHaveBeenNthCalledWith(3, {
      session_id: 'qa-session-2', staff_id: 'qa-teacher-1', eligible: false,
    })
    expect(wrapper.text()).toContain('lịch sử chấm công được giữ lại')
  })

  it('switches salary between the assigned-session calendar and staff list and exports each selected view', async () => {
    setRoute(monthlySummaryPaths.staffPay)
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.get('.monthly-summary-staff-calendar').text()).toContain('QA Giáo viên')
    expect(wrapper.get('.monthly-summary-staff-calendar').text()).toContain('Đã lên lịch')
    expect(wrapper.text()).not.toContain('Chưa nhập mức lương')
    await wrapper.get('[aria-label="Xuất ảnh lịch"]').trigger('click')
    await flushPromises()
    expect(mocks.downloadMonthlyStaffPayPng).toHaveBeenLastCalledWith(summary('2026-11'), 'calendar')
    await wrapper.get('[aria-label="Kiểu xem báo cáo lương"] button:nth-child(2)').trigger('click')
    expect(wrapper.get('.monthly-summary-staff-person__summary').text()).toContain('QA Giáo viên')
    expect(wrapper.get('.monthly-summary-staff-person__summary').text()).toContain('1 buổi chấm công đã duyệt')

    await wrapper.get('[aria-label="Xuất ảnh danh sách"]').trigger('click')
    await flushPromises()
    expect(mocks.downloadMonthlyStaffPayPng).toHaveBeenCalledWith(summary('2026-11'), 'list')
    await wrapper.get('[aria-label="Xuất Excel lương"]').trigger('click')
    await flushPromises()
    expect(mocks.downloadMonthlyStaffPayWorkbook).toHaveBeenCalledWith(summary('2026-11'))
  })

  it('marks employee totals and class rows incomplete when a salary rate is missing', async () => {
    const source = summary()
    mocks.getMonthlyFinanceSummary.mockResolvedValue(summary('2026-11', {
      staffPays: [{ ...source.staffPays[0]!, rateId: null, sessionFee: null, amountDue: null, balance: null }],
      staffDueTotal: 0,
    }))
    setRoute(monthlySummaryPaths.staffPay)
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.text()).toContain('1 mức lương/buổi chưa nhập')
    await wrapper.get('[aria-label="Kiểu xem báo cáo lương"] button:nth-child(2)').trigger('click')
    expect(wrapper.get('.monthly-summary-staff-person__summary').text()).toContain('Chưa đủ mức lương')
    await wrapper.get('.monthly-summary-staff-person__summary').trigger('click')
    expect(wrapper.text()).toContain('Chưa nhập mức lương')
    expect(wrapper.get('[aria-label="Xuất Excel lương"]').attributes('disabled')).toBeUndefined()
  })

  it('retains batch drafts after an atomic server rejection and shows the failed row', async () => {
    setRoute(monthlySummaryPaths.tuition)
    const wrapper = mountPage()
    await flushPromises()
    await wrapper.get('.monthly-summary-tuition-class__summary').trigger('click')
    await wrapper.get('[aria-label="Giá học phí mỗi buổi của lớp QA Toán 5A"]').setValue('275000')
    const failure = Object.assign(new Error('FINANCE_BATCH_ITEM_FAILED'), {
      details: { item_type: 'class_tuition_rate', row_key: 'qa-class-1', reason_code: 'INVALID_INPUT' },
    })
    mocks.applyMonthlyFinanceBatch.mockRejectedValueOnce(failure)
    await wrapper.findAll('button').find((button) => button.text().startsWith('Gửi tất cả'))!.trigger('click')
    await flushPromises()

    expect(wrapper.get('[aria-label="Giá học phí mỗi buổi của lớp QA Toán 5A"]').element).toHaveProperty('value', '275000')
    expect(wrapper.text()).toContain('Không có thay đổi nào được lưu. Dòng QA-MATH · giá học phí')
    expect(mocks.applyMonthlyFinanceBatch).toHaveBeenCalledTimes(1)
  })

  it('shows transaction-month cash and service-period obligations without adding subsets twice', async () => {
    const ledger = [
      ...summary().financeEntries,
      { id: 'qa-entry-2', direction: 'EXPENSE' as const, entry_type: 'STAFF_PAYMENT' as const, category: 'Lương', amount: 100000,
        transaction_date: '2026-11-20', payment_method: 'BANK_TRANSFER' as const, description: 'QA- Lương', class_id: 'qa-class-1',
        student_id: null, staff_id: 'qa-teacher-1', student_rate_id: null, class_tuition_rate_id: null, staff_rate_id: 'qa-rate-staff',
        staff: { id: 'qa-teacher-1', staff_code: 'QA-T-001', full_name: 'QA Giáo viên' } },
    ]
    mocks.getMonthlyFinanceSummary.mockResolvedValue(summary('2026-11', {
      financeEntries: ledger, incomeTotal: 250000, expenseTotal: 100000, financeBalance: 150000,
      staffPays: [{ ...summary().staffPays[0]!, amountPaid: 30000, balance: 570000 }],
      staffPaidTotal: 30000,
    }))
    setRoute(monthlySummaryPaths.accountingOverview)
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.text()).toContain('Tổng quan kế toán')
    expect(wrapper.text()).toContain('Tổng thu thực tế')
    expect(wrapper.text()).toContain('Tỷ trọng theo danh mục')
    expect(wrapper.text()).toContain('50%')
    expect(wrapper.text()).toContain('Tạm tính · tháng')
    expect(wrapper.text()).toContain('Thu dự kiến')
    expect(wrapper.text()).toContain('Chi dự kiến')
    expect(wrapper.text()).toContain('Còn lại dự kiến')
    expect(wrapper.text()).toContain('Học phí dự kiến')
    expect(wrapper.text()).toContain('Lương dự kiến')
    expect(wrapper.text()).toContain('Chi phí khác')
    expect(wrapper.text()).toContain('Thu học phí trong tháng giao dịch')
    expect(wrapper.text()).toContain('Đã trả lương trong tháng giao dịch')
    expect(wrapper.text()).toContain('Đã trả lũy kế cho kỳ lương')
    expect(wrapper.text()).toContain('Chi tiết theo nhân sự')
    expect(wrapper.text()).toContain('không cộng thêm lần nữa')
    expect(wrapper.text()).toContain('QA- Lương')
    expect(mocks.getMonthlyFinanceSummary).toHaveBeenCalledWith('2026-11')
  })

  it('withholds the projected net when tuition or payroll rates are missing', async () => {
    const source = summary()
    mocks.getMonthlyFinanceSummary.mockResolvedValue(summary('2026-11', {
      tuitionEstimates: [{ ...source.tuitionEstimates[0]!, amount: null }],
      staffPays: [{ ...source.staffPays[0]!, sessionFee: null, forecastAmount: null }],
    }))
    setRoute(monthlySummaryPaths.accountingOverview)
    const wrapper = mountPage()
    await flushPromises()

    const estimate = wrapper.get('[aria-labelledby="monthly-summary-estimate-title"]')
    expect(estimate.text()).toContain('Chưa đủ dữ liệu để tính số ròng')
    expect(estimate.text()).toContain('thiếu mức học phí của 1 học sinh')
    expect(estimate.text()).toContain('thiếu mức lương của 1 nhân sự/lớp')
    expect(estimate.text()).toContain('Thiếu mức học phí')
    expect(estimate.text()).toContain('Thiếu mức lương/buổi')
  })

  it('keeps actual cash flow separate from tuition due and renders the manual entry form', async () => {
    setRoute(monthlySummaryPaths.cashFlow)
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.text()).toContain('Tổng thu')
    expect(wrapper.text()).toContain('Tổng chi')
    expect(wrapper.text()).not.toContain('Học phí phải thu')
    expect(wrapper.text()).toContain('Thêm khoản thu/chi')
    expect(wrapper.text()).toContain('QA- Thu học phí đợt 1')
  })

  it('shows a recoverable error state and retries the selected screen', async () => {
    mocks.getMonthlyLearningSummary.mockRejectedValueOnce(new Error('QA summary load failure'))
    const wrapper = mountPage()
    await flushPromises()
    expect(wrapper.text()).toContain('Chưa tải được tổng kết')

    const retry = wrapper.findAll('button').find((button) => button.text().trim() === 'Thử lại')
    await retry!.trigger('click')
    await flushPromises()
    expect(mocks.getMonthlyLearningSummary).toHaveBeenLastCalledWith('2026-11')
    expect(wrapper.text()).toContain('Tình hình học tập theo lớp')
  })
})
