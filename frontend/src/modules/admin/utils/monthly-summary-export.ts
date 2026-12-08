import { getBusinessDateKey } from '@/shared/utils/session-calendar'
import {
  summarizeMonthlyExpenses,
  summarizeMonthlyFinancialEstimate,
  type MonthlyFinanceEntry,
  type MonthlySummary,
  type MonthlySummaryStudentFee,
  type MonthlySummaryTuitionClass,
} from '@/shared/utils/monthly-summary'

const CURRENCY_FORMAT = '#,##0 "₫"'
const PERCENT_FORMAT = '0.0%'
const SCORE_FORMAT = '0.0'

type ExportCell = string | number | null | undefined
type CellFormat = { row: number; column: number; numberFormat: string }

export interface MonthlyClassTuitionReport {
  monthKey: string
  classRow: MonthlySummaryTuitionClass
  billingModel: 'MONTHLY' | 'CLASS_SESSION'
  scheduleIsProvisional: boolean
  students: MonthlySummaryStudentFee[]
}

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null
}

function exportDate(value: string | null | undefined): string {
  if (!value) return ''
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/u)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value
}

function exportBusinessDate(value: string | null | undefined): string {
  if (!value) return ''
  try {
    return exportDate(getBusinessDateKey(value))
  } catch {
    return ''
  }
}

function paymentMethodLabel(value: MonthlyFinanceEntry['payment_method']): string {
  if (value === 'CASH') return 'Tiền mặt'
  if (value === 'BANK_TRANSFER') return 'Chuyển khoản'
  if (value === 'OTHER') return 'Khác'
  return ''
}

function entryTypeLabel(value: MonthlyFinanceEntry['entry_type']): string {
  if (value === 'TUITION_PAYMENT') return 'Thu học phí'
  if (value === 'STAFF_PAYMENT') return 'Trả lương'
  return 'Thu chi thủ công'
}

function collectionModeLabel(value: 'POSTPAID' | 'PREPAID'): string {
  return value === 'PREPAID' ? 'Thu trước' : 'Thu sau'
}

