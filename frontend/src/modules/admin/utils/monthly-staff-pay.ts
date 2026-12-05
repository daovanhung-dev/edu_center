import type { MonthlySummary, MonthlySummaryStaffPay, MonthlySummaryStaffSession } from '@/shared/utils/monthly-summary'
import { getBusinessDateKey } from '@/shared/utils/session-calendar'

export interface MonthlyStaffPayPerson {
  staffId: string
  staffCode: string | null
  staffName: string
  assignedSessionCount: number
  completedSessionCount: number
  amountDue: number | null
  amountPaid: number
  balance: number | null
  missingRateCount: number
  classRows: MonthlySummaryStaffPay[]
  sessions: MonthlySummaryStaffSession[]
}

export interface MonthlyStaffCalendarSession {
  sessionId: string
  classId: string
  classCode: string | null
  className: string
  status: MonthlySummaryStaffSession['status']
  scheduledStartAt: string
  scheduledEndAt: string | null
  staff: Array<Pick<MonthlySummaryStaffSession, 'staffId' | 'staffCode' | 'staffName' | 'assignmentRole' | 'timesheetStatus'>>
}

export function groupMonthlyStaffPays(summary: MonthlySummary): MonthlyStaffPayPerson[] {
  const people = new Map<string, MonthlyStaffPayPerson>()
  for (const session of summary.staffSessions) {
    const person = people.get(session.staffId) ?? {
      staffId: session.staffId,
      staffCode: session.staffCode,
      staffName: session.staffName,
      assignedSessionCount: 0,
      completedSessionCount: 0,
      amountDue: 0,
      amountPaid: 0,
      balance: 0,
      missingRateCount: 0,
      classRows: [],
      sessions: [],
    }
    person.assignedSessionCount += 1
    person.sessions.push(session)
    people.set(session.staffId, person)
  }

  for (const row of summary.staffPays) {
    const person = people.get(row.staffId) ?? {
      staffId: row.staffId,
      staffCode: row.staffCode,
      staffName: row.staffName,
      assignedSessionCount: 0,
      completedSessionCount: 0,
      amountDue: 0,
      amountPaid: 0,
      balance: 0,
      missingRateCount: 0,
      classRows: [],
      sessions: [],
    }
    person.completedSessionCount += row.sessionCount
    person.amountPaid += row.amountPaid
    if (row.amountDue === null || row.balance === null) {
      person.missingRateCount += 1
    } else {
      person.amountDue = (person.amountDue ?? 0) + row.amountDue
      person.balance = (person.balance ?? 0) + row.balance
    }
    person.classRows.push(row)
    people.set(row.staffId, person)
  }

  return [...people.values()]
    .map((person) => ({
      ...person,
      amountDue: person.missingRateCount ? null : person.amountDue,
      balance: person.missingRateCount ? null : person.balance,
      classRows: [...person.classRows].sort((left, right) => (left.classCode || left.className).localeCompare(right.classCode || right.className, 'vi')),
      sessions: [...person.sessions].sort((left, right) => Date.parse(left.scheduledStartAt) - Date.parse(right.scheduledStartAt)),
    }))
    .sort((left, right) => left.staffName.localeCompare(right.staffName, 'vi'))
}

export function groupMonthlyStaffCalendar(sessions: readonly MonthlySummaryStaffSession[]): Map<string, MonthlyStaffCalendarSession[]> {
  const byDate = new Map<string, Map<string, MonthlyStaffCalendarSession>>()
  for (const assignment of sessions) {
    const dateKey = getBusinessDateKey(assignment.scheduledStartAt)
    const dateSessions = byDate.get(dateKey) ?? new Map<string, MonthlyStaffCalendarSession>()
    const session = dateSessions.get(assignment.sessionId) ?? {
      sessionId: assignment.sessionId,
      classId: assignment.classId,
      classCode: assignment.classCode,
      className: assignment.className,
      status: assignment.status,
      scheduledStartAt: assignment.scheduledStartAt,
      scheduledEndAt: assignment.scheduledEndAt,
      staff: [],
    }
    if (!session.staff.some((staff) => staff.staffId === assignment.staffId)) {
      session.staff.push({
        staffId: assignment.staffId,
        staffCode: assignment.staffCode,
        staffName: assignment.staffName,
        assignmentRole: assignment.assignmentRole,
        timesheetStatus: assignment.timesheetStatus,
      })
    }
    session.staff.sort((left, right) => left.staffName.localeCompare(right.staffName, 'vi'))
    dateSessions.set(assignment.sessionId, session)
    byDate.set(dateKey, dateSessions)
  }

  return new Map([...byDate.entries()].map(([dateKey, dateSessions]) => [
    dateKey,
    [...dateSessions.values()].sort((left, right) => Date.parse(left.scheduledStartAt) - Date.parse(right.scheduledStartAt)
      || left.className.localeCompare(right.className, 'vi')),
  ]))
}
