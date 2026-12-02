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
  downloadMonthlySummaryWorkbook: vi.fn(),
  copyPreviousMonthlyFinanceRates: vi.fn(),
  saveMonthlyClassTuitionRate: vi.fn(),
  saveMonthlyStudentTuitionDiscount: vi.fn(),
  saveMonthlyTuitionCollectionMode: vi.fn(),
  confirmMonthlyPrepaidSchedule: vi.fn(),
  saveMonthlyStaffRate: vi.fn(),
  recordMonthlyFinancePayment: vi.fn(),
  createMonthlyFinanceEntry: vi.fn(),
}))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route, useRouter: () => mocks.router }))
vi.mock('@/services/data-queries', () => ({
  getMonthlyLearningSummary: mocks.getMonthlyLearningSummary,
  getMonthlyFinanceSummary: mocks.getMonthlyFinanceSummary,
  getMonthlySummary: mocks.getMonthlySummary,
}))
vi.mock('@/modules/admin/utils/monthly-summary-export', () => ({
  downloadMonthlySummaryWorkbook: mocks.downloadMonthlySummaryWorkbook,
}))
vi.mock('@/services/commands', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/services/commands')>(),
  copyPreviousMonthlyFinanceRates: mocks.copyPreviousMonthlyFinanceRates,
  saveMonthlyClassTuitionRate: mocks.saveMonthlyClassTuitionRate,
  saveMonthlyStudentTuitionDiscount: mocks.saveMonthlyStudentTuitionDiscount,
  saveMonthlyTuitionCollectionMode: mocks.saveMonthlyTuitionCollectionMode,
  confirmMonthlyPrepaidSchedule: mocks.confirmMonthlyPrepaidSchedule,
  saveMonthlyStaffRate: mocks.saveMonthlyStaffRate,
  recordMonthlyFinancePayment: mocks.recordMonthlyFinancePayment,
  createMonthlyFinanceEntry: mocks.createMonthlyFinanceEntry,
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
      eligibleSessionCount: 4, billableSessionCount: 4, makeupSessionCount: 0, totalSessionCount: 4, amountDue: 900000, amountPaid: 250000, balance: 650000,
    }],
    staffPays: [{
      rateId: 'qa-rate-staff', classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A',
      staffId: 'qa-teacher-1', staffCode: 'QA-T-001', staffName: 'QA Giáo viên', sessionCount: 2,
      sessionFee: 300000, amountDue: 600000, amountPaid: 0, balance: 600000,
    }],
    financeEntries: [{
      id: 'qa-entry-1', direction: 'INCOME', entry_type: 'TUITION_PAYMENT', category: 'Học phí',
      amount: 250000, transaction_date: `${monthKey}-15`, payment_method: 'CASH', description: 'QA- Thu học phí đợt 1',
      class_id: 'qa-class-1', student_id: 'qa-student-1', staff_id: null, student_rate_id: null,
      class_tuition_rate_id: 'qa-rate-tuition', staff_rate_id: null,
      classes: { id: 'qa-class-1', code: 'QA-MATH', name: 'QA Toán 5A' },
    }],
    incomeTotal: 250000,
    expenseTotal: 0,
    financeBalance: 250000,
    tuitionDueTotal: 900000,
    tuitionPaidTotal: 250000,
    staffDueTotal: 600000,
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
    mocks.downloadMonthlySummaryWorkbook.mockReset().mockResolvedValue(undefined)
    mocks.copyPreviousMonthlyFinanceRates.mockReset().mockResolvedValue({ copied_student_rates: 0, copied_class_tuition_rates: 1, copied_student_discounts: 1, copied_collection_modes: 1, copied_staff_rates: 1 })
    mocks.saveMonthlyClassTuitionRate.mockReset().mockResolvedValue({ saved: true })
    mocks.saveMonthlyStudentTuitionDiscount.mockReset().mockResolvedValue({ saved: true })
    mocks.saveMonthlyTuitionCollectionMode.mockReset().mockResolvedValue({ saved: true })
    mocks.confirmMonthlyPrepaidSchedule.mockReset().mockResolvedValue({ saved: true })
    mocks.saveMonthlyStaffRate.mockReset().mockResolvedValue({ saved: true })
    mocks.recordMonthlyFinancePayment.mockReset().mockResolvedValue({ saved: true })
    mocks.createMonthlyFinanceEntry.mockReset().mockResolvedValue({ saved: true })
  })
  afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()))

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
    expect(financeSelect.text()).toContain('Lương')
    expect(financeSelect.text()).toContain('Thu chi khác')

    await financeSelect.setValue(monthlySummaryPaths.cashFlow)
    expect(mocks.router.push).toHaveBeenCalledWith({
      path: monthlySummaryPaths.cashFlow,
      query: { month: '2026-11' },
    })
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

  it('preserves tuition copying, class rate editing, and per-student discounts', async () => {
    setRoute(monthlySummaryPaths.tuition)
    const wrapper = mountPage()
    await flushPromises()

    const copy = wrapper.findAll('button').find((button) => button.text().includes('Sao chép mức tháng trước'))
    expect(copy).toBeDefined()
    await copy!.trigger('click')
    await flushPromises()
    expect(mocks.copyPreviousMonthlyFinanceRates).toHaveBeenCalledWith('2026-11')
    expect(wrapper.text()).toContain('Đã sao chép')

    await wrapper.get('.monthly-summary-tuition-class__summary').trigger('click')
    expect(wrapper.get('[aria-label="Phân loại thu học phí lớp QA Toán 5A"]').isDisabled()).toBe(true)
    await wrapper.get('[aria-label="Giá học phí mỗi buổi của lớp QA Toán 5A"]').setValue('280000')
    const saveRate = wrapper.findAll('button').find((button) => button.text().trim() === 'Lưu giá lớp')
    await saveRate!.trigger('click')
    await flushPromises()
    expect(mocks.saveMonthlyClassTuitionRate).toHaveBeenCalledWith({ month_key: '2026-11', class_id: 'qa-class-1', session_fee: 280000 })

    await wrapper.get('[aria-label="Phần trăm giảm giá của QA An"]').setValue('35')
    const discountRow = wrapper.findAll('tbody tr').find((row) => row.text().includes('QA An'))
    const saveDiscount = discountRow?.findAll('button').find((button) => button.text().trim() === 'Lưu')
    await saveDiscount!.trigger('click')
    await flushPromises()
    expect(mocks.saveMonthlyStudentTuitionDiscount).toHaveBeenCalledWith({
      month_key: '2026-11', class_id: 'qa-class-1', student_id: 'qa-student-1', discount_percent: 35,
    })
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
    const tuitionRow = wrapper.findAll('tbody tr').find((row) => row.text().includes('QA An'))
    expect(tuitionRow?.findAll('button').find((button) => button.text().trim() === 'Thu')?.isDisabled()).toBe(true)
    expect(wrapper.text()).toContain('0 ₫')

    await wrapper.get('[aria-label="Phân loại thu học phí lớp QA Toán 5A"]').setValue('POSTPAID')
    const saveMode = wrapper.findAll('button').find((button) => button.text().trim() === 'Lưu loại thu')
    await saveMode!.trigger('click')
    await flushPromises()
    expect(mocks.saveMonthlyTuitionCollectionMode).toHaveBeenCalledWith({
      month_key: '2026-11', class_id: 'qa-class-1', collection_mode: 'POSTPAID',
    })

    const confirm = wrapper.findAll('button').find((button) => button.text().trim() === 'Chốt lịch tháng tới')
    await confirm!.trigger('click')
    await flushPromises()
    expect(mocks.confirmMonthlyPrepaidSchedule).toHaveBeenCalledWith({ month_key: '2026-11', class_id: 'qa-class-1' })
  })

  it('shows salary rates and supports recording a partial payment', async () => {
    setRoute(monthlySummaryPaths.staffPay)
    const wrapper = mountPage()
    await flushPromises()

    expect(mocks.getMonthlyFinanceSummary).toHaveBeenCalledWith('2026-11')
    expect(wrapper.text()).toContain('Lương phải trả')
    expect(wrapper.text()).toContain('QA Giáo viên')
    await wrapper.get('[aria-label="Lương mỗi buổi của QA Giáo viên lớp QA Toán 5A"]').setValue('320000')
    const saveRate = wrapper.findAll('button').find((button) => button.text().trim() === 'Lưu')
    await saveRate!.trigger('click')
    await flushPromises()
    expect(mocks.saveMonthlyStaffRate).toHaveBeenCalledWith({ month_key: '2026-11', class_id: 'qa-class-1', staff_id: 'qa-teacher-1', session_fee: 320000 })

    await wrapper.get('[aria-label="Số tiền trả cho QA Giáo viên"]').setValue('100000')
    const pay = wrapper.findAll('button').find((button) => button.text().trim() === 'Trả')
    await pay!.trigger('click')
    await flushPromises()
    expect(mocks.recordMonthlyFinancePayment).toHaveBeenCalledWith(expect.objectContaining({
      target_type: 'STAFF', target_id: 'qa-rate-staff', amount: 100000,
    }))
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