function createOverview(summary: MonthlySummary): { rows: ExportCell[][]; formats: CellFormat[] } {
  const rows: ExportCell[][] = [
    ['BÁO CÁO TỔNG KẾT THÁNG'],
    ['Tháng', summary.monthKey],
    [],
    ['HOẠT ĐỘNG VÀ HỌC TẬP', 'Giá trị', 'Đơn vị'],
  ]
  const formats: CellFormat[] = []
  const addMetric = (label: string, value: ExportCell, unit: string, numberFormat?: string) => {
    const row = rows.length
    rows.push([label, value, unit])
    if (numberFormat) formats.push({ row, column: 1, numberFormat })
  }

  addMetric('Tổng số buổi', Object.values(summary.sessionCounts).reduce((total, count) => total + count, 0), 'buổi')
  addMetric('Buổi hoàn tất', summary.sessionCounts.COMPLETED, 'buổi')
  addMetric('Buổi đang diễn ra', summary.sessionCounts.IN_PROGRESS, 'buổi')
  addMetric('Buổi đã lên lịch', summary.sessionCounts.SCHEDULED, 'buổi')
  addMetric('Buổi đã hủy', summary.sessionCounts.CANCELLED, 'buổi')
  addMetric('Lớp có hoạt động', summary.plannedClassCount, 'lớp')
  addMetric('Lớp có buổi hoàn tất', summary.completedClassCount, 'lớp')
  addMetric('Học sinh trong kế hoạch', summary.plannedStudentCount, 'học sinh')
  addMetric('Học sinh có mặt hoặc đi muộn', summary.attendedStudentCount, 'học sinh')
  addMetric('Có mặt', summary.attendanceCounts.PRESENT, 'lượt')
  addMetric('Đi muộn', summary.attendanceCounts.LATE, 'lượt')
  addMetric('Vắng', summary.attendanceCounts.ABSENT, 'lượt')
  addMetric('Có phép', summary.attendanceCounts.EXCUSED, 'lượt')
  addMetric('Tỷ lệ chuyên cần', summary.attendanceRate, 'tỷ lệ', PERCENT_FORMAT)
  addMetric('Độ phủ điểm danh', summary.attendanceCoverageRate, 'tỷ lệ', PERCENT_FORMAT)

  const homeworkScoreCount = summary.classes.reduce((total, row) => total + row.homeworkScoreCount, 0)
  const homeworkScoreTotal = summary.classes.reduce(
    (total, row) => total + (row.homeworkScoreAverage ?? 0) * row.homeworkScoreCount,
    0,
  )
  addMetric('Điểm BTVN trung bình', homeworkScoreCount ? homeworkScoreTotal / homeworkScoreCount : null, 'điểm', SCORE_FORMAT)
  addMetric('Lượt có điểm BTVN', homeworkScoreCount, 'lượt')

  rows.push([], ['DÒNG TIỀN THEO NGÀY GIAO DỊCH', 'Giá trị', 'Đơn vị'])
  const addCurrency = (label: string, value: ExportCell) => addMetric(label, value, 'VND', CURRENCY_FORMAT)
  addCurrency('Học phí phải thu', summary.tuitionDueTotal)
  addCurrency('Học phí đã thu lũy kế cho kỳ dịch vụ', summary.tuitionPaidTotal)
  addCurrency('Thu học phí trong tháng giao dịch', summary.financeEntries
    .filter((entry) => entry.direction === 'INCOME' && entry.entry_type === 'TUITION_PAYMENT')
    .reduce((total, entry) => total + Number(entry.amount), 0))
  addCurrency('Học phí tạm tính', summary.tuitionClasses.reduce((total, row) => total + row.provisionalAmount, 0))
  addCurrency('Lương phải trả (các dòng đủ mức)', summary.staffDueTotal)
  addCurrency('Lương đã trả lũy kế cho kỳ lương', summary.staffPaidTotal)
  addCurrency('Trả lương trong tháng giao dịch', summary.financeEntries
    .filter((entry) => entry.direction === 'EXPENSE' && entry.entry_type === 'STAFF_PAYMENT')
    .reduce((total, entry) => total + Number(entry.amount), 0))
  addCurrency('Lương còn lại theo kỳ (các dòng đủ mức)', summary.staffPays.reduce((total, row) => total + (row.balance ?? 0), 0))
  addMetric('Dòng lương thiếu mức lương/buổi', summary.staffPays.filter((row) => row.sessionFee === null).length, 'dòng')
  addCurrency('Tổng thu thực tế', summary.incomeTotal)
  addCurrency('Tổng chi thực tế', summary.expenseTotal)
  addCurrency('Chênh lệch thu chi', summary.financeBalance)
  rows.push([], ['TỶ TRỌNG CHI PHÍ THỰC TẾ', 'Số tiền', 'Tỷ trọng trên tổng chi'])
  const expenses = summarizeMonthlyExpenses(summary.financeEntries)
  for (const expense of expenses) {
    const row = rows.length
    rows.push([expense.category, expense.amount, expense.share])
    formats.push({ row, column: 1, numberFormat: CURRENCY_FORMAT }, { row, column: 2, numberFormat: PERCENT_FORMAT })
  }
  if (!expenses.length) rows.push(['Chưa ghi nhận khoản chi trong tháng', 0, 0])
  rows.push(['Ghi chú', 'Các khoản thu học phí và trả lương trong tháng đã nằm trong tổng thu/chi thực tế; các số lũy kế học phí/lương gắn với kỳ dịch vụ. Tổng lương chỉ tính dòng đã có mức lương/buổi; xem trạng thái từng dòng ở sheet Lương.'])

  return { rows, formats }
}

