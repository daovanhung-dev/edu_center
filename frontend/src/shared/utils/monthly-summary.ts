import type { AttendanceStatus, SessionStatus } from '@/shared/types/domain'
import { getBusinessDateKey } from '@/shared/utils/session-calendar'

export interface MonthlySummaryClassInfo {
  id: string
  code: string | null
  name: string
}

export interface MonthlySummaryStaffInfo {
  id: string
  staff_code: string | null
  full_name: string
}

export interface MonthlySummarySession {
  id: string
  class_id: string
  status: SessionStatus
  scheduled_start_at: string
  scheduled_end_at?: string | null
  classes?: MonthlySummaryClassInfo | MonthlySummaryClassInfo[] | null
}

export type TuitionCollectionMode = 'POSTPAID' | 'PREPAID'

export interface MonthlySummaryTuitionClassSetting {
  class_id: string
  collection_mode: TuitionCollectionMode
  schedule_confirmed_at: string | null
}

export interface MonthlySummaryAttendance {
  id?: string
  status: AttendanceStatus | null
  homework_score?: number | null
}

export interface MonthlySummaryRosterRow {
  session_id: string
  student_id: string
  students?: { id: string; student_code: string | null; full_name: string; status?: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED' }
    | Array<{ id: string; student_code: string | null; full_name: string; status?: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED' }> | null
  student_attendances?: MonthlySummaryAttendance | MonthlySummaryAttendance[] | null
}

export interface MonthlySummaryMembership {
  class_id: string
  student_id: string
  start_date: string
  end_date: string | null
  status?: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED'
  students?: { id: string; student_code: string | null; full_name: string; status?: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED' }
    | Array<{ id: string; student_code: string | null; full_name: string; status?: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED' }>
    | null
  classes?: MonthlySummaryClassInfo | MonthlySummaryClassInfo[] | null
}

export interface MonthlySummaryStaffAssignment {
  session_id: string
  staff_id: string
  assignment_role?: 'TEACHER' | 'ASSISTANT' | null
  staff?: MonthlySummaryStaffInfo | MonthlySummaryStaffInfo[] | null
}

export interface MonthlySummaryStaffSession {
  sessionId: string
  classId: string
  classCode: string | null
  className: string
  status: SessionStatus
  scheduledStartAt: string
  scheduledEndAt: string | null
  staffId: string
  staffCode: string | null
  staffName: string
  assignmentRole: 'TEACHER' | 'ASSISTANT' | null
}

export interface MonthlySummaryStudentRate {
  id: string
  class_id: string
  student_id: string
  monthly_fee: number | string
}

export interface MonthlySummaryClassTuitionRate {
  id: string
  class_id: string
  session_fee: number | string
}

export interface MonthlySummaryStudentTuitionDiscount {
  class_id: string
  student_id: string
  discount_percent: number | string
}

export interface MonthlySummaryStaffRate {
  id: string
  class_id: string
  staff_id: string
  session_fee: number | string
}

export interface MonthlyFinanceEntry {
  id: string
  direction: 'INCOME' | 'EXPENSE'
  entry_type: 'MANUAL' | 'TUITION_PAYMENT' | 'STAFF_PAYMENT'
  category: string
  amount: number | string
  transaction_date: string
  payment_method: 'CASH' | 'BANK_TRANSFER' | 'OTHER' | null
  description: string | null
  class_id: string | null
  student_id: string | null
  staff_id: string | null
  student_rate_id: string | null
  class_tuition_rate_id?: string | null
  staff_rate_id: string | null
  archived_at?: string | null
  classes?: MonthlySummaryClassInfo | MonthlySummaryClassInfo[] | null
  students?: { id: string; student_code: string | null; full_name: string } | Array<{ id: string; student_code: string | null; full_name: string }> | null
  staff?: MonthlySummaryStaffInfo | MonthlySummaryStaffInfo[] | null
}

export interface MonthlySummaryStudentFee {
  billingModel: 'MONTHLY' | 'CLASS_SESSION'
  collectionMode: TuitionCollectionMode
  serviceMonthKey: string
  isProvisional: boolean
  rateId: string | null
  classId: string
  classCode: string | null
  className: string
  studentId: string
  studentCode: string | null
  studentName: string
  monthlyFee: number | null
  sessionFee: number | null
  discountPercent: number
  eligibleSessionCount: number
  billableSessionCount: number
  makeupSessionCount: number
  totalSessionCount: number
  amountDue: number | null
  amountPaid: number
  balance: number | null
}

export type MonthlyTuitionAuditSessionPurpose = 'SERVICE' | 'MAKEUP'
export type MonthlyTuitionAuditDecision = 'SERVICE_INCLUDED' | 'SERVICE_EXCLUDED' | 'MAKEUP_APPLIED' | 'MAKEUP_EXCLUDED'
export type MonthlyTuitionAuditReason =
  | 'ELIGIBLE'
  | 'SESSION_CANCELLED'
  | 'SESSION_NOT_COMPLETED'
  | 'NOT_IN_ROSTER'
  | 'MEMBERSHIP_NOT_EFFECTIVE'
  | 'ATTENDANCE_NOT_EXCUSED'
  | 'MAKEUP_LIMIT_REACHED'

export interface MonthlyTuitionAuditSession {
  sessionId: string
  scheduledStartAt: string
  status: SessionStatus
  attendanceStatus: AttendanceStatus | null
  purpose: MonthlyTuitionAuditSessionPurpose
  inRoster: boolean
  membershipEffective: boolean
  decision: MonthlyTuitionAuditDecision
  reason: MonthlyTuitionAuditReason
}

export interface MonthlyTuitionAuditStudent extends MonthlySummaryStudentFee {
  sessions: MonthlyTuitionAuditSession[]
}

export interface MonthlyTuitionAuditResult {
  summary: MonthlySummary
  students: MonthlyTuitionAuditStudent[]
}

export interface MonthlySummaryTuitionEstimate {
  billingModel: 'MONTHLY' | 'CLASS_SESSION'
  collectionMode: TuitionCollectionMode
  serviceMonthKey: string
  isProvisional: boolean
  scheduleConfirmed: boolean
  classId: string
  classCode: string | null
  className: string
  studentId: string
  studentCode: string | null
  studentName: string
  monthlyFee: number | null
  sessionFee: number | null
  discountPercent: number
  eligibleSessionCount: number
  billableSessionCount: number
  makeupSessionCount: number
  totalSessionCount: number
  amount: number | null
}

export interface MonthlySummaryTuitionClass {
  id: string
  code: string | null
  name: string
  collectionMode: TuitionCollectionMode
  serviceMonthKey: string
  activeStudentCount: number
  sessionFee: number | null
  sessionCount: number
  scheduleConfirmed: boolean
  scheduleConfirmedAt: string | null
  provisionalAmount: number
  amountDue: number
  amountPaid: number
  balance: number
}

export interface MonthlySummaryStaffPay {
  rateId: string | null
  classId: string
  classCode: string | null
  className: string
  staffId: string
  staffCode: string | null
  staffName: string
  sessionCount: number
  forecastSessionCount: number
  sessionFee: number | null
  amountDue: number | null
  forecastAmount: number | null
  amountPaid: number
  balance: number | null
}

export interface MonthlySummaryClass {
  id: string
  code: string | null
  name: string
  completedSessionCount: number
  attendanceCounts: Record<AttendanceStatus, number>
  attendanceRate: number | null
  homeworkScoreAverage: number | null
  homeworkScoreCount: number
}

export interface MonthlySummaryPerformance {
  completedSessionCount: number
  attendanceCounts: Record<AttendanceStatus, number>
  attendanceRate: number | null
  attendanceRosterCount: number
  attendanceRecordedCount: number
  attendanceCoverageRate: number | null
  homeworkScoreAverage: number | null
  homeworkScoreCount: number
}

export interface MonthlySummaryStudentClass extends MonthlySummaryPerformance {
  classId: string
  classCode: string | null
  className: string
}

export interface MonthlySummaryStudent extends MonthlySummaryPerformance {
  id: string
  code: string | null
  name: string
  classBreakdown: MonthlySummaryStudentClass[]
}

export interface MonthlySummary {
  monthKey: string
  sessionCounts: Record<SessionStatus, number>
  plannedClassCount: number
  plannedStudentCount: number
  completedClassCount: number
  attendedStudentCount: number
  attendanceCounts: Record<AttendanceStatus, number>
  attendanceRosterCount: number
  attendanceRecordedCount: number
  attendanceCoverageRate: number | null
  attendanceRate: number | null
  classes: MonthlySummaryClass[]
  students: MonthlySummaryStudent[]
  classTuitionRates: Array<{ id: string; classId: string; sessionFee: number }>
  tuitionClasses: MonthlySummaryTuitionClass[]
  studentFees: MonthlySummaryStudentFee[]
  tuitionAudit?: MonthlyTuitionAuditStudent[]
  tuitionEstimates: MonthlySummaryTuitionEstimate[]
  staffPays: MonthlySummaryStaffPay[]
  staffSessions: MonthlySummaryStaffSession[]
  financeEntries: MonthlyFinanceEntry[]
  incomeTotal: number
  expenseTotal: number
  financeBalance: number
  tuitionDueTotal: number
  tuitionPaidTotal: number
  staffDueTotal: number
  staffPaidTotal: number
}

const SESSION_STATUSES: SessionStatus[] = ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']
const ATTENDANCE_STATUSES: AttendanceStatus[] = ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED']

type PerformanceAccumulator = {
  completedSessionCount: number
  attendanceCounts: Record<AttendanceStatus, number>
  attendanceRosterCount: number
  attendanceRecordedCount: number
  homeworkTotal: number
  homeworkScoreCount: number
}

function emptyPerformanceAccumulator(): PerformanceAccumulator {
  return {
    completedSessionCount: 0,
    attendanceCounts: emptyCounts(ATTENDANCE_STATUSES),
    attendanceRosterCount: 0,
    attendanceRecordedCount: 0,
    homeworkTotal: 0,
    homeworkScoreCount: 0,
  }
}

function toPerformanceSummary(value: PerformanceAccumulator): MonthlySummaryPerformance {
  const attended = value.attendanceCounts.PRESENT + value.attendanceCounts.LATE
  const denominator = attended + value.attendanceCounts.ABSENT
  return {
    completedSessionCount: value.completedSessionCount,
    attendanceCounts: value.attendanceCounts,
    attendanceRate: denominator ? attended / denominator : null,
    attendanceRosterCount: value.attendanceRosterCount,
    attendanceRecordedCount: value.attendanceRecordedCount,
    attendanceCoverageRate: value.attendanceRosterCount
      ? value.attendanceRecordedCount / value.attendanceRosterCount
      : null,
    homeworkScoreAverage: value.homeworkScoreCount ? value.homeworkTotal / value.homeworkScoreCount : null,
    homeworkScoreCount: value.homeworkScoreCount,
  }
}

function emptyCounts<T extends string>(values: readonly T[]): Record<T, number> {
  return Object.fromEntries(values.map((value) => [value, 0])) as Record<T, number>
}

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null
}

function attendanceRows(value: MonthlySummaryRosterRow['student_attendances']): MonthlySummaryAttendance[] {
  if (Array.isArray(value)) return value
  return value ? [value] : []
}

function inclusiveMonthEnd(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number)
  const date = new Date(Date.UTC(year, month, 0))
  return date.toISOString().slice(0, 10)
}

function countPayments(
  entries: readonly MonthlyFinanceEntry[],
  rateId: string | null,
  type: 'TUITION' | 'STAFF',
  billingModel: MonthlySummaryStudentFee['billingModel'] = 'MONTHLY',
  studentId?: string,
): number {
  if (!rateId) return 0
  return entries.reduce((total, entry) => {
    if (entry.archived_at) return total
    if (type === 'TUITION' && billingModel === 'CLASS_SESSION'
      && (entry.class_tuition_rate_id !== rateId || entry.student_id !== studentId)) return total
    if (type === 'TUITION' && billingModel === 'MONTHLY' && entry.student_rate_id !== rateId) return total
    if (type === 'STAFF' && entry.staff_rate_id !== rateId) return total
    return total + Number(entry.amount)
  }, 0)
}

function calculateDiscountedSessionTuition(sessionFee: number, sessionCount: number, discountPercent: number): number {
  if (!Number.isSafeInteger(sessionFee) || sessionFee < 0
    || !Number.isSafeInteger(sessionCount) || sessionCount < 0
    || !Number.isSafeInteger(discountPercent) || discountPercent < 0 || discountPercent > 100) {
    throw new RangeError('Invalid per-session tuition inputs')
  }
  const numerator = BigInt(sessionFee) * BigInt(sessionCount) * BigInt(100 - discountPercent)
  const amountDue = (numerator + 50n) / 100n
  if (amountDue > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Tuition amount exceeds the safe VND range')
  return Number(amountDue)
}

export function getMonthlySummaryMonthBounds(monthKey: string) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthKey)
  if (!match) throw new RangeError(`Invalid month: ${monthKey}`)

  const year = Number(match[1])
  const month = Number(match[2])
  if (year < 1) throw new RangeError(`Invalid month: ${monthKey}`)
  const nextMonth = new Date(Date.UTC(year, month, 1))
  const nextYear = String(nextMonth.getUTCFullYear()).padStart(4, '0')
  const nextMonthNumber = String(nextMonth.getUTCMonth() + 1).padStart(2, '0')
  const nextMonthKey = `${nextYear}-${nextMonthNumber}`

  return {
    startInclusive: new Date(`${monthKey}-01T00:00:00+07:00`).toISOString(),
    endExclusive: new Date(`${nextMonthKey}-01T00:00:00+07:00`).toISOString(),
  }
}

export function buildMonthlySummary(
  monthKey: string,
  sessions: readonly MonthlySummarySession[],
  rosterRows: readonly MonthlySummaryRosterRow[],
  memberships: readonly MonthlySummaryMembership[] = [],
  staffAssignments: readonly MonthlySummaryStaffAssignment[] = [],
  studentRates: readonly MonthlySummaryStudentRate[] = [],
  staffRates: readonly MonthlySummaryStaffRate[] = [],
  paymentEntries: readonly MonthlyFinanceEntry[] = [],
  monthEntries: readonly MonthlyFinanceEntry[] = paymentEntries,
  classTuitionRates: readonly MonthlySummaryClassTuitionRate[] = [],
  studentTuitionDiscounts: readonly MonthlySummaryStudentTuitionDiscount[] = [],
  tuitionNextSessions: readonly MonthlySummarySession[] = [],
  tuitionNextRosterRows: readonly MonthlySummaryRosterRow[] = [],
  tuitionSettings: readonly MonthlySummaryTuitionClassSetting[] = [],
  includeTuitionAudit = false,
): MonthlySummary {
  const sessionCounts = emptyCounts(SESSION_STATUSES)
  const attendanceCounts = emptyCounts(ATTENDANCE_STATUSES)
  const sessionById = new Map(sessions.map((session) => [session.id, session]))
  const classMeta = new Map<string, MonthlySummaryClassInfo>()
  const plannedClassIds = new Set<string>()
  const plannedStudentIds = new Set<string>()
  const completedClassIds = new Set<string>()
  const attendedStudentIds = new Set<string>()
  const completedRosterKeys = new Set<string>()
  const classAttendance = new Map<string, Record<AttendanceStatus, number>>()
  const classHomework = new Map<string, { total: number; count: number }>()
  const studentAggregates = new Map<string, {
    id: string
    code: string | null
    name: string
    overall: PerformanceAccumulator
    classes: Map<string, { info: MonthlySummaryClassInfo; performance: PerformanceAccumulator }>
  }>()
  const studentInfoById = new Map<string, { id: string; student_code: string | null; full_name: string }>()
  for (const membership of memberships) {
    const student = one(membership.students)
    if (student && !studentInfoById.has(membership.student_id)) studentInfoById.set(membership.student_id, student)
  }
  let attendanceRosterCount = 0
  let attendanceRecordedCount = 0

  for (const session of sessions) {
    sessionCounts[session.status] += 1
    const info = one(session.classes) ?? { id: session.class_id, code: null, name: 'Lớp chưa đặt tên' }
    classMeta.set(session.class_id, info)
    if (session.status !== 'CANCELLED') plannedClassIds.add(session.class_id)
  }
  for (const membership of memberships) {
    const info = one(membership.classes) ?? { id: membership.class_id, code: null, name: 'Lớp chưa đặt tên' }
    classMeta.set(membership.class_id, info)
  }

  for (const row of rosterRows) {
    const session = sessionById.get(row.session_id)
    if (!session || session.status === 'CANCELLED') continue
    plannedStudentIds.add(row.student_id)
    if (session.status !== 'COMPLETED') continue

    const rosterKey = `${session.id}:${row.student_id}`
    if (completedRosterKeys.has(rosterKey)) continue
    completedRosterKeys.add(rosterKey)
    completedClassIds.add(session.class_id)
    attendanceRosterCount += 1
    const statuses = classAttendance.get(session.class_id) ?? emptyCounts(ATTENDANCE_STATUSES)
    classAttendance.set(session.class_id, statuses)

    const classInfo = one(session.classes) ?? classMeta.get(session.class_id) ?? { id: session.class_id, code: null, name: 'Lớp chưa đặt tên' }
    const rowStudent = one(row.students)
    if (rowStudent) studentInfoById.set(row.student_id, rowStudent)
    const studentInfo = studentInfoById.get(row.student_id)
    const student = studentAggregates.get(row.student_id) ?? {
      id: row.student_id,
      code: studentInfo?.student_code ?? null,
      name: studentInfo?.full_name ?? 'Học sinh',
      overall: emptyPerformanceAccumulator(),
      classes: new Map(),
    }
    const studentClass = student.classes.get(session.class_id) ?? {
      info: classInfo,
      performance: emptyPerformanceAccumulator(),
    }
    student.overall.completedSessionCount += 1
    student.overall.attendanceRosterCount += 1
    studentClass.performance.completedSessionCount += 1
    studentClass.performance.attendanceRosterCount += 1

    const attendance = attendanceRows(row.student_attendances)[0]
    if (attendance) {
      attendanceRecordedCount += 1
      student.overall.attendanceRecordedCount += 1
      studentClass.performance.attendanceRecordedCount += 1
    }
    if (attendance?.status) {
      attendanceCounts[attendance.status] += 1
      statuses[attendance.status] += 1
      student.overall.attendanceCounts[attendance.status] += 1
      studentClass.performance.attendanceCounts[attendance.status] += 1
      if (attendance.status === 'PRESENT' || attendance.status === 'LATE') attendedStudentIds.add(row.student_id)
    }
    if (attendance?.homework_score !== null && attendance?.homework_score !== undefined) {
      const current = classHomework.get(session.class_id) ?? { total: 0, count: 0 }
      current.total += Number(attendance.homework_score)
      current.count += 1
      classHomework.set(session.class_id, current)
      student.overall.homeworkTotal += Number(attendance.homework_score)
      student.overall.homeworkScoreCount += 1
      studentClass.performance.homeworkTotal += Number(attendance.homework_score)
      studentClass.performance.homeworkScoreCount += 1
    }
    student.classes.set(session.class_id, studentClass)
    studentAggregates.set(row.student_id, student)
  }

  const classes: MonthlySummaryClass[] = [...classMeta.values()]
    .map((info) => {
      const statuses = classAttendance.get(info.id) ?? emptyCounts(ATTENDANCE_STATUSES)
      const attended = statuses.PRESENT + statuses.LATE
      const denominator = attended + statuses.ABSENT
      const homework = classHomework.get(info.id) ?? { total: 0, count: 0 }
      return {
        ...info,
        completedSessionCount: sessions.filter((session) => session.class_id === info.id && session.status === 'COMPLETED').length,
        attendanceCounts: statuses,
        attendanceRate: denominator ? attended / denominator : null,
        homeworkScoreAverage: homework.count ? homework.total / homework.count : null,
        homeworkScoreCount: homework.count,
      }
    })
    .sort((left, right) => (left.code ?? left.name).localeCompare(right.code ?? right.name, 'vi'))

  const students = [...studentAggregates.values()]
    .map((student) => {
      const classBreakdown = [...student.classes.entries()]
        .map(([classId, value]) => ({
          classId,
          classCode: value.info.code,
          className: value.info.name,
          ...toPerformanceSummary(value.performance),
        }))
        .sort((left, right) => (left.classCode ?? left.className).localeCompare(right.classCode ?? right.className, 'vi'))
      return {
        id: student.id,
        code: student.code,
        name: student.name,
        ...toPerformanceSummary(student.overall),
        classBreakdown,
      }
    })
    .sort((left, right) => left.name.localeCompare(right.name, 'vi'))

  const monthStart = `${monthKey}-01`
  const monthEnd = inclusiveMonthEnd(monthKey)
  const usesClassSessionTuition = monthKey >= '2026-11'
  const nextMonthKey = (() => {
    const [year, month] = monthKey.split('-').map(Number)
    return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7)
  })()
  const studentRateByKey = new Map(studentRates.map((rate) => [`${rate.class_id}:${rate.student_id}`, rate]))
  const classTuitionRateByClass = new Map(classTuitionRates.map((rate) => [rate.class_id, rate]))
  const discountByStudentKey = new Map(studentTuitionDiscounts.map((discount) => [
    `${discount.class_id}:${discount.student_id}`,
    Number(discount.discount_percent),
  ]))
  const summaryClassTuitionRates = classTuitionRates.map((rate) => ({
    id: rate.id,
    classId: rate.class_id,
    sessionFee: Number(rate.session_fee),
  }))
  const classTuitionPaidByClass = new Map<string, number>()
  for (const rate of classTuitionRates) {
    const amountPaid = paymentEntries
      .filter((entry) => entry.class_tuition_rate_id === rate.id && entry.entry_type === 'TUITION_PAYMENT' && !entry.archived_at)
      .reduce((sum, entry) => sum + Number(entry.amount), 0)
    classTuitionPaidByClass.set(rate.class_id, amountPaid)
  }
  const membershipIsEffective = (membership: MonthlySummaryMembership, date: string) =>
    (membership.status === undefined || membership.status === 'ACTIVE' || Boolean(membership.end_date))
      && membership.start_date <= date && (!membership.end_date || membership.end_date >= date)
  const activeStudentMembership = (membership: MonthlySummaryMembership) =>
    (membership.status === undefined || membership.status === 'ACTIVE' || Boolean(membership.end_date))
      && one(membership.students)?.status === 'ACTIVE'
  const membershipIntervals = new Map<string, MonthlySummaryMembership[]>()
  for (const membership of memberships) {
    const key = `${membership.class_id}:${membership.student_id}`
    const intervals = membershipIntervals.get(key) ?? []
    intervals.push(membership)
    membershipIntervals.set(key, intervals)
  }
  const attendanceBySessionStudent = new Map<string, MonthlySummaryAttendance>()
  for (const row of rosterRows) {
    const attendance = attendanceRows(row.student_attendances).find((item) => item.status !== null)
    if (attendance) attendanceBySessionStudent.set(`${row.session_id}:${row.student_id}`, attendance)
  }
  const getQualifyingStudentSessions = (
    classId: string,
    studentId: string,
    periodSessions: readonly MonthlySummarySession[],
    periodRoster: readonly MonthlySummaryRosterRow[],
    qualifyingStatus: 'COMPLETED' | 'ANY_NOT_CANCELLED',
  ) => {
    const sessionByPeriodId = new Map(periodSessions.map((session) => [session.id, session]))
    const matchingMemberships = membershipIntervals.get(`${classId}:${studentId}`) ?? []
    const ids = new Set<string>()
    for (const row of periodRoster) {
      if (row.student_id !== studentId || ids.has(row.session_id)) continue
      const session = sessionByPeriodId.get(row.session_id)
      if (!session || session.class_id !== classId || session.status === 'CANCELLED') continue
      if (qualifyingStatus === 'COMPLETED' && session.status !== 'COMPLETED') continue
      const businessDate = getBusinessDateKey(session.scheduled_start_at)
      if (matchingMemberships.some((interval) => membershipIsEffective(interval, businessDate))) ids.add(session.id)
    }
    return ids
  }
  const buildServiceAuditRows = (
    classId: string,
    studentId: string,
    periodSessions: readonly MonthlySummarySession[],
    periodRoster: readonly MonthlySummaryRosterRow[],
    qualifyingStatus: 'COMPLETED' | 'ANY_NOT_CANCELLED',
  ): MonthlyTuitionAuditSession[] => {
    const rosterSessionIds = new Set(periodRoster
      .filter((row) => row.student_id === studentId)
      .map((row) => row.session_id))
    const matchingMemberships = membershipIntervals.get(`${classId}:${studentId}`) ?? []
    return periodSessions
      .filter((session) => session.class_id === classId)
      .map((session) => {
        const inRoster = rosterSessionIds.has(session.id)
        const businessDate = getBusinessDateKey(session.scheduled_start_at)
        const effective = matchingMemberships.some((interval) => membershipIsEffective(interval, businessDate))
        let reason: MonthlyTuitionAuditReason = 'ELIGIBLE'
        if (session.status === 'CANCELLED') reason = 'SESSION_CANCELLED'
        else if (qualifyingStatus === 'COMPLETED' && session.status !== 'COMPLETED') reason = 'SESSION_NOT_COMPLETED'
        else if (!inRoster) reason = 'NOT_IN_ROSTER'
        else if (!effective) reason = 'MEMBERSHIP_NOT_EFFECTIVE'
        return {
          sessionId: session.id,
          scheduledStartAt: session.scheduled_start_at,
          status: session.status,
          attendanceStatus: attendanceBySessionStudent.get(`${session.id}:${studentId}`)?.status ?? null,
          purpose: 'SERVICE',
          inRoster,
          membershipEffective: effective,
          decision: reason === 'ELIGIBLE' ? 'SERVICE_INCLUDED' : 'SERVICE_EXCLUDED',
          reason,
        }
      })
      .sort((left, right) => left.scheduledStartAt.localeCompare(right.scheduledStartAt) || left.sessionId.localeCompare(right.sessionId))
  }
  const buildMakeupAuditRows = (
    classId: string,
    studentId: string,
    makeupLimit: number,
  ): MonthlyTuitionAuditSession[] => {
    const rosterSessionIds = new Set(rosterRows
      .filter((row) => row.student_id === studentId)
      .map((row) => row.session_id))
    const matchingMemberships = membershipIntervals.get(`${classId}:${studentId}`) ?? []
    const candidates = sessions
      .filter((session) => session.class_id === classId)
      .map((session) => {
        const inRoster = rosterSessionIds.has(session.id)
        const businessDate = getBusinessDateKey(session.scheduled_start_at)
        const effective = matchingMemberships.some((interval) => membershipIsEffective(interval, businessDate))
        const attendanceStatus = attendanceBySessionStudent.get(`${session.id}:${studentId}`)?.status ?? null
        let reason: MonthlyTuitionAuditReason = 'ELIGIBLE'
        if (session.status === 'CANCELLED') reason = 'SESSION_CANCELLED'
        else if (session.status !== 'COMPLETED') reason = 'SESSION_NOT_COMPLETED'
        else if (!inRoster) reason = 'NOT_IN_ROSTER'
        else if (!effective) reason = 'MEMBERSHIP_NOT_EFFECTIVE'
        else if (attendanceStatus !== 'EXCUSED') reason = 'ATTENDANCE_NOT_EXCUSED'
        return {
          sessionId: session.id,
          scheduledStartAt: session.scheduled_start_at,
          status: session.status,
          attendanceStatus,
          purpose: 'MAKEUP' as const,
          inRoster,
          membershipEffective: effective,
          reason,
        }
      })
      .sort((left, right) => left.scheduledStartAt.localeCompare(right.scheduledStartAt) || left.sessionId.localeCompare(right.sessionId))
    let appliedCount = 0
    return candidates.map((candidate) => {
      if (candidate.reason !== 'ELIGIBLE') {
        return { ...candidate, decision: 'MAKEUP_EXCLUDED' as const }
      }
      if (appliedCount < makeupLimit) {
        appliedCount += 1
        return { ...candidate, decision: 'MAKEUP_APPLIED' as const }
      }
      return { ...candidate, decision: 'MAKEUP_EXCLUDED' as const, reason: 'MAKEUP_LIMIT_REACHED' as const }
    })
  }
  const eligibleCurrentSessions = usesClassSessionTuition
    ? sessions.filter((session) => session.status === 'COMPLETED')
    : sessions.filter((session) => session.status !== 'CANCELLED')
  const eligibleFutureSessions = tuitionNextSessions.filter((session) => session.status !== 'CANCELLED')
  const settingByClass = new Map(tuitionSettings.map((setting) => [setting.class_id, setting]))
  const tuitionClassIds = new Set<string>([
    ...memberships.map((membership) => membership.class_id),
    ...sessions.map((session) => session.class_id),
    ...tuitionNextSessions.map((session) => session.class_id),
    ...classTuitionRates.map((rate) => rate.class_id),
  ])
  const tuitionModeByClass = new Map([...tuitionClassIds].map((classId) => [
    classId,
    usesClassSessionTuition ? (settingByClass.get(classId)?.collection_mode ?? 'POSTPAID') : 'POSTPAID',
  ] as const))
  const tuitionEstimates: MonthlySummaryTuitionEstimate[] = []
  const tuitionAudit: MonthlyTuitionAuditStudent[] = []
  const studentFees = memberships
    .filter((membership) => activeStudentMembership(membership))
    .filter((membership, index, all) => all.findIndex((candidate) =>
      candidate.class_id === membership.class_id && candidate.student_id === membership.student_id) === index)
    .flatMap((membership) => {
      const classId = membership.class_id
      const studentId = membership.student_id
      const classInfo = classMeta.get(classId) ?? one(membership.classes) ?? { id: classId, code: null, name: 'Lớp chưa đặt tên' }
      const studentInfo = one(membership.students)
      const collectionMode = tuitionModeByClass.get(classId) ?? 'POSTPAID'
      const serviceMonthKey = collectionMode === 'PREPAID' ? nextMonthKey : monthKey
      const serviceStart = `${serviceMonthKey}-01`
      const serviceEnd = inclusiveMonthEnd(serviceMonthKey)
      if (!memberships.some((candidate) => candidate.class_id === classId && candidate.student_id === studentId
        && activeStudentMembership(candidate) && candidate.start_date <= serviceEnd
        && (!candidate.end_date || candidate.end_date >= serviceStart))) return []

      const isPrepaid = usesClassSessionTuition && collectionMode === 'PREPAID'
      const serviceSessions = isPrepaid ? eligibleFutureSessions : eligibleCurrentSessions
      const serviceRoster = isPrepaid ? tuitionNextRosterRows : rosterRows
      const sessionStatus = isPrepaid ? 'ANY_NOT_CANCELLED' as const : usesClassSessionTuition ? 'COMPLETED' as const : 'ANY_NOT_CANCELLED' as const
      const studentSessionIds = getQualifyingStudentSessions(classId, studentId, serviceSessions, serviceRoster, sessionStatus)
      const forecastSessions = usesClassSessionTuition && !isPrepaid
        ? sessions.filter((session) => session.status !== 'CANCELLED')
        : serviceSessions
      const forecastRoster = isPrepaid ? tuitionNextRosterRows : rosterRows
      const forecastSessionIds = usesClassSessionTuition && !isPrepaid
        ? getQualifyingStudentSessions(classId, studentId, forecastSessions, forecastRoster, 'ANY_NOT_CANCELLED')
        : studentSessionIds
      if (studentSessionIds.size === 0 && forecastSessionIds.size === 0) return []
      const discountPercent = usesClassSessionTuition
        ? (discountByStudentKey.get(`${classId}:${studentId}`) ?? 0)
        : 0
      let makeupSessionCount = 0
      if (isPrepaid) {
        const excusedSessionIds = new Set<string>()
        for (const row of rosterRows) {
          if (row.student_id !== studentId || excusedSessionIds.has(row.session_id)) continue
          const session = sessionById.get(row.session_id)
          if (!session || session.class_id !== classId || session.status !== 'COMPLETED') continue
          if (attendanceBySessionStudent.get(`${session.id}:${studentId}`)?.status !== 'EXCUSED') continue
          const businessDate = getBusinessDateKey(session.scheduled_start_at)
          if ((membershipIntervals.get(`${classId}:${studentId}`) ?? []).some((interval) => membershipIsEffective(interval, businessDate))) {
            excusedSessionIds.add(session.id)
          }
        }
        makeupSessionCount = Math.min(studentSessionIds.size, excusedSessionIds.size)
      }
      const billableSessionCount = Math.max(0, studentSessionIds.size - makeupSessionCount)
      const monthlyRate = usesClassSessionTuition ? undefined : studentRateByKey.get(`${classId}:${studentId}`)
      const classTuitionRate = usesClassSessionTuition ? classTuitionRateByClass.get(classId) : undefined
      const monthlyFee = monthlyRate ? Number(monthlyRate.monthly_fee) : null
      const sessionFee = classTuitionRate ? Number(classTuitionRate.session_fee) : null
      const forecastBillableSessionCount = Math.max(0, forecastSessionIds.size - makeupSessionCount)
      const forecastAmount = usesClassSessionTuition
        ? sessionFee === null
          ? null
          : calculateDiscountedSessionTuition(sessionFee, forecastBillableSessionCount, discountPercent)
        : monthlyFee === null
          ? null
          : (() => {
              const classSessions = sessions.filter((session) => session.class_id === classId && session.status !== 'CANCELLED')
              return classSessions.length ? Math.round(monthlyFee * forecastSessionIds.size / classSessions.length) : 0
            })()
      const amountDue = usesClassSessionTuition
        ? sessionFee === null
          ? null
          : calculateDiscountedSessionTuition(sessionFee, billableSessionCount, discountPercent)
        : monthlyFee === null
          ? null
          : (() => {
              const classSessions = sessions.filter((session) => session.class_id === classId && session.status !== 'CANCELLED')
              const eligibleCount = getQualifyingStudentSessions(classId, studentId, classSessions, rosterRows, 'ANY_NOT_CANCELLED').size
              return classSessions.length ? Math.round(monthlyFee * eligibleCount / classSessions.length) : 0
            })()
      const rateId = usesClassSessionTuition ? classTuitionRate?.id ?? null : monthlyRate?.id ?? null
      const amountPaid = countPayments(paymentEntries, rateId, 'TUITION', usesClassSessionTuition ? 'CLASS_SESSION' : 'MONTHLY', studentId)
      const scheduleConfirmed = !isPrepaid || Boolean(settingByClass.get(classId)?.schedule_confirmed_at)
      const isProvisional = isPrepaid && !scheduleConfirmed
      const totalSessionCount = new Set(serviceSessions.filter((session) => session.class_id === classId).map((session) => session.id)).size
      const forecastTotalSessionCount = new Set(forecastSessions.filter((session) => session.class_id === classId).map((session) => session.id)).size
      if (forecastSessionIds.size > 0) {
        tuitionEstimates.push({
          billingModel: usesClassSessionTuition ? 'CLASS_SESSION' : 'MONTHLY',
          collectionMode,
          serviceMonthKey,
          isProvisional,
          scheduleConfirmed,
          classId,
          classCode: classInfo.code,
          className: classInfo.name,
          studentId,
          studentCode: studentInfo?.student_code ?? null,
          studentName: studentInfo?.full_name ?? 'Học sinh',
          monthlyFee,
          sessionFee,
          discountPercent,
          eligibleSessionCount: forecastSessionIds.size,
          billableSessionCount: forecastBillableSessionCount,
          makeupSessionCount,
          totalSessionCount: forecastTotalSessionCount,
          amount: forecastAmount,
        })
      }
      if (studentSessionIds.size === 0) return []
      const monthlyFeeRow: MonthlySummaryStudentFee = {
        billingModel: usesClassSessionTuition ? 'CLASS_SESSION' : 'MONTHLY',
        collectionMode,
        serviceMonthKey,
        isProvisional,
        rateId,
        classId,
        classCode: classInfo.code,
        className: classInfo.name,
        studentId,
        studentCode: studentInfo?.student_code ?? null,
        studentName: studentInfo?.full_name ?? 'Học sinh',
        monthlyFee,
        sessionFee,
        discountPercent,
        eligibleSessionCount: studentSessionIds.size,
        billableSessionCount,
        makeupSessionCount,
        totalSessionCount,
        amountDue,
        amountPaid,
        balance: amountDue === null || isProvisional ? null : Math.max(0, amountDue - amountPaid),
      }
      if (includeTuitionAudit) {
        const serviceAuditSource = isPrepaid ? tuitionNextSessions : sessions
        const serviceAuditRows = buildServiceAuditRows(
          classId,
          studentId,
          serviceAuditSource,
          serviceRoster,
          sessionStatus,
        )
        const makeupAuditRows = isPrepaid ? buildMakeupAuditRows(classId, studentId, makeupSessionCount) : []
        tuitionAudit.push({ ...monthlyFeeRow, sessions: [...serviceAuditRows, ...makeupAuditRows] })
      }
      return [{
        ...monthlyFeeRow,
      }]
    })
    .sort((left, right) => `${left.classCode ?? ''}:${left.studentName}`.localeCompare(`${right.classCode ?? ''}:${right.studentName}`, 'vi'))
  tuitionEstimates.sort((left, right) => `${left.classCode ?? ''}:${left.studentName}`.localeCompare(`${right.classCode ?? ''}:${right.studentName}`, 'vi'))

