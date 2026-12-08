import type { MonthlySummary } from '@/shared/utils/monthly-summary'
import { getMonthlyClassTuitionReport, monthlyClassTuitionExportBaseName } from './monthly-summary-export'

export interface MonthlyClassTuitionImageField {
  label: string
  value: string
}

export interface MonthlyClassTuitionImageStudent {
  heading: string
  studentCode: string
  fields: MonthlyClassTuitionImageField[]
  adjustmentReason: string | null
}

export interface MonthlyClassTuitionImageData {
  filename: string
  monthKey: string
  classHeading: string
  className: string
  details: MonthlyClassTuitionImageField[]
  totals: MonthlyClassTuitionImageField[]
  students: MonthlyClassTuitionImageStudent[]
  emptyMessage: string | null
}

interface LaidOutField {
  field: MonthlyClassTuitionImageField
  valueLines: string[]
  height: number
}

interface StudentLayout {
  student: MonthlyClassTuitionImageStudent
  headingLines: string[]
  fieldRows: LaidOutField[][]
  reasonLines: string[]
  height: number
}

const IMAGE_WIDTH = 1440
const PAGE_PADDING = 44
const CARD_PADDING = 18
const GRID_GAP = 10
const FIELD_LABEL_HEIGHT = 16
const FIELD_VALUE_LINE_HEIGHT = 19
const MAX_CANVAS_HEIGHT = 32767
const moneyFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })
const percentFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })

function formatMoney(value: number | null): string {
  return value === null ? 'Chưa đủ dữ liệu' : `${moneyFormat.format(value)} ₫`
}

function formatSignedMoney(value: number): string {
  if (value > 0) return `+${formatMoney(value)}`
  if (value < 0) return `−${formatMoney(Math.abs(value))}`
  return formatMoney(0)
}

function collectionModeLabel(value: 'POSTPAID' | 'PREPAID'): string {
  return value === 'PREPAID' ? 'Thu trước' : 'Thu sau'
}

export function buildMonthlyClassTuitionImageData(summary: MonthlySummary, classId: string): MonthlyClassTuitionImageData {
  const report = getMonthlyClassTuitionReport(summary, classId)
  const classRow = report.classRow
  const provisional = report.scheduleIsProvisional
  const classCode = classRow.code || classRow.name

  return {
    filename: `${monthlyClassTuitionExportBaseName(classCode, report.monthKey)}.png`,
    monthKey: report.monthKey,
    classHeading: classRow.code || classRow.name,
    className: classRow.name,
    details: [
      { label: 'Mã lớp', value: classRow.code || '—' },
      { label: 'Tháng tính học phí', value: report.monthKey },
      { label: 'Mô hình tính', value: report.billingModel === 'CLASS_SESSION' ? 'Theo buổi' : 'Theo tháng' },
      { label: 'Phương thức thu', value: collectionModeLabel(classRow.collectionMode) },
      { label: 'Kỳ dịch vụ', value: classRow.serviceMonthKey },
      { label: 'Số học sinh hoạt động', value: String(classRow.activeStudentCount) },
      { label: 'Số buổi dịch vụ', value: String(classRow.sessionCount) },
      { label: 'Giá mỗi buổi', value: report.billingModel === 'CLASS_SESSION' ? formatMoney(classRow.sessionFee) : '—' },
      {
        label: 'Lịch thu trước',
        value: provisional ? 'Chưa chốt' : classRow.collectionMode === 'PREPAID' ? 'Đã chốt' : 'Không áp dụng',
      },
      { label: 'Tạm tính thu trước', value: provisional ? formatMoney(classRow.provisionalAmount) : '—' },
    ],
    totals: [
      { label: 'Phải thu', value: formatMoney(classRow.amountDue) },
      { label: 'Đã thu', value: formatMoney(classRow.amountPaid) },
      { label: 'Còn lại', value: formatMoney(classRow.balance) },
    ],
    students: report.students.map((fee) => ({
      heading: fee.studentName,
      studentCode: fee.studentCode || 'Không có mã học sinh',
      fields: [
        { label: 'Mô hình tính', value: fee.billingModel === 'CLASS_SESSION' ? 'Theo buổi' : 'Theo tháng' },
        { label: 'Phương thức thu', value: collectionModeLabel(fee.collectionMode) },
        { label: 'Kỳ dịch vụ', value: fee.serviceMonthKey },
        { label: 'Học phí/tháng', value: formatMoney(fee.monthlyFee) },
        { label: 'Giá/buổi', value: formatMoney(fee.sessionFee) },
        { label: 'Giảm giá', value: `${percentFormat.format(fee.discountPercent)}%` },
        { label: 'Phụ thu/giảm', value: formatSignedMoney(fee.adjustmentAmount) },
        { label: 'Buổi đủ điều kiện', value: String(fee.eligibleSessionCount) },
        { label: 'Buổi tính phí', value: String(fee.billableSessionCount) },
        { label: 'Buổi được bù', value: String(fee.makeupSessionCount) },
        { label: 'Tổng buổi', value: String(fee.totalSessionCount) },
        { label: 'Phải thu', value: formatMoney(fee.amountDue) },
        { label: 'Đã thu', value: formatMoney(fee.amountPaid) },
        { label: 'Còn lại', value: fee.isProvisional ? 'Chưa chốt' : formatMoney(fee.balance) },
        { label: 'Trạng thái', value: fee.isProvisional ? 'Tạm tính, lịch chưa chốt' : 'Đã chốt' },
      ],
      adjustmentReason: fee.adjustmentReason?.trim() || null,
    })),
    emptyMessage: report.students.length ? null : 'Không có học sinh đủ điều kiện tính học phí trong lớp này.',
  }
}