function createClassRows(summary: MonthlySummary): { rows: ExportCell[][]; formats: CellFormat[] } {
  const rows: ExportCell[][] = [
    ['TỔNG KẾT HỌC TẬP THEO LỚP'],
    ['Tháng', summary.monthKey],
    [],
    ['Mã lớp', 'Lớp', 'Buổi hoàn tất', 'Có mặt', 'Đi muộn', 'Vắng', 'Có phép', 'Tỷ lệ chuyên cần', 'Điểm BTVN trung bình', 'Số điểm BTVN'],
    ...summary.classes.map((row) => [
      row.code || '', row.name, row.completedSessionCount,
      row.attendanceCounts.PRESENT, row.attendanceCounts.LATE, row.attendanceCounts.ABSENT,
      row.attendanceCounts.EXCUSED, row.attendanceRate, row.homeworkScoreAverage, row.homeworkScoreCount,
    ]),
  ]
  const formats = summary.classes.flatMap((_, index) => [
    { row: index + 4, column: 7, numberFormat: PERCENT_FORMAT },
    { row: index + 4, column: 8, numberFormat: SCORE_FORMAT },
  ])
  return { rows, formats }
}

function createStudentRows(summary: MonthlySummary): { rows: ExportCell[][]; formats: CellFormat[] } {
  const rows: ExportCell[][] = [
    ['TỔNG KẾT HỌC TẬP THEO HỌC SINH'],
    ['Tháng', summary.monthKey],
    [],
    ['TỔNG HỢP THEO HỌC SINH'],
    ['Mã học sinh', 'Học sinh', 'Các lớp', 'Buổi hoàn tất', 'Có mặt', 'Đi muộn', 'Vắng', 'Có phép', 'Tỷ lệ chuyên cần', 'Sĩ số roster', 'Đã điểm danh', 'Độ phủ điểm danh', 'Điểm BTVN trung bình', 'Số điểm BTVN'],
  ]
  const formats: CellFormat[] = []
  for (const student of summary.students) {
    const row = rows.length
    rows.push([
      student.code || '', student.name,
      student.classBreakdown.map((item) => item.classCode || item.className).join(', '),
      student.completedSessionCount,
      student.attendanceCounts.PRESENT, student.attendanceCounts.LATE,
      student.attendanceCounts.ABSENT, student.attendanceCounts.EXCUSED,
      student.attendanceRate, student.attendanceRosterCount, student.attendanceRecordedCount,
      student.attendanceCoverageRate, student.homeworkScoreAverage, student.homeworkScoreCount,
    ])
    formats.push(
      { row, column: 8, numberFormat: PERCENT_FORMAT },
      { row, column: 11, numberFormat: PERCENT_FORMAT },
      { row, column: 12, numberFormat: SCORE_FORMAT },
    )
  }

  rows.push([], ['CHI TIẾT THEO HỌC SINH VÀ LỚP'])
  rows.push(['Mã học sinh', 'Học sinh', 'Mã lớp', 'Lớp', 'Buổi hoàn tất', 'Có mặt', 'Đi muộn', 'Vắng', 'Có phép', 'Tỷ lệ chuyên cần', 'Sĩ số roster', 'Đã điểm danh', 'Độ phủ điểm danh', 'Điểm BTVN trung bình', 'Số điểm BTVN'])
  for (const student of summary.students) {
    for (const classRow of student.classBreakdown) {
      const row = rows.length
      rows.push([
        student.code || '', student.name, classRow.classCode || '', classRow.className,
        classRow.completedSessionCount, classRow.attendanceCounts.PRESENT, classRow.attendanceCounts.LATE,
        classRow.attendanceCounts.ABSENT, classRow.attendanceCounts.EXCUSED, classRow.attendanceRate,
        classRow.attendanceRosterCount, classRow.attendanceRecordedCount, classRow.attendanceCoverageRate,
        classRow.homeworkScoreAverage, classRow.homeworkScoreCount,
      ])
      formats.push(
        { row, column: 9, numberFormat: PERCENT_FORMAT },
        { row, column: 12, numberFormat: PERCENT_FORMAT },
        { row, column: 13, numberFormat: SCORE_FORMAT },
      )
    }
  }
  return { rows, formats }
}