  const tuitionClasses = [...tuitionClassIds].map((classId) => {
    const setting = settingByClass.get(classId)
    const collectionMode = tuitionModeByClass.get(classId) ?? 'POSTPAID'
    const serviceMonthKey = collectionMode === 'PREPAID' ? nextMonthKey : monthKey
    const serviceStart = `${serviceMonthKey}-01`
    const serviceEnd = inclusiveMonthEnd(serviceMonthKey)
    const activeStudentCount = new Set(memberships.filter((membership) => membership.class_id === classId
      && activeStudentMembership(membership) && membership.start_date <= serviceEnd
      && (!membership.end_date || membership.end_date >= serviceStart)).map((membership) => membership.student_id)).size
    const rows = studentFees.filter((row) => row.classId === classId)
    const isPrepaid = usesClassSessionTuition && collectionMode === 'PREPAID'
    const confirmed = !isPrepaid || Boolean(setting?.schedule_confirmed_at)
    const sessionFee = classTuitionRateByClass.has(classId) ? Number(classTuitionRateByClass.get(classId)!.session_fee) : null
    return {
      id: classId,
      code: rows[0]?.classCode ?? classMeta.get(classId)?.code ?? null,
      name: rows[0]?.className ?? classMeta.get(classId)?.name ?? 'Lớp chưa đặt tên',
      collectionMode,
      serviceMonthKey,
      activeStudentCount,
      sessionFee,
      sessionCount: new Set((isPrepaid ? eligibleFutureSessions : eligibleCurrentSessions)
        .filter((session) => session.class_id === classId).map((session) => session.id)).size,
      scheduleConfirmed: confirmed,
      scheduleConfirmedAt: setting?.schedule_confirmed_at ?? null,
      provisionalAmount: isPrepaid && !confirmed ? rows.reduce((sum, row) => sum + (row.amountDue ?? 0), 0) : 0,
      amountDue: confirmed ? rows.reduce((sum, row) => sum + (row.amountDue ?? 0), 0) : 0,
      amountPaid: usesClassSessionTuition
        ? classTuitionPaidByClass.get(classId) ?? 0
        : rows.reduce((sum, row) => sum + row.amountPaid, 0),
      balance: confirmed
        ? Math.max(0, rows.reduce((sum, row) => sum + (row.amountDue ?? 0), 0)
          - (usesClassSessionTuition ? classTuitionPaidByClass.get(classId) ?? 0 : rows.reduce((sum, row) => sum + row.amountPaid, 0)))
        : 0,
    }
  }).sort((left, right) => (left.code ?? left.name).localeCompare(right.code ?? right.name, 'vi'))

