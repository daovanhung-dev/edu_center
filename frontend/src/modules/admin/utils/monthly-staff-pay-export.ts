import { getBusinessDateKey, getMonthGridDateKeys } from '@/shared/utils/session-calendar'
import type { MonthlySummary } from '@/shared/utils/monthly-summary'
import { groupMonthlyStaffCalendar, groupMonthlyStaffPays } from './monthly-staff-pay'

export type MonthlyStaffPayView = 'calendar' | 'list'
type Cell = string | number | null | undefined
type CellFormat = { row: number; column: number; numberFormat: string }

const CURRENCY_FORMAT = '#,##0 "₫"'
const imageWidth = 1440
const pagePadding = 34
const lineHeight = 19

function statusLabel(status: string): string {
  if (status === 'COMPLETED') return 'Hoàn tất'
  if (status === 'IN_PROGRESS') return 'Đang diễn ra'
  return 'Đã lên lịch'
}

function statusColor(status: string): string {
  if (status === 'COMPLETED') return '#198754'
  if (status === 'IN_PROGRESS') return '#ba7a18'
  return '#0e6f7b'
}

function roleLabel(role: string | null): string {
  if (role === 'TEACHER') return 'Giáo viên'
  if (role === 'ASSISTANT') return 'Trợ giảng'
  return 'Nhân sự'
}

function timeLabel(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(date)
}

function businessDateLabel(value: string): string {
  return getBusinessDateKey(value).split('-').reverse().join('/')
}

export function monthlyStaffPayWorkbookFilename(monthKey: string): string {
  return `luong-nhan-su-thang-${monthKey}.xlsx`
}

export function buildMonthlyStaffPayWorkbook(summary: MonthlySummary, xlsx: typeof import('xlsx')): import('xlsx').WorkBook {
  const workbook = xlsx.utils.book_new()
  const calendarRows: Cell[][] = [
    ['LỊCH PHÂN CÔNG NHÂN SỰ'],
    ['Tháng', summary.monthKey],
    ['Ghi chú', 'Các buổi đã hủy không được liệt kê; chỉ buổi hoàn tất được tính lương.'],
    [],
    ['Ngày', 'Bắt đầu', 'Kết thúc', 'Mã lớp', 'Lớp', 'Trạng thái', 'Mã nhân sự', 'Nhân sự', 'Vai trò'],
  ]
  for (const session of summary.staffSessions) {
    calendarRows.push([
      businessDateLabel(session.scheduledStartAt), timeLabel(session.scheduledStartAt), timeLabel(session.scheduledEndAt),
      session.classCode || '', session.className, statusLabel(session.status), session.staffCode || '', session.staffName,
      roleLabel(session.assignmentRole),
    ])
  }
  addSheet(xlsx, workbook, 'Lịch buổi', calendarRows, [15, 14, 14, 16, 28, 18, 18, 28, 18])

  const peopleRows: Cell[][] = [
    ['LƯƠNG THEO NHÂN SỰ'],
    ['Tháng', summary.monthKey],
    ['Ghi chú', 'Tiền công tính trên buổi hoàn tất. Người thiếu mức lương/buổi được đánh dấu chưa đủ dữ liệu.'],
    [],
    ['Mã nhân sự', 'Nhân sự', 'Buổi được phân công', 'Buổi hoàn tất', 'Phải trả', 'Đã trả lũy kế', 'Còn lại', 'Thiếu mức lương', 'Trạng thái'],
  ]
  const peopleFormats: CellFormat[] = []
  for (const person of groupMonthlyStaffPays(summary)) {
    const row = peopleRows.length
    peopleRows.push([
      person.staffCode || '', person.staffName, person.assignedSessionCount, person.completedSessionCount,
      person.amountDue, person.amountPaid, person.balance, person.missingRateCount,
      person.missingRateCount ? 'Chưa đủ dữ liệu' : 'Đủ mức lương',
    ])
    for (const column of [4, 5, 6]) peopleFormats.push({ row, column, numberFormat: CURRENCY_FORMAT })
  }
  addSheet(xlsx, workbook, 'Lương theo nhân sự', peopleRows, [18, 30, 22, 18, 20, 22, 20, 18, 22], peopleFormats)

  const detailRows: Cell[][] = [
    ['CHI TIẾT LƯƠNG THEO LỚP'],
    ['Tháng', summary.monthKey],
    [],
    ['Mã nhân sự', 'Nhân sự', 'Mã lớp', 'Lớp', 'Buổi hoàn tất', 'Lương/buổi', 'Phải trả', 'Đã trả lũy kế', 'Còn lại', 'Trạng thái'],
  ]
  const detailFormats: CellFormat[] = []
  for (const person of groupMonthlyStaffPays(summary)) {
    for (const pay of person.classRows) {
      const row = detailRows.length
      detailRows.push([
        pay.staffCode || '', pay.staffName, pay.classCode || '', pay.className, pay.sessionCount,
        pay.sessionFee, pay.amountDue, pay.amountPaid, pay.balance,
        pay.sessionFee === null ? 'Thiếu mức lương/buổi' : 'Đủ mức lương',
      ])
      for (const column of [5, 6, 7, 8]) detailFormats.push({ row, column, numberFormat: CURRENCY_FORMAT })
    }
  }
  addSheet(xlsx, workbook, 'Chi tiết theo lớp', detailRows, [18, 30, 16, 28, 18, 20, 20, 22, 20, 24], detailFormats)
  workbook.Props = { Title: `Lương nhân sự tháng ${summary.monthKey}`, Subject: 'Lịch phân công và lương theo nhân sự HVC_EDU' }
  return workbook
}