function createTuitionRows(summary: MonthlySummary): { rows: ExportCell[][]; formats: CellFormat[] } {
  const rows: ExportCell[][] = [
    ['TỔNG KẾT HỌC PHÍ'],
    ['Tháng báo cáo', summary.monthKey],
    [],
    ['TỔNG HỢP THEO LỚP'],
    ['Mã lớp', 'Lớp', 'Phương thức thu', 'Kỳ dịch vụ', 'Học sinh hoạt động', 'Số buổi', 'Giá/buổi', 'Lịch đã chốt', 'Ngày chốt lịch', 'Tạm tính', 'Phải thu', 'Đã thu', 'Còn lại'],
  ]
  const formats: CellFormat[] = []
  for (const rowData of summary.tuitionClasses) {
    const row = rows.length
    rows.push([
      rowData.code || '', rowData.name, collectionModeLabel(rowData.collectionMode), rowData.serviceMonthKey,
      rowData.activeStudentCount, rowData.sessionCount, rowData.sessionFee,
      rowData.scheduleConfirmed ? 'Đã chốt' : 'Chưa chốt', exportBusinessDate(rowData.scheduleConfirmedAt),
      rowData.provisionalAmount, rowData.amountDue, rowData.amountPaid, rowData.balance,
    ])
    for (const column of [6, 9, 10, 11, 12]) formats.push({ row, column, numberFormat: CURRENCY_FORMAT })
  }

  rows.push([], ['CHI TIẾT THEO HỌC SINH'])
  rows.push([
    'Mã lớp', 'Lớp', 'Mã học sinh', 'Học sinh', 'Mô hình tính', 'Phương thức thu', 'Kỳ dịch vụ', 'Trạng thái',
    'Học phí/tháng', 'Giá/buổi', 'Giảm giá', 'Phụ thu/giảm (VND)', 'Lý do', 'Buổi đủ điều kiện', 'Buổi tính phí',
    'Buổi được bù', 'Tổng buổi', 'Phải thu', 'Đã thu', 'Còn lại',
  ])
  for (const fee of summary.studentFees) {
    const row = rows.length
    rows.push([
      fee.classCode || '', fee.className, fee.studentCode || '', fee.studentName,
      fee.billingModel === 'CLASS_SESSION' ? 'Theo buổi' : 'Theo tháng', collectionModeLabel(fee.collectionMode),
      fee.serviceMonthKey, fee.isProvisional ? 'Tạm tính' : 'Đã chốt', fee.monthlyFee, fee.sessionFee,
      fee.discountPercent / 100, fee.adjustmentAmount, fee.adjustmentReason || '', fee.eligibleSessionCount,
      fee.billableSessionCount, fee.makeupSessionCount, fee.totalSessionCount, fee.amountDue, fee.amountPaid, fee.balance,
    ])
    formats.push({ row, column: 10, numberFormat: PERCENT_FORMAT })
    for (const column of [8, 9, 11, 17, 18, 19]) formats.push({ row, column, numberFormat: CURRENCY_FORMAT })
  }
  return { rows, formats }
}

function createStaffRows(summary: MonthlySummary): { rows: ExportCell[][]; formats: CellFormat[] } {
  const rows: ExportCell[][] = [
    ['TỔNG KẾT LƯƠNG'],
    ['Tháng', summary.monthKey],
    [],
    ['Mã lớp', 'Lớp', 'Mã nhân sự', 'Nhân sự', 'Buổi hoàn tất', 'Lương/buổi', 'Phải trả', 'Đã trả', 'Còn lại', 'Trạng thái'],
  ]
  const formats: CellFormat[] = []
  for (const pay of summary.staffPays) {
    const row = rows.length
    rows.push([
      pay.classCode || '', pay.className, pay.staffCode || '', pay.staffName,
      pay.sessionCount, pay.sessionFee, pay.amountDue, pay.amountPaid, pay.balance,
      pay.sessionFee === null ? 'Thiếu mức lương/buổi' : 'Đủ mức lương',
    ])
    for (const column of [5, 6, 7, 8]) formats.push({ row, column, numberFormat: CURRENCY_FORMAT })
  }
  return { rows, formats }
}