  const staffPairAssignments = new Map<string, { classId: string; staffId: string; staff: MonthlySummaryStaffInfo | null; assignedSessions: Set<string>; completedSessions: Set<string> }>()
  const staffSessions: MonthlySummaryStaffSession[] = []
  for (const assignment of staffAssignments) {
    const session = sessionById.get(assignment.session_id)
    if (!session || session.status === 'CANCELLED') continue
    const classInfo = one(session.classes) ?? classMeta.get(session.class_id) ?? { id: session.class_id, code: null, name: 'Lớp chưa đặt tên' }
    const staffInfo = one(assignment.staff)
    staffSessions.push({
      sessionId: session.id,
      classId: session.class_id,
      classCode: classInfo.code,
      className: classInfo.name,
      status: session.status,
      scheduledStartAt: session.scheduled_start_at,
      scheduledEndAt: session.scheduled_end_at ?? null,
      staffId: assignment.staff_id,
      staffCode: staffInfo?.staff_code ?? null,
      staffName: staffInfo?.full_name ?? 'Nhân sự',
      assignmentRole: assignment.assignment_role ?? null,
    })
    const key = `${session.class_id}:${assignment.staff_id}`
    const pair = staffPairAssignments.get(key) ?? {
      classId: session.class_id,
      staffId: assignment.staff_id,
      staff: one(assignment.staff),
      assignedSessions: new Set<string>(),
      completedSessions: new Set<string>(),
    }
    pair.assignedSessions.add(session.id)
    if (session.status === 'COMPLETED') pair.completedSessions.add(session.id)
    staffPairAssignments.set(key, pair)
  }
  const staffRateByKey = new Map(staffRates.map((rate) => [`${rate.class_id}:${rate.staff_id}`, rate]))
  const staffPays: MonthlySummaryStaffPay[] = [...staffPairAssignments.values()]
    .map((pair) => {
      const classInfo = classMeta.get(pair.classId) ?? { id: pair.classId, code: null, name: 'Lớp chưa đặt tên' }
      const rate = staffRateByKey.get(`${pair.classId}:${pair.staffId}`)
      const sessionFee = rate ? Number(rate.session_fee) : null
      const amountDue = sessionFee === null ? null : sessionFee * pair.completedSessions.size
      const amountPaid = countPayments(paymentEntries, rate?.id ?? null, 'STAFF')
      return {
        rateId: rate?.id ?? null,
        classId: pair.classId,
        classCode: classInfo.code,
        className: classInfo.name,
        staffId: pair.staffId,
        staffCode: pair.staff?.staff_code ?? null,
        staffName: pair.staff?.full_name ?? 'Nhân sự',
        sessionCount: pair.completedSessions.size,
        forecastSessionCount: pair.assignedSessions.size,
        sessionFee,
        amountDue,
        forecastAmount: sessionFee === null ? null : sessionFee * pair.assignedSessions.size,
        amountPaid,
        balance: amountDue === null ? null : Math.max(0, amountDue - amountPaid),
      }
    })
    .sort((left, right) => `${left.classCode ?? ''}:${left.staffName}`.localeCompare(`${right.classCode ?? ''}:${right.staffName}`, 'vi'))