function addSheet(
  xlsx: typeof import('xlsx'),
  workbook: import('xlsx').WorkBook,
  name: string,
  rows: Cell[][],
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

export async function downloadMonthlyStaffPayWorkbook(summary: MonthlySummary): Promise<void> {
  const xlsx = await import('xlsx')
  xlsx.writeFileXLSX(buildMonthlyStaffPayWorkbook(summary, xlsx), monthlyStaffPayWorkbookFilename(summary.monthKey))
}

function splitLongWord(ctx: CanvasRenderingContext2D, word: string, maxWidth: number): string[] {
  const parts: string[] = []
  let line = ''
  for (const character of Array.from(word)) {
    const candidate = line + character
    if (line && ctx.measureText(candidate).width > maxWidth) {
      parts.push(line)
      line = character
    } else line = candidate
  }
  if (line) parts.push(line)
  return parts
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

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Không thể tạo ảnh PNG. Hãy thử lại.')), 'image/png')
  })
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function colorToken(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
}

function drawCalendar(ctx: CanvasRenderingContext2D, summary: MonthlySummary, canvas: HTMLCanvasElement, fontFamily: string) {
  const grouped = groupMonthlyStaffCalendar(summary.staffSessions)
  const dateKeys = getMonthGridDateKeys(`${summary.monthKey}-01`)
  const weeks = Array.from({ length: dateKeys.length / 7 }, (_, week) => dateKeys.slice(week * 7, week * 7 + 7))
  const innerWidth = imageWidth - pagePadding * 2
  const cellWidth = innerWidth / 7
  const titleHeight = 116
  const headerHeight = 38
  const sessionLayouts = weeks.map((week) => week.map((dateKey) => {
    const sessions = grouped.get(dateKey) ?? []
    return sessions.map((session) => {
      const staffNames = session.staff.map((staff) => `${staff.staffName} · ${roleLabel(staff.assignmentRole)}`).join(', ')
      ctx.font = `400 11px ${fontFamily}`
      const staffLines = wrapText(ctx, staffNames || 'Chưa gán nhân sự', cellWidth - 18)
      return {
        session,
        staffLines,
        height: Math.max(56, 37 + staffLines.length * 14),
      }
    })
  }))
  const weekHeights = sessionLayouts.map((week) => Math.max(118, ...week.map((day) => 28 + day.reduce((sum, session) => sum + session.height + 4, 0))))
  const footerHeight = 46
  const canvasHeight = pagePadding + titleHeight + headerHeight + weekHeights.reduce((sum, height) => sum + height, 0) + footerHeight
  if (canvasHeight > 32767) throw new Error('Lịch quá dài để xuất thành một ảnh. Hãy tải Excel để xem toàn bộ dữ liệu.')
  canvas.width = imageWidth
  canvas.height = canvasHeight
  const primary = colorToken('--color-primary', '#0e6f7b')
  const text = colorToken('--color-text', '#1d2c2f')
  const secondary = colorToken('--color-text-secondary', '#506266')
  const border = colorToken('--color-border', '#d5dfdd')
  const subtle = colorToken('--color-surface-subtle', '#f8fbfa')
  ctx.fillStyle = subtle
  ctx.fillRect(0, 0, imageWidth, canvasHeight)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(pagePadding, pagePadding, innerWidth, canvasHeight - pagePadding * 2)
  ctx.fillStyle = primary
  ctx.fillRect(pagePadding, pagePadding, 7, 70)
  ctx.textBaseline = 'top'
  ctx.fillStyle = text
  ctx.font = `700 28px ${fontFamily}`
  ctx.fillText('Lịch phân công nhân sự', pagePadding + 20, pagePadding + 3)
  ctx.font = `500 16px ${fontFamily}`
  ctx.fillStyle = secondary
  ctx.fillText(new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(`${summary.monthKey}-01T12:00:00+07:00`)), pagePadding + 20, pagePadding + 45)
  ctx.font = `400 12px ${fontFamily}`
  ctx.fillText(`${summary.staffSessions.length} lượt phân công · Buổi đã hủy không hiển thị · Chỉ buổi hoàn tất được tính lương`, pagePadding + 20, pagePadding + 73)

  const weekdays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật']
  let y = pagePadding + titleHeight
  weekdays.forEach((weekday, index) => {
    const x = pagePadding + index * cellWidth
    ctx.fillStyle = primary
    ctx.fillRect(x, y, cellWidth - 1, headerHeight)
    ctx.fillStyle = '#ffffff'
    ctx.font = `600 12px ${fontFamily}`
    ctx.textBaseline = 'middle'
    ctx.fillText(weekday, x + 9, y + headerHeight / 2)
  })
  y += headerHeight
  weeks.forEach((week, weekIndex) => {
    const weekHeight = weekHeights[weekIndex]!
    week.forEach((dateKey, dayIndex) => {
      const x = pagePadding + dayIndex * cellWidth
      ctx.fillStyle = dateKey.startsWith(`${summary.monthKey}-`) ? '#ffffff' : '#f3f6f5'
      ctx.fillRect(x, y, cellWidth - 1, weekHeight - 1)
      ctx.strokeStyle = border
      ctx.strokeRect(x + 0.5, y + 0.5, cellWidth - 1, weekHeight - 1)
      ctx.fillStyle = dateKey.startsWith(`${summary.monthKey}-`) ? text : '#96a29f'
      ctx.font = `700 12px ${fontFamily}`
      ctx.textBaseline = 'top'
      ctx.fillText(String(Number(dateKey.slice(-2))), x + 8, y + 7)
      let cardY = y + 27
      for (const item of sessionLayouts[weekIndex]![dayIndex]!) {
        const cardHeight = item.height
        ctx.fillStyle = '#f2f8f6'
        ctx.fillRect(x + 5, cardY, cellWidth - 11, cardHeight)
        ctx.fillStyle = statusColor(item.session.status)
        ctx.fillRect(x + 5, cardY, 3, cardHeight)
        ctx.font = `600 10px ${fontFamily}`
        ctx.fillStyle = text
        ctx.textBaseline = 'top'
        const start = timeLabel(item.session.scheduledStartAt)
        const end = timeLabel(item.session.scheduledEndAt)
        ctx.fillText(`${start}${end ? `–${end}` : ''} · ${item.session.classCode || item.session.className}`, x + 12, cardY + 5, cellWidth - 23)
        ctx.font = `500 9px ${fontFamily}`
        ctx.fillStyle = statusColor(item.session.status)
        ctx.fillText(statusLabel(item.session.status), x + 12, cardY + 20)
        ctx.font = `400 9px ${fontFamily}`
        ctx.fillStyle = secondary
        item.staffLines.forEach((line, lineIndex) => ctx.fillText(line, x + 12, cardY + 34 + lineIndex * 13, cellWidth - 23))
        cardY += cardHeight + 4
      }
    })
    y += weekHeight
  })
}