function createCashFlowRows(summary: MonthlySummary): { rows: ExportCell[][]; formats: CellFormat[] } {
  const rows: ExportCell[][] = [
    ['CÁC KHOẢN THU CHI THỰC TẾ'],
    ['Tháng giao dịch', summary.monthKey],
    [],
    ['Ngày', 'Loại', 'Nguồn', 'Danh mục', 'Nội dung', 'Lớp', 'Học sinh', 'Nhân sự', 'Số tiền', 'Hình thức'],
  ]
  const formats: CellFormat[] = []
  for (const entry of summary.financeEntries) {
    const row = rows.length
    const classRow = one(entry.classes)
    const studentRow = one(entry.students)
    const staffRow = one(entry.staff)
    rows.push([
      exportDate(entry.transaction_date), entry.direction === 'INCOME' ? 'Thu' : 'Chi', entryTypeLabel(entry.entry_type),
      entry.category, entry.description || '', classRow ? `${classRow.code || ''} ${classRow.name}`.trim() : '',
      studentRow?.full_name || studentRow?.student_code || '', staffRow?.full_name || '',
      typeof entry.amount === 'string' ? Number(entry.amount) : entry.amount, paymentMethodLabel(entry.payment_method),
    ])
    formats.push({ row, column: 8, numberFormat: CURRENCY_FORMAT })
  }
  return { rows, formats }
}