  const activeMonthEntries = monthEntries.filter((entry) => !entry.archived_at)
  const incomeTotal = activeMonthEntries.filter((entry) => entry.direction === 'INCOME').reduce((sum, entry) => sum + Number(entry.amount), 0)
  const expenseTotal = activeMonthEntries.filter((entry) => entry.direction === 'EXPENSE').reduce((sum, entry) => sum + Number(entry.amount), 0)
  const rateDenominator = attendanceCounts.PRESENT + attendanceCounts.LATE + attendanceCounts.ABSENT
  const rateNumerator = attendanceCounts.PRESENT + attendanceCounts.LATE
  return {
    monthKey,
    sessionCounts,
    plannedClassCount: plannedClassIds.size,
    plannedStudentCount: plannedStudentIds.size,
    completedClassCount: completedClassIds.size,
    attendedStudentCount: attendedStudentIds.size,
    attendanceCounts,
    attendanceRosterCount,
    attendanceRecordedCount,
    attendanceCoverageRate: attendanceRosterCount ? attendanceRecordedCount / attendanceRosterCount : null,
    attendanceRate: rateDenominator ? rateNumerator / rateDenominator : null,
    classes,
    students,
    classTuitionRates: summaryClassTuitionRates,
    tuitionClasses,
    studentFees,
    ...(includeTuitionAudit ? { tuitionAudit: tuitionAudit.sort((left, right) =>
      `${left.classCode ?? ''}:${left.studentName}`.localeCompare(`${right.classCode ?? ''}:${right.studentName}`, 'vi')) } : {}),
    tuitionEstimates,
    staffPays,
    staffSessions: staffSessions.sort((left, right) => left.scheduledStartAt.localeCompare(right.scheduledStartAt)
      || left.className.localeCompare(right.className, 'vi')
      || left.staffName.localeCompare(right.staffName, 'vi')),
    financeEntries: [...activeMonthEntries].sort((left, right) => right.transaction_date.localeCompare(left.transaction_date)),
    incomeTotal,
    expenseTotal,
    financeBalance: incomeTotal - expenseTotal,
    tuitionDueTotal: studentFees.reduce((sum, row) => sum + (!row.isProvisional ? row.amountDue ?? 0 : 0), 0),
    tuitionPaidTotal: usesClassSessionTuition
      ? tuitionClasses.reduce((sum, row) => sum + row.amountPaid, 0)
      : studentFees.reduce((sum, row) => sum + row.amountPaid, 0),
    staffDueTotal: staffPays.reduce((sum, row) => sum + (row.amountDue ?? 0), 0),
    staffPaidTotal: staffPays.reduce((sum, row) => sum + row.amountPaid, 0),
  }
}

