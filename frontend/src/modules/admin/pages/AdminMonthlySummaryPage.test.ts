import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getBusinessDateKey, shiftCalendarMonth } from '@/shared/utils/session-calendar'
import type { MonthlySummary } from '@/shared/utils/monthly-summary'
import AdminMonthlySummaryPage from './AdminMonthlySummaryPage.vue'

const mocks = vi.hoisted(() => ({
  getMonthlySummary: vi.fn(),
  saveMonthlyClassTuitionRate: vi.fn(),
  saveMonthlyStudentTuitionDiscount: vi.fn(),
}))
vi.mock('@/services/data-queries', () => ({ getMonthlySummary: mocks.getMonthlySummary }))
vi.mock('@/services/commands', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/services/commands')>(),
  saveMonthlyClassTuitionRate: mocks.saveMonthlyClassTuitionRate,
  saveMonthlyStudentTuitionDiscount: mocks.saveMonthlyStudentTuitionDiscount,
}))

function summary(monthKey: string, overrides: Partial<MonthlySummary> = {}): MonthlySummary {
  return {
    monthKey,
    sessionCounts: { SCHEDULED: 2, IN_PROGRESS: 1, COMPLETED: 4, CANCELLED: 1 },
    plannedClassCount: 3,
    plannedStudentCount: 12,
    completedClassCount: 2,
    attendedStudentCount: 9,
    attendanceCounts: { PRESENT: 8, LATE: 2, ABSENT: 3, EXCUSED: 1 },
    attendanceRosterCount: 15,
    attendanceRecordedCount: 14,
    attendanceCoverageRate: 14 / 15,
    attendanceRate: 10 / 13,
    classes: [],
    classTuitionRates: [],
    studentFees: [],
    staffPays: [],
    financeEntries: [],
    incomeTotal: 0,
    expenseTotal: 0,
    financeBalance: 0,
    tuitionDueTotal: 0,
    tuitionPaidTotal: 0,
    staffDueTotal: 0,
    staffPaidTotal: 0,
    ...overrides,
  }
}

const mounted: Array<{ unmount: () => void }> = []

function mountPage() {
  const wrapper = mount(AdminMonthlySummaryPage)
  mounted.push(wrapper)
  return wrapper
}