function createEstimateRows(summary: MonthlySummary): { rows: ExportCell[][]; formats: CellFormat[] } {
  const estimate = summarizeMonthlyFinancialEstimate(summary)
  const rows: ExportCell[][] = [
    ['TẠM TÍNH CUỐI KỲ'],
    ['Tháng chọn', summary.monthKey],
    ['Thu dự kiến', estimate.incomeTotal],
    ['Chi dự kiến', estimate.expenseTotal],
    ['Còn lại dự kiến', estimate.netTotal ?? 'Chưa đủ dữ liệu'],
    ['Học phí dự kiến', estimate.tuitionTotal],
    ['Học phí thu trước chưa chốt', estimate.provisionalTuitionTotal],
    ['Lương dự kiến', estimate.staffTotal],
    ['Thu thủ công đã ghi', estimate.otherIncomeTotal],
    ['Chi thủ công đã ghi', estimate.otherExpenseTotal],
    ['Tình trạng', estimate.isComplete ? 'Đủ dữ liệu' : 'Chưa đầy đủ'],
    ['Ghi chú', 'Dự báo học phí và lương dùng lịch buổi cùng mức giá hiện có. Thu/chi thủ công lấy theo tháng giao dịch. Không cộng lại giao dịch thu học phí hoặc trả lương.'],
    [],
    ['CHI TIẾT HỌC PHÍ DỰ KIẾN'],
    ['Kỳ dịch vụ', 'Mã lớp', 'Lớp', 'Mã học sinh', 'Học sinh', 'Phương thức thu', 'Buổi đủ điều kiện', 'Buổi tính phí', 'Buổi được bù', 'Học phí/tháng', 'Giá/buổi', 'Giảm giá', 'Phụ thu/giảm (VND)', 'Lý do', 'Tạm tính', 'Trạng thái'],
  ]
  const formats: CellFormat[] = []
  rows.forEach((row, rowIndex) => {
    if (rowIndex >= 2 && rowIndex <= 9 && typeof row[1] === 'number') {
      formats.push({ row: rowIndex, column: 1, numberFormat: CURRENCY_FORMAT })
    }
  })
  for (const fee of estimate.tuitionRows) {
    const row = rows.length
    rows.push([
      fee.serviceMonthKey, fee.classCode || '', fee.className, fee.studentCode || '', fee.studentName,
      collectionModeLabel(fee.collectionMode), fee.eligibleSessionCount, fee.billableSessionCount, fee.makeupSessionCount,
      fee.monthlyFee, fee.sessionFee, fee.discountPercent / 100, fee.adjustmentAmount, fee.adjustmentReason || '', fee.amount,
      fee.amount === null ? 'Thiếu mức học phí' : fee.isProvisional ? 'Lịch thu trước chưa chốt' : 'Dự kiến',
    ])
    formats.push({ row, column: 11, numberFormat: PERCENT_FORMAT })
    for (const column of [9, 10, 12, 14]) formats.push({ row, column, numberFormat: CURRENCY_FORMAT })
  }

  rows.push([], ['CHI TIẾT LƯƠNG DỰ KIẾN'])
  rows.push(['Mã lớp', 'Lớp', 'Mã nhân sự', 'Nhân sự', 'Buổi hoàn tất', 'Buổi dự kiến', 'Lương/buổi', 'Lương dự kiến', 'Trạng thái'])
  for (const pay of estimate.staffRows) {
    const row = rows.length
    rows.push([
      pay.classCode || '', pay.className, pay.staffCode || '', pay.staffName, pay.sessionCount,
      pay.forecastSessionCount, pay.sessionFee, pay.forecastAmount,
      pay.forecastAmount === null ? 'Thiếu mức lương/buổi' : 'Dự kiến',
    ])
    for (const column of [6, 7]) formats.push({ row, column, numberFormat: CURRENCY_FORMAT })
  }

  rows.push([], ['THU CHI THỦ CÔNG ĐÃ GHI'])
  rows.push(['Ngày giao dịch', 'Loại', 'Danh mục', 'Nội dung', 'Số tiền', 'Hình thức'])
  for (const entry of [...estimate.otherIncomeEntries, ...estimate.otherExpenseEntries]) {
    const row = rows.length
    rows.push([
      exportDate(entry.transaction_date), entry.direction === 'INCOME' ? 'Thu' : 'Chi', entry.category,
      entry.description || '', Number(entry.amount), paymentMethodLabel(entry.payment_method),
    ])
    formats.push({ row, column: 4, numberFormat: CURRENCY_FORMAT })
  }

  rows.push([], ['TỶ TRỌNG CHI PHÍ DỰ KIẾN', 'Số tiền', 'Tỷ trọng'])
  for (const expense of estimate.expenseBreakdown) {
    const row = rows.length
    rows.push([expense.category, expense.amount, expense.share])
    formats.push({ row, column: 1, numberFormat: CURRENCY_FORMAT }, { row, column: 2, numberFormat: PERCENT_FORMAT })
  }
  return { rows, formats }
}

function addWorksheet(
  xlsx: typeof import('xlsx'),
  workbook: import('xlsx').WorkBook,
  name: string,
  rows: ExportCell[][],
  widths: number[],
  formats: CellFormat[] = [],
) {
  const worksheet = xlsx.utils.aoa_to_sheet(rows)
  rows.forEach((row, rowIndex) => row.forEach((value, columnIndex) => {
    const address = xlsx.utils.encode_cell({ r: rowIndex, c: columnIndex })
    if (typeof value === 'string') worksheet[address] = { t: 's', v: value }
    else if (typeof value === 'number' && Number.isFinite(value)) worksheet[address] = { t: 'n', v: value }
  }))
  for (const format of formats) {
    const address = xlsx.utils.encode_cell({ r: format.row, c: format.column })
    if (worksheet[address]) worksheet[address].z = format.numberFormat
  }
  worksheet['!cols'] = widths.map((wch) => ({ wch }))
  xlsx.utils.book_append_sheet(workbook, worksheet, name)
}

export function monthlySummaryExportFilename(monthKey: string): string {
  return `tong-ket-thang-${monthKey}.xlsx`
}