export interface MonthlyExpenseCategorySummary {
  category: string
  amount: number
  share: number
}

export function summarizeMonthlyExpenses(entries: readonly MonthlyFinanceEntry[]): MonthlyExpenseCategorySummary[] {
  const totals = new Map<string, number>()
  for (const entry of entries) {
    if (entry.archived_at || entry.direction !== 'EXPENSE') continue
    const category = entry.category.trim() || 'Chưa phân loại'
    totals.set(category, (totals.get(category) ?? 0) + Number(entry.amount))
  }
  const total = [...totals.values()].reduce((sum, amount) => sum + amount, 0)
  return [...totals.entries()]
    .map(([category, amount]) => ({ category, amount, share: total > 0 ? amount / total : 0 }))
    .sort((left, right) => right.amount - left.amount || left.category.localeCompare(right.category, 'vi'))
}

export interface MonthlySummaryFinancialEstimate {
  tuitionRows: MonthlySummaryTuitionEstimate[]
  staffRows: MonthlySummaryStaffPay[]
  otherIncomeEntries: MonthlyFinanceEntry[]
  otherExpenseEntries: MonthlyFinanceEntry[]
  tuitionTotal: number
  provisionalTuitionTotal: number
  missingTuitionRateCount: number
  unconfirmedPrepaidClassCount: number
  staffTotal: number
  missingStaffRateCount: number
  otherIncomeTotal: number
  otherExpenseTotal: number
  incomeTotal: number
  expenseTotal: number
  netTotal: number | null
  isComplete: boolean
  expenseBreakdown: MonthlyExpenseCategorySummary[]
}

