import { describe, expect, it } from 'vitest'
import type { SessionRow } from '@/shared/types/domain'
import { buildPreviousMonthScheduleCopy } from './previous-month-schedule-copy'

function session(
  id: string,
  date: string,
  overrides: Partial<SessionRow> = {},
): SessionRow {
  return {
    id,
    class_id: 'qa-class-1',
    recurrence_schedule_id: null,
    recurrence_occurrence_date: null,
    scheduled_start_at: `${date}T17:30:00+07:00`,
    scheduled_end_at: `${date}T19:30:00+07:00`,
    status: 'COMPLETED',
    session_note: null,
    room: 'QA-A1',
    classes: { id: 'qa-class-1', name: 'Lớp QA' },
    session_staff: [{ staff_id: 'qa-teacher-1', assignment_role: 'TEACHER', staff: { id: 'qa-teacher-1', full_name: 'Giáo viên QA' } }],
    ...overrides,
  }
}

describe('buildPreviousMonthScheduleCopy', () => {
  it('groups exact weekly variations and excludes cancelled or out-of-month sessions', () => {
    const result = buildPreviousMonthScheduleCopy([
      session('qa-session-1', '2026-10-05'),
      session('qa-session-2', '2026-10-12'),
      session('qa-session-other-room', '2026-10-19', { room: 'QA-B2' }),
      session('qa-session-cancelled', '2026-10-26', { status: 'CANCELLED' }),
      session('qa-session-outside', '2026-11-02'),
    ], '2026-10-01')

    expect(result.events.map(({ id }) => id)).toEqual([
      'qa-session-1', 'qa-session-2', 'qa-session-other-room',
    ])
    expect(result.patterns).toHaveLength(2)
    expect(result.patterns[0]).toMatchObject({
      slot: { day_of_week: 1, class_id: 'qa-class-1', start_time: '17:30', end_time: '19:30', room: 'QA-A1' },
      dates: ['2026-10-05', '2026-10-12'],
      occurrence_count: 2,
    })
    expect(result.calendar_dates).toHaveLength(35)
    expect(result.unsupported_overnight_count).toBe(0)
  })

  it('marks one-off patterns and keeps overnight events visible without making an invalid slot', () => {
    const result = buildPreviousMonthScheduleCopy([
      session('qa-session-one-off', '2026-10-06', {
        scheduled_start_at: '2026-10-06T23:30:00+07:00',
        scheduled_end_at: '2026-10-07T00:30:00+07:00',
      }),
      session('qa-session-no-teacher', '2026-10-07', { session_staff: [] }),
    ], '2026-10-01')

    expect(result.events.find(({ id }) => id === 'qa-session-one-off')?.overnight).toBe(true)
    expect(result.unsupported_overnight_count).toBe(1)
    expect(result.patterns).toHaveLength(1)
    expect(result.patterns[0]?.dates).toEqual(['2026-10-07'])
    expect(result.patterns[0]?.slot.staff_ids).toEqual([])
  })

  it('normalizes equivalent room casing and deduplicates teachers', () => {
    const result = buildPreviousMonthScheduleCopy([
      session('qa-session-1', '2026-10-05', { room: ' QA-A1 ', session_staff: [
        { staff_id: 'qa-teacher-1', assignment_role: 'TEACHER' },
        { staff_id: 'qa-teacher-1', assignment_role: 'TEACHER' },
      ] }),
      session('qa-session-2', '2026-10-12', { room: 'qa-a1' }),
    ], '2026-10-01')

    expect(result.patterns).toHaveLength(1)
    expect(result.patterns[0]?.slot.staff_ids).toEqual(['qa-teacher-1'])
    expect(result.patterns[0]?.dates).toHaveLength(2)
  })
})