function drawList(ctx: CanvasRenderingContext2D, summary: MonthlySummary, canvas: HTMLCanvasElement, fontFamily: string) {
  const people = groupMonthlyStaffPays(summary)
  const headers = ['Nhân sự / lớp', 'Buổi hoàn tất', 'Lương/buổi', 'Phải trả', 'Đã trả lũy kế', 'Còn lại', 'Trạng thái']
  const widths = [270, 135, 160, 180, 190, 160, 195]
  const rowData: Array<{ values: string[]; summary: boolean; missing: boolean }> = []
  for (const person of people) {
    rowData.push({
      values: [person.staffName, String(person.completedSessionCount), '', formatMoney(person.amountDue), formatMoney(person.amountPaid), formatMoney(person.balance), person.missingRateCount ? `Thiếu mức lương (${person.missingRateCount} lớp)` : 'Đủ mức lương'],
      summary: true,
      missing: person.missingRateCount > 0,
    })
    for (const pay of person.classRows) {
      rowData.push({
        values: [`↳ ${pay.classCode || pay.className}`, String(pay.sessionCount), formatMoney(pay.sessionFee), formatMoney(pay.amountDue), formatMoney(pay.amountPaid), formatMoney(pay.balance), pay.sessionFee === null ? 'Thiếu mức lương/buổi' : 'Đủ mức lương'],
        summary: false,
        missing: pay.sessionFee === null,
      })
    }
  }
  const titleHeight = 112
  const headerHeight = 48
  const rowHeight = 42
  const footerHeight = 42
  const canvasHeight = pagePadding + titleHeight + headerHeight + rowData.length * rowHeight + footerHeight + pagePadding
  if (canvasHeight > 32767) throw new Error('Danh sách quá dài để xuất thành một ảnh. Hãy tải Excel để xem toàn bộ dữ liệu.')
  canvas.width = imageWidth
  canvas.height = canvasHeight
  const primary = colorToken('--color-primary', '#0e6f7b')
  const text = colorToken('--color-text', '#1d2c2f')
  const secondary = colorToken('--color-text-secondary', '#506266')
  const border = colorToken('--color-border', '#d5dfdd')
  const subtle = colorToken('--color-surface-subtle', '#f8fbfa')
  const innerWidth = widths.reduce((sum, width) => sum + width, 0)
  ctx.fillStyle = subtle
  ctx.fillRect(0, 0, imageWidth, canvasHeight)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(pagePadding, pagePadding, innerWidth, canvasHeight - pagePadding * 2)
  ctx.fillStyle = primary
  ctx.fillRect(pagePadding, pagePadding, 7, 66)
  ctx.textBaseline = 'top'
  ctx.fillStyle = text
  ctx.font = `700 28px ${fontFamily}`
  ctx.fillText('Lương theo nhân sự', pagePadding + 20, pagePadding + 3)
  ctx.font = `500 15px ${fontFamily}`
  ctx.fillStyle = secondary
  ctx.fillText(`${summary.monthKey} · Tiền công chỉ tính buổi hoàn tất · Các dòng lớp nằm dưới từng nhân sự`, pagePadding + 20, pagePadding + 48)

  let y = pagePadding + titleHeight
  ctx.fillStyle = primary
  ctx.fillRect(pagePadding, y, innerWidth, headerHeight)
  ctx.font = `600 12px ${fontFamily}`
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'middle'
  let x = pagePadding
  headers.forEach((header, index) => {
    ctx.fillText(header, x + 9, y + headerHeight / 2, widths[index]! - 14)
    x += widths[index]!
  })
  y += headerHeight
  rowData.forEach((row, rowIndex) => {
    ctx.fillStyle = row.summary ? (rowIndex % 2 ? '#f1f8f5' : '#e8f3ef') : (rowIndex % 2 ? '#ffffff' : subtle)
    ctx.fillRect(pagePadding, y, innerWidth, rowHeight)
    ctx.strokeStyle = border
    ctx.beginPath()
    ctx.moveTo(pagePadding, y + rowHeight)
    ctx.lineTo(pagePadding + innerWidth, y + rowHeight)
    ctx.stroke()
    x = pagePadding
    row.values.forEach((value, index) => {
      ctx.font = row.summary && index === 0 ? `700 12px ${fontFamily}` : `400 11px ${fontFamily}`
      ctx.fillStyle = row.missing && (index === 3 || index === 5 || index === 6) ? '#9b6417' : text
      ctx.textBaseline = 'middle'
      ctx.fillText(value, x + 9, y + rowHeight / 2, widths[index]! - 16)
      x += widths[index]!
    })
    y += rowHeight
  })
}

function formatMoney(value: number | null): string {
  return value === null ? 'Chưa đủ dữ liệu' : `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(value)} ₫`
}

export async function downloadMonthlyStaffPayPng(summary: MonthlySummary, view: MonthlyStaffPayView): Promise<void> {
  if (view === 'calendar' && !summary.staffSessions.length) throw new Error('Tháng này chưa có buổi được phân công để xuất lịch.')
  if (view === 'list' && !summary.staffPays.length) throw new Error('Tháng này chưa có lương theo nhân sự để xuất danh sách.')
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ tạo ảnh. Hãy thử tải lại trang.')
  const fontFamily = getComputedStyle(document.body).fontFamily || 'Arial, sans-serif'
  if (view === 'calendar') drawCalendar(ctx, summary, canvas, fontFamily)
  else drawList(ctx, summary, canvas, fontFamily)
  const blob = await canvasBlob(canvas)
  downloadBlob(blob, `luong-nhan-su-${view === 'calendar' ? 'lich' : 'danh-sach'}-${summary.monthKey}.png`)
}