function splitLongWord(ctx: CanvasRenderingContext2D, word: string, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const character of Array.from(word)) {
    const candidate = line + character
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line)
      line = character
    } else line = candidate
  }
  if (line) lines.push(line)
  return lines
}

function wrapText(ctx: CanvasRenderingContext2D, value: string, maxWidth: number): string[] {
  const lines: string[] = []
  for (const paragraph of value.split(/\r?\n/u)) {
    const words = paragraph.trim().split(/\s+/u).filter(Boolean)
    if (!words.length) {
      lines.push('')
      continue
    }
    let line = ''
    for (const word of words) {
      if (ctx.measureText(word).width > maxWidth) {
        if (line) lines.push(line)
        const parts = splitLongWord(ctx, word, maxWidth)
        lines.push(...parts.slice(0, -1))
        line = parts.at(-1) || ''
        continue
      }
      const candidate = line ? `${line} ${word}` : word
      if (line && ctx.measureText(candidate).width > maxWidth) {
        lines.push(line)
        line = word
      } else line = candidate
    }
    if (line) lines.push(line)
  }
  return lines.length ? lines : ['—']
}

function layoutFields(
  ctx: CanvasRenderingContext2D,
  fields: MonthlyClassTuitionImageField[],
  width: number,
  fontFamily: string,
): LaidOutField[][] {
  const cellWidth = (width - GRID_GAP) / 2
  const rows: LaidOutField[][] = []
  ctx.font = `600 13px ${fontFamily}`
  for (let index = 0; index < fields.length; index += 2) {
    const rowFields = fields.slice(index, index + 2).map((field) => {
      const valueLines = wrapText(ctx, field.value, cellWidth - 24)
      return {
        field,
        valueLines,
        height: Math.max(48, 8 + FIELD_LABEL_HEIGHT + valueLines.length * FIELD_VALUE_LINE_HEIGHT + 10),
      }
    })
    rows.push(rowFields)
  }
  return rows
}

function colorToken(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Không thể tạo ảnh PNG. Hãy thử lại.')), 'image/png')
  })
}

function drawFieldRows(
  ctx: CanvasRenderingContext2D,
  rows: LaidOutField[][],
  x: number,
  startY: number,
  width: number,
  fontFamily: string,
  colors: { text: string; secondary: string; border: string; subtle: string },
): number {
  const cellWidth = (width - GRID_GAP) / 2
  let y = startY
  rows.forEach((row, rowIndex) => {
    const height = Math.max(...row.map((field) => field.height))
    row.forEach((field, columnIndex) => {
      const cellX = x + columnIndex * (cellWidth + GRID_GAP)
      ctx.fillStyle = rowIndex % 2 === 0 ? colors.subtle : '#ffffff'
      ctx.fillRect(cellX, y, cellWidth, height)
      ctx.strokeStyle = colors.border
      ctx.strokeRect(cellX + 0.5, y + 0.5, cellWidth - 1, height - 1)
      ctx.textBaseline = 'top'
      ctx.fillStyle = colors.secondary
      ctx.font = `500 11px ${fontFamily}`
      ctx.fillText(field.field.label, cellX + 12, y + 8, cellWidth - 24)
      ctx.fillStyle = colors.text
      ctx.font = `600 13px ${fontFamily}`
      field.valueLines.forEach((line, lineIndex) => {
        ctx.fillText(line, cellX + 12, y + 25 + lineIndex * FIELD_VALUE_LINE_HEIGHT, cellWidth - 24)
      })
    })
    y += height + GRID_GAP
  })
  return y - startY
}