describe('AdminMonthlySummaryPage', () => {
  beforeEach(() => {
    mocks.getMonthlySummary.mockReset().mockImplementation(async (monthKey: string) => summary(monthKey))
    mocks.saveMonthlyClassTuitionRate.mockReset().mockResolvedValue({ saved: true })
    mocks.saveMonthlyStudentTuitionDiscount.mockReset().mockResolvedValue({ saved: true })
  })

  afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  })

  it('loads the current month and shows session, planned, actual, and attendance totals', async () => {
    const currentMonth = getBusinessDateKey(new Date()).slice(0, 7)
    mocks.getMonthlySummary.mockImplementation(async (monthKey: string) => summary(monthKey, {
      classes: [{
        id: 'qa-class-1', code: 'QA-MATH', name: 'QA Toán 5A', completedSessionCount: 2,
        attendanceCounts: { PRESENT: 3, LATE: 1, ABSENT: 1, EXCUSED: 0 }, attendanceRate: 0.8,
        homeworkScoreAverage: 8.5, homeworkScoreCount: 4,
      }],
      studentFees: [{
        billingModel: 'CLASS_SESSION', rateId: 'qa-rate-tuition', classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A',
        studentId: 'qa-student-1', studentCode: 'QA-S-001', studentName: 'QA An', monthlyFee: null, sessionFee: 250000, discountPercent: 0,
        eligibleSessionCount: 4, totalSessionCount: 4, amountDue: 1000000, amountPaid: 250000, balance: 750000,
      }],
      classTuitionRates: [{ id: 'qa-rate-tuition', classId: 'qa-class-1', sessionFee: 250000 }],
      staffPays: [{
        rateId: 'qa-rate-staff', classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A',
        staffId: 'qa-teacher-1', staffCode: 'QA-T-001', staffName: 'QA Giáo viên', sessionCount: 2,
        sessionFee: 300000, amountDue: 600000, amountPaid: 0, balance: 600000,
      }],
      financeEntries: [{
        id: 'qa-entry-1', direction: 'INCOME', entry_type: 'TUITION_PAYMENT', category: 'Học phí',
        amount: 250000, transaction_date: `${monthKey}-15`, payment_method: 'CASH', description: 'QA- Đợt 1',
        class_id: 'qa-class-1', student_id: 'qa-student-1', staff_id: null, student_rate_id: null, class_tuition_rate_id: 'qa-rate-tuition',
        staff_rate_id: null, classes: { id: 'qa-class-1', code: 'QA-MATH', name: 'QA Toán 5A' },
      }],
      incomeTotal: 250000,
      expenseTotal: 0,
      financeBalance: 250000,
      tuitionDueTotal: 1000000,
      tuitionPaidTotal: 250000,
      staffDueTotal: 600000,
      staffPaidTotal: 0,
    }))
    const wrapper = mountPage()
    await flushPromises()

    expect(mocks.getMonthlySummary).toHaveBeenCalledWith(currentMonth)
    expect(wrapper.get('.monthly-summary-total strong').text()).toBe('8')
    expect(wrapper.text()).toContain('Học sinh trong lịch')
    expect(wrapper.text()).toContain('12')
    expect(wrapper.text()).toContain('Học sinh có mặt/đi muộn')
    expect(wrapper.text()).toContain('9')
    expect(wrapper.text()).toContain('76,9%')
    expect(wrapper.text()).toContain('14/15 bản ghi')
    expect(wrapper.text()).toContain('Có phép')
    expect(wrapper.text()).toContain('QA Toán 5A')
    expect(wrapper.text()).toContain('Điểm BTVN')
    expect(wrapper.text()).toContain('QA Giáo viên')
    expect(wrapper.text()).toContain('Phải thu theo lớp')
    expect(wrapper.get('[aria-label="Giá học phí mỗi buổi của lớp QA Toán 5A"]').exists()).toBe(true)
    expect(wrapper.get('#discount-student-qa-class-1').exists()).toBe(true)
    expect(wrapper.text()).toContain('0%')
    expect(wrapper.text()).toContain('Các khoản thu chi')
  })

  it('reloads the selected month and shows a clear empty-month message', async () => {
    const currentMonth = getBusinessDateKey(new Date()).slice(0, 7)
    const previousMonth = shiftCalendarMonth(`${currentMonth}-01`, -1).slice(0, 7)
    mocks.getMonthlySummary.mockImplementation(async (monthKey: string) => summary(monthKey, {
      sessionCounts: { SCHEDULED: 0, IN_PROGRESS: 0, COMPLETED: 0, CANCELLED: 0 },
      plannedClassCount: 0,
      plannedStudentCount: 0,
      completedClassCount: 0,
      attendedStudentCount: 0,
      attendanceCounts: { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 },
      attendanceRosterCount: 0,
      attendanceRecordedCount: 0,
      attendanceCoverageRate: null,
      attendanceRate: null,
    }))
    const wrapper = mountPage()
    await flushPromises()

    await wrapper.get('#monthly-summary-month').setValue(previousMonth)
    await flushPromises()

    expect(mocks.getMonthlySummary).toHaveBeenLastCalledWith(previousMonth)
    expect(wrapper.text()).toContain('Chưa có buổi học trong')
    expect(wrapper.text()).toContain('Tỷ lệ chuyên cần')
    expect(wrapper.text()).toContain('Độ phủ điểm danh')
    expect(wrapper.text()).toContain('—')
  })

  it('shows a recoverable error state and retries the selected month', async () => {
    const currentMonth = getBusinessDateKey(new Date()).slice(0, 7)
    mocks.getMonthlySummary.mockRejectedValueOnce(new Error('QA summary load failure'))
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.text()).toContain('Chưa tải được tổng kết')

    const retryButton = wrapper.findAll('button').find((button) => button.text().trim() === 'Thử lại')
    expect(retryButton).toBeDefined()
    await retryButton!.trigger('click')
    await flushPromises()

    expect(mocks.getMonthlySummary).toHaveBeenLastCalledWith(currentMonth)
    expect(wrapper.text()).toContain('Buổi học')
    expect(wrapper.text()).toContain('Các khoản thu chi')
    expect(wrapper.text()).not.toContain('Chưa tải được tổng kết')
  })

  it('saves the class session rate and a selected student discount', async () => {
    const currentMonth = getBusinessDateKey(new Date()).slice(0, 7)
    mocks.getMonthlySummary.mockImplementation(async (monthKey: string) => summary(monthKey, {
      classes: [{
        id: 'qa-class-1', code: 'QA-MATH', name: 'QA Toán 5A', completedSessionCount: 1,
        attendanceCounts: { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 }, attendanceRate: null,
        homeworkScoreAverage: null, homeworkScoreCount: 0,
      }],
      studentFees: [{
        billingModel: 'CLASS_SESSION', rateId: 'qa-rate-tuition', classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A',
        studentId: 'qa-student-1', studentCode: 'QA-S-001', studentName: 'QA An', monthlyFee: null, sessionFee: 150000, discountPercent: 10,
        eligibleSessionCount: 2, totalSessionCount: 2, amountDue: 270000, amountPaid: 0, balance: 270000,
      }],
      classTuitionRates: [{ id: 'qa-rate-tuition', classId: 'qa-class-1', sessionFee: 150000 }],
    }))
    const wrapper = mountPage()
    await flushPromises()

    await wrapper.get('[aria-label="Giá học phí mỗi buổi của lớp QA Toán 5A"]').setValue('180000')
    const saveClassRateButton = wrapper.findAll('button').find((button) => button.text().trim() === 'Lưu giá lớp')
    await saveClassRateButton!.trigger('click')
    await flushPromises()

    expect(mocks.saveMonthlyClassTuitionRate).toHaveBeenCalledWith({ month_key: currentMonth, class_id: 'qa-class-1', session_fee: 180000 })

    await wrapper.get('#discount-student-qa-class-1').setValue('qa-student-1')
    await wrapper.get('[aria-label="Phần trăm giảm giá lớp QA Toán 5A"]').setValue('35')
    const saveDiscountButton = wrapper.findAll('button').find((button) => button.text().trim() === 'Lưu giảm giá')
    await saveDiscountButton!.trigger('click')
    await flushPromises()

    expect(mocks.saveMonthlyStudentTuitionDiscount).toHaveBeenCalledWith({
      month_key: currentMonth, class_id: 'qa-class-1', student_id: 'qa-student-1', discount_percent: 35,
    })
  })
})