export function summarizeMonthlyFinancialEstimate(summary: Pick<MonthlySummary, 'tuitionEstimates' | 'staffPays' | 'financeEntries'>): MonthlySummaryFinancialEstimate {
  const tuitionRows = summary.tuitionEstimates
  const staffRows = summary.staffPays.filter((row) => row.forecastSessionCount > 0)
  const otherEntries = summary.financeEntries.filter((entry) => !entry.archived_at && entry.entry_type === 'MANUAL')
  const otherIncomeEntries = otherEntries.filter((entry) => entry.direction === 'INCOME')
  const otherExpenseEntries = otherEntries.filter((entry) => entry.direction === 'EXPENSE')
  const missingTuitionRateCount = tuitionRows.filter((row) => row.amount === null).length
  const unconfirmedPrepaidClassCount = new Set(tuitionRows
    .filter((row) => row.isProvisional)
    .map((row) => row.classId)).size
  const missingStaffRateCount = staffRows.filter((row) => row.forecastAmount === null).length
  const tuitionTotal = tuitionRows
    .filter((row) => !row.isProvisional && row.amount !== null)
    .reduce((total, row) => total + (row.amount ?? 0), 0)
  const provisionalTuitionTotal = tuitionRows
    .filter((row) => row.isProvisional && row.amount !== null)
    .reduce((total, row) => total + (row.amount ?? 0), 0)
  const staffTotal = staffRows.reduce((total, row) => total + (row.forecastAmount ?? 0), 0)
  const otherIncomeTotal = otherIncomeEntries.reduce((total, entry) => total + Number(entry.amount), 0)
  const otherExpenseTotal = otherExpenseEntries.reduce((total, entry) => total + Number(entry.amount), 0)
  const expenseTotals = new Map<string, number>()
  if (staffTotal > 0) expenseTotals.set('Lương dự kiến', staffTotal)
  for (const entry of otherExpenseEntries) {
    const category = entry.category.trim() || 'Chưa phân loại'
    expenseTotals.set(category, (expenseTotals.get(category) ?? 0) + Number(entry.amount))
  }
  const knownExpenseTotal = [...expenseTotals.values()].reduce((total, amount) => total + amount, 0)
  const expenseBreakdown = [...expenseTotals.entries()]
    .map(([category, amount]) => ({ category, amount, share: knownExpenseTotal > 0 ? amount / knownExpenseTotal : 0 }))
    .sort((left, right) => right.amount - left.amount || left.category.localeCompare(right.category, 'vi'))
  const isComplete = missingTuitionRateCount === 0
    && unconfirmedPrepaidClassCount === 0
    && missingStaffRateCount === 0
  const incomeTotal = tuitionTotal + otherIncomeTotal
  const expenseTotal = staffTotal + otherExpenseTotal
  return {
    tuitionRows,
    staffRows,
    otherIncomeEntries,
    otherExpenseEntries,
    tuitionTotal,
    provisionalTuitionTotal,
    missingTuitionRateCount,
    unconfirmedPrepaidClassCount,
    staffTotal,
    missingStaffRateCount,
    otherIncomeTotal,
    otherExpenseTotal,
    incomeTotal,
    expenseTotal,
    netTotal: isComplete ? incomeTotal - expenseTotal : null,
    isComplete,
    expenseBreakdown,
  }
}