export function getMonthlyClassTuitionReport(summary: MonthlySummary, classId: string): MonthlyClassTuitionReport {
  const classRow = summary.tuitionClasses.find((row) => row.id === classId)
  if (!classRow) throw new Error('Không tìm thấy lớp trong báo cáo học phí đã tải.')
  return {
    monthKey: summary.monthKey,
    classRow,
    billingModel: summary.monthKey >= '2026-11' ? 'CLASS_SESSION' : 'MONTHLY',
    scheduleIsProvisional: classRow.collectionMode === 'PREPAID' && !classRow.scheduleConfirmed,
    students: summary.studentFees.filter((row) => row.classId === classId),
  }
}

function createClassTuitionRows(summary: MonthlySummary, classId: string): { rows: ExportCell[][]; formats: CellFormat[]; classCode: string } {
  const report = getMonthlyClassTuitionReport(summary, classId)
  const { classRow, students: studentRows, billingModel, scheduleIsProvisional } = report
  const billingModelLabel = billingModel === 'CLASS_SESSION' ? 'Theo buổi' : 'Theo tháng'
  const rows: ExportCell[][] = [
    ['BÁO CÁO HỌC PHÍ THEO LỚP'],
    ['Mã lớp', classRow.code || ''],
    ['Lớp', classRow.name],
    ['Tháng tính học phí', summary.monthKey],
    ['Mô hình tính', billingModelLabel],
    ['Phương thức thu', collectionModeLabel(classRow.collectionMode)],
    ['Kỳ dịch vụ', classRow.serviceMonthKey],
    ['Số học sinh hoạt động', classRow.activeStudentCount],
    ['Số buổi dịch vụ', classRow.sessionCount],
    ['Giá mỗi buổi', billingModel === 'CLASS_SESSION' ? classRow.sessionFee : null],
    ['Lịch thu trước', scheduleIsProvisional ? 'Chưa chốt' : classRow.collectionMode === 'PREPAID' ? 'Đã chốt' : 'Không áp dụng'],
    ['Tạm tính thu trước', scheduleIsProvisional ? classRow.provisionalAmount : null],
    ['Phải thu', classRow.amountDue],
    ['Đã thu', classRow.amountPaid],
    ['Còn lại', classRow.balance],
    [],
    ['CHI TIẾT THEO HỌC SINH'],
    [
      'Mã học sinh', 'Học sinh', 'Mô hình tính', 'Phương thức thu', 'Kỳ dịch vụ', 'Học phí/tháng',
      'Giá/buổi', 'Giảm giá', 'Phụ thu/giảm (VND)', 'Lý do', 'Buổi đủ điều kiện', 'Buổi tính phí',
      'Buổi được bù', 'Tổng buổi', 'Phải thu', 'Đã thu', 'Còn lại', 'Trạng thái',
    ],
  ]
  const formats: CellFormat[] = []
  for (const row of [9, 11, 12, 13, 14]) formats.push({ row, column: 1, numberFormat: CURRENCY_FORMAT })
  for (const fee of studentRows) {
    const row = rows.length
    rows.push([
      fee.studentCode || '', fee.studentName, fee.billingModel === 'CLASS_SESSION' ? 'Theo buổi' : 'Theo tháng',
      collectionModeLabel(fee.collectionMode), fee.serviceMonthKey, fee.monthlyFee, fee.sessionFee,
      fee.discountPercent / 100, fee.adjustmentAmount, fee.adjustmentReason || '', fee.eligibleSessionCount,
      fee.billableSessionCount, fee.makeupSessionCount, fee.totalSessionCount, fee.amountDue, fee.amountPaid,
      fee.balance, fee.isProvisional ? 'Tạm tính, lịch chưa chốt' : 'Đã chốt',
    ])
    formats.push({ row, column: 7, numberFormat: PERCENT_FORMAT })
    for (const column of [5, 6, 8, 14, 15, 16]) formats.push({ row, column, numberFormat: CURRENCY_FORMAT })
  }
  return { rows, formats, classCode: classRow.code || classRow.name }
}