export async function renderMonthlyClassTuitionPng(data: MonthlyClassTuitionImageData): Promise<Blob> {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ tạo ảnh. Hãy thử tải lại trang.')

  const fontFamily = getComputedStyle(document.body).fontFamily || 'Arial, sans-serif'
  const innerWidth = IMAGE_WIDTH - PAGE_PADDING * 2
  const classFields = layoutFields(ctx, data.details, innerWidth, fontFamily)
  const classFieldHeight = classFields.reduce((sum, row) => sum + Math.max(...row.map((field) => field.height)) + GRID_GAP, 0)
  ctx.font = `600 19px ${fontFamily}`
  const classHeadingLines = wrapText(ctx, data.className, innerWidth - 28)
  const headerHeight = 110 + classHeadingLines.length * 27
  const totalsHeight = 88
  const studentLayouts: StudentLayout[] = data.students.map((student) => {
    ctx.font = `700 17px ${fontFamily}`
    const headingLines = wrapText(ctx, student.heading, innerWidth - CARD_PADDING * 2 - 20)
    const fieldRows = layoutFields(ctx, student.fields, innerWidth - CARD_PADDING * 2, fontFamily)
    const reasonLines = student.adjustmentReason
      ? (ctx.font = `400 13px ${fontFamily}`, wrapText(ctx, `Lý do phụ thu/giảm: ${student.adjustmentReason}`, innerWidth - CARD_PADDING * 2 - 20))
      : []
    const fieldsHeight = fieldRows.reduce((sum, row) => sum + Math.max(...row.map((field) => field.height)) + GRID_GAP, 0)
    const height = CARD_PADDING * 2 + headingLines.length * 22 + 18 + fieldsHeight
      + (reasonLines.length ? 12 + reasonLines.length * FIELD_VALUE_LINE_HEIGHT : 0)
    return { student, headingLines, fieldRows, reasonLines, height }
  })
  const studentContentHeight = studentLayouts.length
    ? studentLayouts.reduce((sum, student) => sum + student.height + GRID_GAP, 0)
    : 90
  const footerHeight = 40
  const canvasHeight = PAGE_PADDING * 2 + headerHeight + classFieldHeight + totalsHeight + studentContentHeight + footerHeight
  if (canvasHeight > MAX_CANVAS_HEIGHT) {
    throw new Error('Danh sách quá dài để xuất thành một ảnh. Hãy tải Excel để xem toàn bộ dữ liệu.')
  }

  canvas.width = IMAGE_WIDTH
  canvas.height = canvasHeight
  const colors = {
    primary: colorToken('--color-primary', '#0e6f7b'),
    text: colorToken('--color-text', '#1d2c2f'),
    secondary: colorToken('--color-text-secondary', '#506266'),
    border: colorToken('--color-border', '#d5dfdd'),
    surface: colorToken('--color-surface', '#ffffff'),
    subtle: colorToken('--color-surface-subtle', '#f8fbfa'),
  }

  ctx.fillStyle = colors.subtle
  ctx.fillRect(0, 0, IMAGE_WIDTH, canvasHeight)
  ctx.fillStyle = colors.surface
  ctx.fillRect(PAGE_PADDING, PAGE_PADDING, innerWidth, canvasHeight - PAGE_PADDING * 2)
  ctx.fillStyle = colors.primary
  ctx.fillRect(PAGE_PADDING, PAGE_PADDING, 7, 82)

  let y = PAGE_PADDING + 2
  ctx.textBaseline = 'top'
  ctx.fillStyle = colors.text
  ctx.font = `700 27px ${fontFamily}`
  ctx.fillText('BÁO CÁO HỌC PHÍ THEO LỚP', PAGE_PADDING + 22, y, innerWidth - 42)
  y += 40
  ctx.font = `600 19px ${fontFamily}`
  classHeadingLines.forEach((line) => {
    ctx.fillText(line, PAGE_PADDING + 22, y, innerWidth - 42)
    y += 25
  })
  ctx.fillStyle = colors.secondary
  ctx.font = `400 13px ${fontFamily}`
  ctx.fillText(`Tháng tính học phí ${data.monthKey} · Mã lớp ${data.classHeading}`, PAGE_PADDING + 22, y, innerWidth - 42)
  y += 36

  y += drawFieldRows(ctx, classFields, PAGE_PADDING, y, innerWidth, fontFamily, colors) + 4

  const totalGap = 12
  const totalWidth = (innerWidth - totalGap * (data.totals.length - 1)) / data.totals.length
  data.totals.forEach((total, index) => {
    const x = PAGE_PADDING + index * (totalWidth + totalGap)
    ctx.fillStyle = '#eef7f4'
    ctx.fillRect(x, y, totalWidth, totalsHeight - 14)
    ctx.strokeStyle = colors.border
    ctx.strokeRect(x + 0.5, y + 0.5, totalWidth - 1, totalsHeight - 15)
    ctx.fillStyle = colors.secondary
    ctx.font = `500 12px ${fontFamily}`
    ctx.fillText(total.label, x + 14, y + 13, totalWidth - 28)
    ctx.fillStyle = colors.text
    ctx.font = `700 19px ${fontFamily}`
    ctx.fillText(total.value, x + 14, y + 39, totalWidth - 28)
  })
  y += totalsHeight

  ctx.fillStyle = colors.text
  ctx.font = `700 18px ${fontFamily}`
  ctx.fillText(`CHI TIẾT HỌC PHÍ · ${data.students.length} học sinh`, PAGE_PADDING, y + 2, innerWidth)
  y += 34

  if (!studentLayouts.length) {
    ctx.fillStyle = colors.subtle
    ctx.fillRect(PAGE_PADDING, y, innerWidth, 62)
    ctx.fillStyle = colors.secondary
    ctx.font = `400 14px ${fontFamily}`
    ctx.fillText(data.emptyMessage || 'Không có học sinh đủ điều kiện tính học phí trong lớp này.', PAGE_PADDING + 16, y + 22, innerWidth - 32)
    y += 74
  } else {
    studentLayouts.forEach((layout) => {
      ctx.fillStyle = colors.surface
      ctx.fillRect(PAGE_PADDING, y, innerWidth, layout.height)
      ctx.strokeStyle = colors.border
      ctx.strokeRect(PAGE_PADDING + 0.5, y + 0.5, innerWidth - 1, layout.height - 1)
      ctx.fillStyle = colors.primary
      ctx.fillRect(PAGE_PADDING, y, 4, layout.height)
      let cardY = y + CARD_PADDING
      ctx.textBaseline = 'top'
      ctx.fillStyle = colors.text
      ctx.font = `700 17px ${fontFamily}`
      layout.headingLines.forEach((line) => {
        ctx.fillText(line, PAGE_PADDING + CARD_PADDING, cardY, innerWidth - CARD_PADDING * 2)
        cardY += 22
      })
      ctx.fillStyle = colors.secondary
      ctx.font = `400 11px ${fontFamily}`
      ctx.fillText(`Mã học sinh: ${layout.student.studentCode}`, PAGE_PADDING + CARD_PADDING, cardY, innerWidth - CARD_PADDING * 2)
      cardY += 18
      cardY += drawFieldRows(ctx, layout.fieldRows, PAGE_PADDING + CARD_PADDING, cardY, innerWidth - CARD_PADDING * 2, fontFamily, colors)
      if (layout.reasonLines.length) {
        cardY += 6
        ctx.fillStyle = colors.secondary
        ctx.font = `400 13px ${fontFamily}`
        layout.reasonLines.forEach((line) => {
          ctx.fillText(line, PAGE_PADDING + CARD_PADDING, cardY, innerWidth - CARD_PADDING * 2)
          cardY += FIELD_VALUE_LINE_HEIGHT
        })
      }
      y += layout.height + GRID_GAP
    })
  }

  ctx.fillStyle = colors.secondary
  ctx.font = `400 11px ${fontFamily}`
  ctx.fillText(`Hùng Cường Education · Báo cáo tháng ${data.monthKey}`, PAGE_PADDING, canvasHeight - PAGE_PADDING - 16, innerWidth)
  return canvasBlob(canvas)
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function downloadMonthlyClassTuitionPng(summary: MonthlySummary, classId: string): Promise<void> {
  const data = buildMonthlyClassTuitionImageData(summary, classId)
  const blob = await renderMonthlyClassTuitionPng(data)
  downloadBlob(blob, data.filename)
}
