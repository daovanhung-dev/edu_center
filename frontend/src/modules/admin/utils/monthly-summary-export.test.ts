import * as XLSX from 'xlsx'
import { describe, expect, it } from 'vitest'
import type { MonthlySummary } from '@/shared/utils/monthly-summary'
import { buildMonthlyClassTuitionWorkbook, buildMonthlySummaryWorkbook, monthlyClassTuitionExportBaseName, monthlySummaryExportFilename } from './monthly-summary-export'
import { buildMonthlyClassTuitionImageData } from './monthly-class-tuition-image'
import { buildMonthlyStaffPayWorkbook, monthlyStaffPayWorkbookFilename } from './monthly-staff-pay-export'

const summary: MonthlySummary = {
  monthKey: '2026-11',
  sessionCounts: { SCHEDULED: 1, IN_PROGRESS: 1, COMPLETED: 2, CANCELLED: 1 },
  plannedClassCount: 1,
  plannedStudentCount: 1,
  completedClassCount: 1,
  attendedStudentCount: 1,
  attendanceCounts: { PRESENT: 2, LATE: 1, ABSENT: 0, EXCUSED: 1 },
  attendanceRosterCount: 4,
  attendanceRecordedCount: 4,
  attendanceCoverageRate: 1,
  attendanceRate: 1,
  classes: [{
    id: 'qa-class-1', code: 'QA-MATH', name: 'QA Toán 5A', completedSessionCount: 2,
    attendanceCounts: { PRESENT: 2, LATE: 1, ABSENT: 0, EXCUSED: 1 }, attendanceRate: 1,
    homeworkScoreAverage: 8.5, homeworkScoreCount: 2,
  }],
  students: [{
    id: 'qa-student-1', code: 'QA-S-001', name: 'QA An', completedSessionCount: 2,
    attendanceCounts: { PRESENT: 2, LATE: 0, ABSENT: 0, EXCUSED: 0 }, attendanceRate: 1,
    attendanceRosterCount: 2, attendanceRecordedCount: 2, attendanceCoverageRate: 1,
    homeworkScoreAverage: 9, homeworkScoreCount: 2,
    classBreakdown: [{
      classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A', completedSessionCount: 2,
      attendanceCounts: { PRESENT: 2, LATE: 0, ABSENT: 0, EXCUSED: 0 }, attendanceRate: 1,
      attendanceRosterCount: 2, attendanceRecordedCount: 2, attendanceCoverageRate: 1,
      homeworkScoreAverage: 9, homeworkScoreCount: 2,
    }],
  }],
  classTuitionRates: [{ id: 'qa-rate-class', classId: 'qa-class-1', sessionFee: 250000 }],
  tuitionClasses: [{
    id: 'qa-class-1', code: 'QA-MATH', name: 'QA Toán 5A', collectionMode: 'PREPAID', serviceMonthKey: '2026-12',
    activeStudentCount: 1, sessionFee: 250000, sessionCount: 4, scheduleConfirmed: false,
    scheduleConfirmedAt: null, provisionalAmount: 750000, amountDue: 0, amountPaid: 0, balance: 0,
  }],
  studentFees: [{
    billingModel: 'CLASS_SESSION', collectionMode: 'PREPAID', serviceMonthKey: '2026-12', isProvisional: true,
    rateId: 'qa-rate-class', classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A',
    studentId: 'qa-student-1', studentCode: 'QA-S-001', studentName: 'QA An', monthlyFee: null,
    sessionFee: 250000, discountPercent: 10, adjustmentAmount: 0, adjustmentReason: null, eligibleSessionCount: 4, billableSessionCount: 3,
    makeupSessionCount: 1, totalSessionCount: 4, amountDue: 750000, amountPaid: 0, balance: null,
  }],
  tuitionEstimates: [{
    billingModel: 'CLASS_SESSION', collectionMode: 'PREPAID', serviceMonthKey: '2026-12', isProvisional: true, scheduleConfirmed: false,
    classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A', studentId: 'qa-student-1', studentCode: 'QA-S-001', studentName: 'QA An',
    monthlyFee: null, sessionFee: 250000, discountPercent: 10, adjustmentAmount: 0, adjustmentReason: null,
    eligibleSessionCount: 4, billableSessionCount: 3,
    makeupSessionCount: 1, totalSessionCount: 4, amount: 675000,
  }],
  staffPays: [{
    rateId: 'qa-rate-staff', classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A',
    staffId: 'qa-staff-1', staffCode: 'QA-T-001', staffName: 'QA Giáo viên', sessionCount: 2, forecastSessionCount: 3,
    sessionFee: 300000, amountDue: 600000, forecastAmount: 900000, amountPaid: 100000, balance: 500000,
  }],
  staffSessions: [
    { sessionId: 'qa-session-completed', classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A', status: 'COMPLETED', scheduledStartAt: '2026-11-15T10:00:00+07:00', scheduledEndAt: '2026-11-15T11:00:00+07:00', staffId: 'qa-staff-1', staffCode: 'QA-T-001', staffName: 'QA Giáo viên', assignmentRole: 'TEACHER', timesheetStatus: 'APPROVED' },
    { sessionId: 'qa-session-completed-2', classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A', status: 'COMPLETED', scheduledStartAt: '2026-11-17T10:00:00+07:00', scheduledEndAt: '2026-11-17T11:00:00+07:00', staffId: 'qa-staff-1', staffCode: 'QA-T-001', staffName: 'QA Giáo viên', assignmentRole: 'TEACHER', timesheetStatus: 'APPROVED' },
    { sessionId: 'qa-session-scheduled', classId: 'qa-class-1', classCode: 'QA-MATH', className: 'QA Toán 5A', status: 'SCHEDULED', scheduledStartAt: '2026-11-22T10:00:00+07:00', scheduledEndAt: '2026-11-22T11:00:00+07:00', staffId: 'qa-staff-1', staffCode: 'QA-T-001', staffName: 'QA Giáo viên', assignmentRole: 'TEACHER', timesheetStatus: null },
  ],
  financeEntries: [{
    id: 'qa-entry-1', direction: 'INCOME', entry_type: 'TUITION_PAYMENT', category: 'QA Học phí',
    amount: 250000, transaction_date: '2026-11-15', payment_method: 'CASH',
    description: '=HYPERLINK("https://qa.invalid")', class_id: 'qa-class-1', student_id: 'qa-student-1',
    staff_id: null, student_rate_id: null, class_tuition_rate_id: 'qa-rate-class', staff_rate_id: null,
    classes: { id: 'qa-class-1', code: 'QA-MATH', name: 'QA Toán 5A' },
    students: { id: 'qa-student-1', student_code: 'QA-S-001', full_name: 'QA An' },
  }, {
    id: 'qa-entry-2', direction: 'EXPENSE', entry_type: 'MANUAL', category: 'Chi phí vận hành',
    amount: 100000, transaction_date: '2026-11-20', payment_method: 'CASH', description: 'QA- Chi phí',
    class_id: null, student_id: null, staff_id: null, student_rate_id: null, class_tuition_rate_id: null, staff_rate_id: null,
  }],
  incomeTotal: 250000,
  expenseTotal: 100000,
  financeBalance: 150000,
  tuitionDueTotal: 0,
  tuitionPaidTotal: 0,
  staffDueTotal: 600000,
  staffPaidTotal: 100000,
}

function sheetRows(workbook: XLSX.WorkBook, sheetName: string): unknown[][] {
  return XLSX.utils.sheet_to_json(workbook.Sheets[sheetName]!, { header: 1, raw: true, defval: '' }) as unknown[][]
}

describe('monthly summary Excel export', () => {
  it('creates a workbook containing the overview, all report sections and the financial estimate', () => {
    const workbook = buildMonthlySummaryWorkbook(summary, XLSX)

    expect(workbook.SheetNames).toEqual(['Tổng quan', 'Theo lớp', 'Theo học sinh', 'Học phí', 'Lương', 'Thu chi khác', 'Tạm tính'])
    expect(sheetRows(workbook, 'Tổng quan').flat()).toContain('2026-11')
    expect(sheetRows(workbook, 'Theo lớp').flat()).toContain('QA-MATH')
    expect(sheetRows(workbook, 'Theo học sinh').flat()).toContain('QA An')
    expect(sheetRows(workbook, 'Theo học sinh').flat()).toContain('QA Toán 5A')
    expect(sheetRows(workbook, 'Học phí').flat()).toContain('2026-12')
    expect(sheetRows(workbook, 'Học phí').flat()).toContain('Tạm tính')
    expect(sheetRows(workbook, 'Lương').flat()).toContain('QA Giáo viên')
    expect(sheetRows(workbook, 'Thu chi khác').flat()).toContain('QA Học phí')
    const expenseRow = sheetRows(workbook, 'Tổng quan').find((row) => row[0] === 'Chi phí vận hành')
    expect(expenseRow).toEqual(['Chi phí vận hành', 100000, 1])
    const estimateRows = sheetRows(workbook, 'Tạm tính')
    expect(estimateRows.flat()).toContain('TẠM TÍNH CUỐI KỲ')
    expect(estimateRows.flat()).toContain('Chưa đủ dữ liệu')
    expect(estimateRows.flat()).toContain('Lịch thu trước chưa chốt')
    expect(estimateRows.flat()).toContain('QA Giáo viên')
    expect(workbook.Sheets['Tạm tính']?.B3).toMatchObject({ t: 'n', v: 0, z: '#,##0 "₫"' })
    const payrollRows = estimateRows.filter((row) => row[0] === 'Lương dự kiến')
    expect(payrollRows[0]?.slice(0, 2)).toEqual(['Lương dự kiến', 900000])
    expect(payrollRows[payrollRows.length - 1]?.slice(0, 3)).toEqual(['Lương dự kiến', 900000, 0.9])
  })

  it('keeps money, rates, dates, and user-provided text in safe workbook cells', () => {
    const workbook = buildMonthlySummaryWorkbook(summary, XLSX)
    const cashFlow = workbook.Sheets['Thu chi khác']!

    expect(cashFlow.E5).toMatchObject({ t: 's', v: '=HYPERLINK("https://qa.invalid")' })
    expect(cashFlow.A5).toMatchObject({ t: 's', v: '15/11/2026' })
    expect(cashFlow.I5).toMatchObject({ t: 'n', v: 250000, z: '#,##0 "₫"' })

    const classSheet = workbook.Sheets['Theo lớp']!
    expect(classSheet.H5).toMatchObject({ t: 'n', v: 1, z: '0.0%' })
  })

  it('uses a month-specific, filesystem-safe filename', () => {
    expect(monthlySummaryExportFilename('2026-11')).toBe('tong-ket-thang-2026-11.xlsx')
  })

  it('exports a class tuition workbook and PNG data with matching student fee details', () => {
    const adjustedSummary: MonthlySummary = {
      ...summary,
      studentFees: summary.studentFees.map((fee) => ({ ...fee, adjustmentAmount: -5000, adjustmentReason: 'QA điều chỉnh theo buổi nghỉ' })),
    }
    const workbook = buildMonthlyClassTuitionWorkbook(adjustedSummary, 'qa-class-1', XLSX)
    const workbookRows = sheetRows(workbook, 'Học phí')
    const image = buildMonthlyClassTuitionImageData(adjustedSummary, 'qa-class-1')

    expect(workbookRows[9]?.slice(0, 2)).toEqual(['Giá mỗi buổi', 250000])
    expect(workbookRows[18]).toContain(-5000)
    expect(workbookRows[18]).toContain('QA điều chỉnh theo buổi nghỉ')
    expect(monthlyClassTuitionExportBaseName('QA-MATH', '2026-11')).toBe('hoc-phi-lop-qa-math-2026-11')
    expect(image.filename).toBe('hoc-phi-lop-qa-math-2026-11.png')
    expect(image.totals.map((item) => item.label)).toEqual(['Phải thu', 'Đã thu', 'Còn lại'])
    expect(image.students[0]?.fields.find((item) => item.label === 'Phụ thu/giảm')?.value).toBe('−5.000 ₫')
    expect(image.students[0]?.adjustmentReason).toBe('QA điều chỉnh theo buổi nghỉ')
    expect(image.students[0]?.fields.map((item) => item.label)).toContain('Buổi được bù')
  })

  it('exports the staff calendar, per-person salary and per-class salary detail as dedicated sheets', () => {
    const workbook = buildMonthlyStaffPayWorkbook(summary, XLSX)

    expect(workbook.SheetNames).toEqual(['Lịch buổi', 'Lương theo nhân sự', 'Chi tiết theo lớp'])
    expect(sheetRows(workbook, 'Lịch buổi').flat()).toContain('Đã lên lịch')
    expect(sheetRows(workbook, 'Lịch buổi').flat()).toContain('22/11/2026')
    expect(sheetRows(workbook, 'Lương theo nhân sự')).toContainEqual([
      'QA-T-001', 'QA Giáo viên', 3, 2, 600000, 100000, 500000, 0, 'Đủ mức lương',
    ])
    expect(sheetRows(workbook, 'Chi tiết theo lớp').flat()).toContain('QA Toán 5A')
    expect(monthlyStaffPayWorkbookFilename('2026-11')).toBe('luong-nhan-su-thang-2026-11.xlsx')
  })
})