export function monthlyClassTuitionExportBaseName(classCode: string, monthKey: string): string {
  const safeClassCode = classCode.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/giu, 'd')
    .toLocaleLowerCase('vi').replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '') || 'lop'
  return `hoc-phi-lop-${safeClassCode}-${monthKey}`
}

export function monthlyClassTuitionExportFilename(classCode: string, monthKey: string): string {
  return `${monthlyClassTuitionExportBaseName(classCode, monthKey)}.xlsx`
}

export function buildMonthlyClassTuitionWorkbook(summary: MonthlySummary, classId: string, xlsx: typeof import('xlsx')): import('xlsx').WorkBook {
  const detail = createClassTuitionRows(summary, classId)
  const workbook = xlsx.utils.book_new()
  addWorksheet(xlsx, workbook, 'Học phí', detail.rows, [18, 30, 18, 18, 16, 18, 18, 14, 22, 40, 18, 18, 16, 16, 20, 20, 20, 28], detail.formats)
  workbook.Props = { Title: `Học phí lớp ${detail.classCode} tháng ${summary.monthKey}`, Subject: 'Báo cáo học phí theo lớp HVC_EDU' }
  return workbook
}

export function buildMonthlySummaryWorkbook(summary: MonthlySummary, xlsx: typeof import('xlsx')): import('xlsx').WorkBook {
  const workbook = xlsx.utils.book_new()
  const overview = createOverview(summary)
  addWorksheet(xlsx, workbook, 'Tổng quan', overview.rows, [34, 24, 16], overview.formats)
  const classes = createClassRows(summary)
  addWorksheet(xlsx, workbook, 'Theo lớp', classes.rows, [18, 30, 16, 14, 14, 12, 12, 20, 22, 18], classes.formats)
  const students = createStudentRows(summary)
  addWorksheet(xlsx, workbook, 'Theo học sinh', students.rows, [18, 30, 28, 16, 12, 12, 12, 12, 20, 16, 16, 22, 22, 18, 18], students.formats)
  const tuition = createTuitionRows(summary)
  addWorksheet(xlsx, workbook, 'Học phí', tuition.rows, [18, 30, 18, 16, 20, 20, 16, 16, 20, 18, 18, 20, 38, 18, 18, 16, 16, 20, 20, 20], tuition.formats)
  const staff = createStaffRows(summary)
  addWorksheet(xlsx, workbook, 'Lương', staff.rows, [18, 30, 18, 30, 18, 20, 20, 20, 20, 24], staff.formats)
  const cashFlow = createCashFlowRows(summary)
  addWorksheet(xlsx, workbook, 'Thu chi khác', cashFlow.rows, [16, 14, 22, 24, 40, 30, 30, 30, 20, 20], cashFlow.formats)
  const estimate = createEstimateRows(summary)
  addWorksheet(xlsx, workbook, 'Tạm tính', estimate.rows, [16, 18, 30, 18, 28, 20, 20, 18, 18, 20, 18, 14, 22, 40, 20, 26], estimate.formats)
  workbook.Props = { Title: `Tổng kết tháng ${summary.monthKey}`, Subject: 'Báo cáo tổng kết HVC_EDU' }
  return workbook
}

export async function downloadMonthlySummaryWorkbook(summary: MonthlySummary): Promise<void> {
  const xlsx = await import('xlsx')
  const workbook = buildMonthlySummaryWorkbook(summary, xlsx)
  xlsx.writeFileXLSX(workbook, monthlySummaryExportFilename(summary.monthKey))
}

export async function downloadMonthlyClassTuitionWorkbook(summary: MonthlySummary, classId: string): Promise<void> {
  const xlsx = await import('xlsx')
  const workbook = buildMonthlyClassTuitionWorkbook(summary, classId, xlsx)
  const report = getMonthlyClassTuitionReport(summary, classId)
  xlsx.writeFileXLSX(workbook, monthlyClassTuitionExportFilename(report.classRow.code || report.classRow.name, summary.monthKey))
}
