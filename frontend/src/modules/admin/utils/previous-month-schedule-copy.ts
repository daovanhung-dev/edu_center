import type { SessionRow } from '@/shared/types/domain'
import { getBusinessDateKey, getMonthGridDateKeys } from '@/shared/utils/session-calendar'
import type { MonthWeekTemplateSlot } from '@/services/commands'

export interface PreviousMonthScheduleEvent {
  id: string
  date: string
  start_time: string
  end_time: string
  class_id: string
  class_name: string
  room: string
  teacher_names: string[]
  status: SessionRow['status']
  overnight: boolean
}

export interface PreviousMonthSchedulePattern {
  key: string
  slot: MonthWeekTemplateSlot
  dates: string[]
  occurrence_count: number
}

export interface PreviousMonthScheduleCopy {
  source_month_start: string
  calendar_dates: string[]
  events: PreviousMonthScheduleEvent[]
  patterns: PreviousMonthSchedulePattern[]
  unsupported_overnight_count: number
}

function businessTime(value: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(value))
  const part = (type: string) => parts.find((item) => item.type === type)?.value || ''
  return `${part('hour')}:${part('minute')}`
}

function isoWeekday(dateKey: string): number {
  const weekday = new Date(`${dateKey}T12:00:00Z`).getUTCDay()
  return weekday || 7
}

function normalizeRoom(value: string): string {
  return value.trim().toLocaleLowerCase('vi')
}

export function buildPreviousMonthScheduleCopy(
  sessions: readonly SessionRow[],
  sourceMonthStart: string,
): PreviousMonthScheduleCopy {
  if (!/^\d{4}-\d{2}-01$/.test(sourceMonthStart)) {
    throw new RangeError(`Invalid month start: ${sourceMonthStart}`)
  }

  const sourceMonth = sourceMonthStart.slice(0, 7)
  const events: PreviousMonthScheduleEvent[] = []
  const patternMap = new Map<string, PreviousMonthSchedulePattern>()
  let unsupportedOvernightCount = 0

  for (const session of sessions) {
    if (session.status === 'CANCELLED') continue

    let date: string
    let endDate: string
    try {
      date = getBusinessDateKey(session.scheduled_start_at)
      endDate = getBusinessDateKey(session.scheduled_end_at)
    } catch {
      continue
    }
    if (date.slice(0, 7) !== sourceMonth) continue

    const startTime = businessTime(session.scheduled_start_at)
    const endTime = businessTime(session.scheduled_end_at)
    const overnight = endDate !== date || endTime <= startTime
    const room = session.room?.trim() || session.class_schedules?.room?.trim() || ''
    const teacherRows = (session.session_staff || [])
      .filter((item) => !item.assignment_role || item.assignment_role === 'TEACHER')
    const staffIds = [...new Set(teacherRows.map((item) => item.staff_id).filter(Boolean))].sort()
    const teacherNames = [...new Set(teacherRows
      .map((item) => item.staff?.full_name?.trim())
      .filter((name): name is string => Boolean(name)))]

    events.push({
      id: session.id,
      date,
      start_time: startTime,
      end_time: endTime,
      class_id: session.class_id,
      class_name: session.classes?.name?.trim() || 'Chưa có tên lớp',
      room,
      teacher_names: teacherNames,
      status: session.status,
      overnight,
    })

    if (overnight) {
      unsupportedOvernightCount += 1
      continue
    }

    const dayOfWeek = isoWeekday(date)
    const key = JSON.stringify([
      dayOfWeek,
      session.class_id,
      startTime,
      endTime,
      normalizeRoom(room),
      staffIds,
    ])
    const pattern = patternMap.get(key)
    if (pattern) {
      pattern.occurrence_count += 1
      if (!pattern.dates.includes(date)) pattern.dates.push(date)
      continue
    }

    patternMap.set(key, {
      key,
      slot: {
        day_of_week: dayOfWeek,
        class_id: session.class_id,
        start_time: startTime,
        end_time: endTime,
        room: room || null,
        staff_ids: staffIds,
      },
      dates: [date],
      occurrence_count: 1,
    })
  }

  events.sort((left, right) => left.date.localeCompare(right.date)
    || left.start_time.localeCompare(right.start_time)
    || left.class_name.localeCompare(right.class_name, 'vi'))

  const patterns = [...patternMap.values()]
    .map((pattern) => ({ ...pattern, dates: [...pattern.dates].sort() }))
    .sort((left, right) => left.slot.day_of_week - right.slot.day_of_week
      || left.slot.start_time.localeCompare(right.slot.start_time)
      || left.slot.class_id.localeCompare(right.slot.class_id)
      || left.key.localeCompare(right.key))

  return {
    source_month_start: sourceMonthStart,
    calendar_dates: getMonthGridDateKeys(sourceMonthStart),
    events,
    patterns,
    unsupported_overnight_count: unsupportedOvernightCount,
  }
}
