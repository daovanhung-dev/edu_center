import { supabase } from './supabase'
import { invokeFunction } from './edge-functions'
import type { AttendanceHistoryRow, ClassDetailRow, ClassMembershipDetailRow, ClassScheduleRow, ParentFeedbackListRow, ParentFeedbackRow, RoomRental, SessionRow, StudentCurrentClass, StudentCurrentClassSummary, StudentHistoryRow, TimesheetRow } from '@/shared/types/domain'
import { buildMonthlySummary, getMonthlySummaryMonthBounds } from '@/shared/utils/monthly-summary'
import type {
  MonthlyFinanceEntry,
  MonthlySummary,
  MonthlySummaryClassTuitionRate,
  MonthlySummaryMembership,
  MonthlySummaryRosterRow,
  MonthlySummarySession,
  MonthlySummaryStaffAssignment,
  MonthlySummaryStaffRate,
  MonthlySummaryStudentRate,
  MonthlySummaryStudentTuitionAdjustment,
  MonthlySummaryStudentTuitionDiscount,
  MonthlySummaryTimesheet,
  MonthlySummaryTuitionClassSetting,
} from '@/shared/utils/monthly-summary'

async function unwrap<T>(request: PromiseLike<{ data: T | null; error: Error | null }>): Promise<T> {
  const { data, error } = await request
  if (error) throw error
  return data as T
}

function oneRelation<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] || null
  return value || null
}

function todayInVietnam(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
}

function isEffectiveMembership(row: any, today: string): boolean {
  return row.status === 'ACTIVE' && typeof row.start_date === 'string' && row.start_date <= today &&
    (!row.end_date || row.end_date >= today)
}

async function getCurrentMembershipRows(studentIds: string[], columns: string[], today: string): Promise<any[]> {
  const uniqueStudentIds = [...new Set(studentIds)].filter(Boolean)
  const pages: any[][] = []
  for (let offset = 0; offset < uniqueStudentIds.length; offset += 200) {
    const studentIdPage = uniqueStudentIds.slice(offset, offset + 200)
    const rows = await unwrap<any[]>(supabase.from('class_memberships')
      .select(columns.join(','))
      .in('student_id', studentIdPage)
      .eq('status', 'ACTIVE')
      .lte('start_date', today)
      .or(`end_date.is.null,end_date.gte.${today}`)
      .order('start_date')
      .order('created_at'))
    pages.push(rows.filter((row) => studentIdPage.includes(row.student_id) && isEffectiveMembership(row, today)))
  }
  return pages.flat()
}

export function getStudents(search = '') {
  let query = supabase.from('students').select('*').order('full_name')
  if (search.trim()) query = query.or(`full_name.ilike.%${search.trim()}%,student_code.ilike.%${search.trim()}%`)
  return unwrap(query)
}

export async function getStudentIntakeDuplicateIdentities() {
  const pageSize = 1000
  const students: Array<{ id: string; student_code: string | null; full_name: string; phone: string | null }> = []
  for (let offset = 0; ; offset += pageSize) {
    const page = await unwrap<Array<{ id: string; student_code: string | null; full_name: string; phone: string | null }>>(
      supabase.from('students').select('id,student_code,full_name,phone').order('id').range(offset, offset + pageSize - 1),
    )
    students.push(...page)
    if (page.length < pageSize) return students
  }
}

export function getStudent(studentId: string) {
  return unwrap(supabase.from('students').select('*').eq('id', studentId).maybeSingle())
}

export function getStaff(search = '') {
  let query = supabase.from('staff').select('*').eq('staff_type', 'TEACHER').order('full_name')
  if (search.trim()) query = query.or(`full_name.ilike.%${search.trim()}%,staff_code.ilike.%${search.trim()}%`)
  return unwrap(query)
}

export function getClasses() {
  return unwrap(supabase.from('classes').select('id,code,name,subject_id,grade_id,max_students,capacity_policy,status,subjects(name),grades(name)').order('name'))
}

export function getSubjects() {
  return unwrap(supabase.from('subjects').select('id,code,name,status').order('name'))
}

export function getGrades() {
  return unwrap(supabase.from('grades').select('id,code,name,status').order('name'))
}

export async function getClassDetail(classId: string): Promise<ClassDetailRow | null> {
  const row = await unwrap<any>(supabase.from('classes').select('id,code,name,subject_id,grade_id,max_students,capacity_policy,status,subjects(name),grades(name)').eq('id', classId).maybeSingle())
  return row ? { ...row, subjects: oneRelation(row.subjects), grades: oneRelation(row.grades) } as ClassDetailRow : null
}

export async function getClassActiveMemberships(classId: string): Promise<ClassMembershipDetailRow[]> {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
  const rows = await unwrap<any[]>(supabase.from('class_memberships').select('id,class_id,student_id,start_date,end_date,status,students(id,student_code,full_name,phone,email,address,parent_name,parent_phone,status)').eq('class_id', classId).eq('status', 'ACTIVE').or(`end_date.is.null,end_date.gte.${today}`).order('start_date').order('created_at'))
  return rows.map((row) => ({ ...row, students: oneRelation(row.students) }) as ClassMembershipDetailRow)
}

export async function getClassMembershipsForSessionDate(classId: string, sessionDate: string): Promise<ClassMembershipDetailRow[]> {
  const rows = await unwrap<any[]>(supabase.from('class_memberships')
    .select('id,class_id,student_id,start_date,end_date,status,students(id,student_code,full_name,status)')
    .eq('class_id', classId)
    .eq('status', 'ACTIVE')
    .lte('start_date', sessionDate)
    .or(`end_date.is.null,end_date.gte.${sessionDate}`)
    .order('start_date')
    .order('created_at'))

  const studentsById = new Map<string, ClassMembershipDetailRow>()
  for (const row of rows) {
    const student = oneRelation<any>(row.students)
    if (!student || student.status !== 'ACTIVE' || row.start_date > sessionDate || (row.end_date && row.end_date < sessionDate)) continue
    if (!studentsById.has(student.id)) {
      studentsById.set(student.id, {
        ...row,
        students: { id: student.id, student_code: student.student_code, full_name: student.full_name, status: student.status },
      } as ClassMembershipDetailRow)
    }
  }
  return [...studentsById.values()].sort((a, b) => (a.students?.full_name || '').localeCompare(b.students?.full_name || '', 'vi'))
}

export interface ClassRosterExportStudent {
  id: string
  student_code: string | null
  full_name: string
  phone: string | null
  parent_name: string | null
  status: string
  created_at: string | null
}

export async function getClassRosterForExport(classId: string): Promise<ClassRosterExportStudent[]> {
  const today = todayInVietnam()
  const rows = await unwrap<any[]>(supabase.from('class_memberships')
    .select('class_id,student_id,start_date,end_date,status,students(id,student_code,full_name,phone,parent_name,status,created_at)')
    .eq('class_id', classId)
    .eq('status', 'ACTIVE')
    .lte('start_date', today)
    .or(`end_date.is.null,end_date.gte.${today}`)
    .order('start_date')
    .order('created_at'))

  const studentsById = new Map<string, ClassRosterExportStudent>()
  for (const row of rows) {
    if (row.class_id !== classId || row.status !== 'ACTIVE' || row.start_date > today || (row.end_date && row.end_date < today)) continue
    const student = oneRelation<any>(row.students)
    if (!student || studentsById.has(student.id)) continue
    studentsById.set(student.id, {
      id: student.id,
      student_code: student.student_code ?? null,
      full_name: student.full_name,
      phone: student.phone ?? null,
      parent_name: student.parent_name ?? null,
      status: student.status,
      created_at: student.created_at ?? null,
    })
  }

  return [...studentsById.values()].sort((a, b) => a.full_name.localeCompare(b.full_name, 'vi'))
}

export async function getStudentsCurrentClassSummaries(studentIds: string[]): Promise<Record<string, StudentCurrentClassSummary[]>> {
  const today = todayInVietnam()
  const studentIdsUnique = [...new Set(studentIds)].filter(Boolean)
  const result: Record<string, StudentCurrentClassSummary[]> = Object.fromEntries(studentIdsUnique.map((id) => [id, []]))
  if (!studentIdsUnique.length) return result

  const rows = await getCurrentMembershipRows(studentIdsUnique, [
    'student_id',
    'class_id',
    'start_date',
    'end_date',
    'status',
    'classes(id,code,name)',
  ], today)
  const classesByStudent = new Map<string, Map<string, StudentCurrentClassSummary>>()
  for (const row of rows) {
    const classRow = oneRelation<any>(row.classes)
    if (!classRow || !studentIdsUnique.includes(row.student_id)) continue
    const classesById = classesByStudent.get(row.student_id) || new Map<string, StudentCurrentClassSummary>()
    classesById.set(classRow.id, { id: classRow.id, code: classRow.code, name: classRow.name })
    classesByStudent.set(row.student_id, classesById)
  }

  for (const [studentId, classesById] of classesByStudent) {
    result[studentId] = [...classesById.values()].sort((left, right) =>
      left.code.localeCompare(right.code, 'vi') || left.name.localeCompare(right.name, 'vi'))
  }
  return result
}

export async function getStudentCurrentClasses(studentId: string): Promise<StudentCurrentClass[]> {
  const today = todayInVietnam()
  const rows = await getCurrentMembershipRows([studentId], [
    'id',
    'student_id',
    'class_id',
    'start_date',
    'end_date',
    'status',
    'classes(id,code,name,status,subjects(name),grades(name))',
  ], today)

  const membershipsByClass = new Map<string, { membership_id: string; start_date: string; classRow: any }>()
  for (const row of rows) {
    const classRow = oneRelation<any>(row.classes)
    if (!classRow) continue
    const current = membershipsByClass.get(classRow.id)
    if (!current || row.start_date >= current.start_date) {
      membershipsByClass.set(classRow.id, { membership_id: row.id, start_date: row.start_date, classRow })
    }
  }

  const memberships = [...membershipsByClass.values()]
  if (!memberships.length) return []

  const classIds = memberships.map(({ classRow }) => classRow.id)
  const scheduleRows = await unwrap<any[]>(supabase.from('class_schedules')
    .select('id,class_id,day_of_week,start_time,end_time,room,status,reviewed_at,class_schedule_staff(staff_id,staff(id,staff_code,full_name))')
    .in('class_id', classIds)
    .eq('status', 'ACTIVE')
    .order('day_of_week')
    .order('start_time'))
  const schedulesByClass = new Map<string, ClassScheduleRow[]>()
  for (const row of scheduleRows) {
    if (row.status !== 'ACTIVE' || !classIds.includes(row.class_id)) continue
    const schedule: ClassScheduleRow = {
      ...row,
      class_schedule_staff: (row.class_schedule_staff || []).map((assignment: any) => ({
        ...assignment,
        staff: oneRelation(assignment.staff),
      })),
    }
    schedulesByClass.set(row.class_id, [...(schedulesByClass.get(row.class_id) || []), schedule])
  }

  return memberships.map(({ membership_id, start_date, classRow }) => ({
    id: classRow.id,
    code: classRow.code,
    name: classRow.name,
    membership_id,
    start_date,
    status: classRow.status,
    subject_name: oneRelation<any>(classRow.subjects)?.name || null,
    grade_name: oneRelation<any>(classRow.grades)?.name || null,
    schedules: schedulesByClass.get(classRow.id) || [],
  })).sort((left, right) => left.code.localeCompare(right.code, 'vi') || left.name.localeCompare(right.name, 'vi'))
}

export async function getClassActiveRosterSize(classId: string): Promise<number> {
  const today = todayInVietnam()
  const rows = await unwrap<Array<{ id: string }>>(supabase.from('class_memberships').select('id').eq('class_id', classId).eq('status', 'ACTIVE').lte('start_date', today).or(`end_date.is.null,end_date.gte.${today}`).limit(1))
  return rows.length
}

export async function getClassSchedules(classId: string): Promise<ClassScheduleRow[]> {
  const rows = await unwrap<any[]>(supabase.from('class_schedules').select('id,class_id,day_of_week,start_time,end_time,room,status,reviewed_at,class_schedule_staff(staff_id,staff(id,staff_code,full_name))').eq('class_id', classId).order('day_of_week').order('start_time'))
  return rows.map((row) => ({ ...row, class_schedule_staff: (row.class_schedule_staff || []).map((item: any) => ({ ...item, staff: oneRelation(item.staff) })) })) as ClassScheduleRow[]
}

export async function getClassSchedulesForClasses(classIds: string[]): Promise<ClassScheduleRow[]> {
  if (!classIds.length) return []
  const rows = await unwrap<any[]>(supabase.from('class_schedules')
    .select('id,class_id,day_of_week,start_time,end_time,room,status,reviewed_at,class_schedule_staff(staff_id,staff(id,staff_code,full_name))')
    .in('class_id', [...new Set(classIds)])
    .eq('status', 'ACTIVE')
    .not('reviewed_at', 'is', null)
    .order('day_of_week')
    .order('start_time'))
  return rows.map((row) => ({
    ...row,
    class_schedule_staff: (row.class_schedule_staff || []).map((item: any) => ({ ...item, staff: oneRelation(item.staff) })),
  })) as ClassScheduleRow[]
}

interface SessionStaffTimesheetEligibilityRow {
  session_id: string
  staff_id: string
  timesheet_eligible: boolean | null
}

export type SessionStudentAttendanceRelationShape = 'object' | 'array' | 'empty'

export interface SessionStudentQueryRow {
  id: string
  student_id: string
  assessment_snapshot?: Record<string, unknown> | null
  has_financial_snapshot?: boolean
  students?: { student_code?: string | null; full_name?: string | null } | null
  student_attendances: Array<Record<string, unknown>>
  attendance_relation_shape: SessionStudentAttendanceRelationShape
}

export interface SessionRosterProtectionResult {
  session_id: string
  students: Array<{ student_id: string; has_financial_snapshot: boolean }>
}

export async function getMySessions(): Promise<SessionRow[]> {
  const sessions = await unwrap<SessionRow[]>(supabase.from('sessions')
    .select('id,class_id,recurrence_schedule_id,recurrence_occurrence_date,scheduled_start_at,scheduled_end_at,status,session_note,lesson_youtube_url,room,schedule_override,classes(id,code,name,subjects(name),grades(name)),class_schedules(room),session_students(student_id,students(id,student_code,full_name)),session_staff(staff_id,assignment_role,staff!session_staff_staff_id_fkey(id,staff_code,full_name))')
    .order('scheduled_start_at', { ascending: false }))
  if (!sessions.length) return sessions

  const eligibilityRows = await invokeFunction<
    { operation: 'read_eligibility'; session_ids: string[] },
    SessionStaffTimesheetEligibilityRow[]
  >('admin-session-teachers', {
    operation: 'read_eligibility',
    session_ids: sessions.map((session) => session.id),
  })
  if (!eligibilityRows.length) return sessions

  const eligibilityByAssignment = new Map(
    eligibilityRows.map((row) => [`${row.session_id}:${row.staff_id}`, row.timesheet_eligible]),
  )
  return sessions.map((session) => ({
    ...session,
    session_staff: session.session_staff?.map((assignment) => {
      const key = `${session.id}:${assignment.staff_id}`
      return eligibilityByAssignment.has(key)
        ? { ...assignment, timesheet_eligible: eligibilityByAssignment.get(key) ?? null }
        : assignment
    }),
  }))
}

export async function getSessionsForMonth(monthStart: string): Promise<SessionRow[]> {
  if (!/^\d{4}-\d{2}-01$/.test(monthStart)) {
    throw new RangeError(`Invalid month start: ${monthStart}`)
  }
  const monthKey = monthStart.slice(0, 7)
  const { startInclusive, endExclusive } = getMonthlySummaryMonthBounds(monthKey)
  return loadPages<SessionRow>((from, to) => supabase.from('sessions')
    .select('id,class_id,recurrence_schedule_id,recurrence_occurrence_date,scheduled_start_at,scheduled_end_at,status,session_note,lesson_youtube_url,room,schedule_override,classes(id,code,name,subjects(name),grades(name)),class_schedules(room),session_students(student_id,students(id,student_code,full_name)),session_staff(staff_id,assignment_role,staff!session_staff_staff_id_fkey(id,staff_code,full_name))')
    .gte('scheduled_start_at', startInclusive)
    .lt('scheduled_start_at', endExclusive)
    .order('scheduled_start_at')
    .order('id')
    .range(from, to), 500)
}

type MonthlyActivitySource = {
  sessions: MonthlySummarySession[]
  memberships: MonthlySummaryMembership[]
  startInclusive: string
  endExclusive: string
  monthStart: string
  nextMonth: string
  year: number
  month: number
  usesClassSessionTuition: boolean
}

async function loadPages<T>(
  queryForPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: Error | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const rows: T[] = []
  for (let offset = 0; ; offset += pageSize) {
    const page = await unwrap<T[]>(queryForPage(offset, offset + pageSize - 1))
    rows.push(...page)
    if (page.length < pageSize) return rows
  }
}

async function loadMonthlyActivity(monthKey: string): Promise<MonthlyActivitySource> {
  const { startInclusive, endExclusive } = getMonthlySummaryMonthBounds(monthKey)
  const [year, month] = monthKey.split('-').map(Number)
  const monthStart = `${monthKey}-01`
  const nextMonth = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10)
  const twoMonthsAfter = new Date(Date.UTC(year, month + 1, 1)).toISOString().slice(0, 10)
  const [sessions, memberships] = await Promise.all([
    loadPages<MonthlySummarySession>((from, to) => supabase.from('sessions')
      .select('id,class_id,status,scheduled_start_at,scheduled_end_at,classes(id,code,name)')
      .gte('scheduled_start_at', startInclusive)
      .lt('scheduled_start_at', endExclusive)
      .order('scheduled_start_at')
      .order('id')
      .range(from, to), 500),
    loadPages<MonthlySummaryMembership>((from, to) => supabase.from('class_memberships')
      .select('class_id,student_id,start_date,end_date,status,students(id,student_code,full_name,status),classes(id,code,name)')
      .lt('start_date', twoMonthsAfter)
      .or(`end_date.is.null,end_date.gte.${monthStart}`)
      .order('class_id')
      .order('student_id')
      .order('start_date')
      .range(from, to)),
  ])
  return {
    sessions, memberships, startInclusive, endExclusive, monthStart, nextMonth, year, month,
    usesClassSessionTuition: monthKey >= '2026-11',
  }
}

async function loadTuitionNextMonthSessions(monthKey: string): Promise<MonthlySummarySession[]> {
  if (monthKey < '2026-11') return []
  const [year, month] = monthKey.split('-').map(Number)
  const serviceMonth = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7)
  const bounds = getMonthlySummaryMonthBounds(serviceMonth)
  return loadPages<MonthlySummarySession>((from, to) => supabase.from('sessions')
    .select('id,class_id,status,scheduled_start_at,classes(id,code,name)')
    .gte('scheduled_start_at', bounds.startInclusive)
    .lt('scheduled_start_at', bounds.endExclusive)
    .order('scheduled_start_at')
    .order('id')
    .range(from, to), 500)
}

async function loadMonthlyRoster(
  sessions: readonly MonthlySummarySession[],
  includeLearningDetails = true,
): Promise<MonthlySummaryRosterRow[]> {
  const sessionIds = sessions.filter((session) => session.status !== 'CANCELLED').map((session) => session.id)
  const rosterRows: MonthlySummaryRosterRow[] = []
  const columns = includeLearningDetails
    ? 'session_id,student_id,students(id,student_code,full_name),student_attendances(id,status,homework_score)'
    : 'session_id,student_id'
  for (let sessionOffset = 0; sessionOffset < sessionIds.length; sessionOffset += 100) {
    const sessionIdPage = sessionIds.slice(sessionOffset, sessionOffset + 100)
    for (let rowOffset = 0; ; rowOffset += 1000) {
      const page = await unwrap<MonthlySummaryRosterRow[]>(supabase.from('session_students')
        .select(columns)
        .in('session_id', sessionIdPage)
        .order('session_id')
        .order('student_id')
        .range(rowOffset, rowOffset + 999))
      rosterRows.push(...page)
      if (page.length < 1000) break
    }
  }
  return rosterRows
}

type MonthlyFinanceSource = {
  staffAssignments: MonthlySummaryStaffAssignment[]
  timesheets: MonthlySummaryTimesheet[]
  studentRates: MonthlySummaryStudentRate[]
  staffRates: MonthlySummaryStaffRate[]
  classTuitionRates: MonthlySummaryClassTuitionRate[]
  studentTuitionDiscounts: MonthlySummaryStudentTuitionDiscount[]
  tuitionAdjustments: MonthlySummaryStudentTuitionAdjustment[]
  tuitionSettings: MonthlySummaryTuitionClassSetting[]
  paymentEntries: MonthlyFinanceEntry[]
  monthEntries: MonthlyFinanceEntry[]
}

async function loadMonthlyFinance(source: MonthlyActivitySource): Promise<MonthlyFinanceSource> {
  const { sessions, monthStart, nextMonth, year, month, usesClassSessionTuition } = source
  const sessionIds = sessions.filter((session) => session.status !== 'CANCELLED').map((session) => session.id)
  const staffAssignments: MonthlySummaryStaffAssignment[] = []
  const timesheets: MonthlySummaryTimesheet[] = []
  for (let sessionOffset = 0; sessionOffset < sessionIds.length; sessionOffset += 100) {
    const sessionPage = sessionIds.slice(sessionOffset, sessionOffset + 100)
    const page = await unwrap<MonthlySummaryStaffAssignment[]>(supabase.from('session_staff')
      .select('session_id,staff_id,assignment_role,staff!session_staff_staff_id_fkey(id,staff_code,full_name)')
      .in('session_id', sessionPage)
      .order('session_id')
      .order('staff_id'))
    staffAssignments.push(...page)

    const timesheetPage = await loadPages<MonthlySummaryTimesheet>((from, to) => supabase.from('timesheets')
      .select('session_id,staff_id,status')
      .in('session_id', sessionPage)
      .order('session_id')
      .order('staff_id')
      .range(from, to))
    timesheets.push(...timesheetPage)
  }

  const [studentRates, staffRates, classTuitionRates, studentTuitionDiscounts, tuitionSettings, tuitionAdjustments] = await Promise.all([
    loadPages<MonthlySummaryStudentRate>((from, to) => supabase.from('monthly_finance_student_rates')
      .select('id,class_id,student_id,monthly_fee').eq('year', year).eq('month', month)
      .order('class_id').order('student_id').range(from, to)),
    loadPages<MonthlySummaryStaffRate>((from, to) => supabase.from('monthly_finance_staff_rates')
      .select('id,class_id,staff_id,session_fee').eq('year', year).eq('month', month)
      .order('class_id').order('staff_id').range(from, to)),
    usesClassSessionTuition
      ? loadPages<MonthlySummaryClassTuitionRate>((from, to) => supabase.from('monthly_finance_tuition_class_rates')
        .select('id,class_id,session_fee').eq('year', year).eq('month', month).order('class_id').range(from, to))
      : Promise.resolve([] as MonthlySummaryClassTuitionRate[]),
    usesClassSessionTuition
      ? loadPages<MonthlySummaryStudentTuitionDiscount>((from, to) => supabase.from('monthly_finance_tuition_student_discounts')
        .select('class_id,student_id,discount_percent').eq('year', year).eq('month', month)
        .order('class_id').order('student_id').range(from, to))
      : Promise.resolve([] as MonthlySummaryStudentTuitionDiscount[]),
    usesClassSessionTuition
      ? loadPages<MonthlySummaryTuitionClassSetting>((from, to) => supabase.from('monthly_finance_tuition_class_settings')
        .select('class_id,collection_mode,schedule_confirmed_at').eq('year', year).eq('month', month)
        .order('class_id').range(from, to))
      : Promise.resolve([] as MonthlySummaryTuitionClassSetting[]),
    loadPages<MonthlySummaryStudentTuitionAdjustment>((from, to) => supabase.from('monthly_finance_tuition_student_adjustments')
      .select('class_id,student_id,adjustment_amount,reason').eq('year', year).eq('month', month)
      .order('class_id').order('student_id').range(from, to)),
  ])

  const financeColumns = 'id,direction,entry_type,category,amount,transaction_date,payment_method,description,class_id,student_id,staff_id,student_rate_id,class_tuition_rate_id,staff_rate_id,archived_at,classes(id,code,name),students(id,student_code,full_name),staff(id,staff_code,full_name)'
  const monthEntries = await loadPages<MonthlyFinanceEntry>((from, to) => supabase.from('monthly_finance_entries')
    .select(financeColumns).gte('transaction_date', monthStart).lt('transaction_date', nextMonth).is('archived_at', null)
    .order('transaction_date', { ascending: false }).order('id', { ascending: false }).range(from, to))
  const paymentEntries: MonthlyFinanceEntry[] = [...monthEntries]
  const collectPayments = async (column: 'student_rate_id' | 'class_tuition_rate_id' | 'staff_rate_id', ids: string[]) => {
    const uniqueIds = [...new Set(ids)].filter(Boolean)
    for (let idOffset = 0; idOffset < uniqueIds.length; idOffset += 100) {
      const idPage = uniqueIds.slice(idOffset, idOffset + 100)
      const rows = await loadPages<MonthlyFinanceEntry>((from, to) => supabase.from('monthly_finance_entries')
        .select(financeColumns).in(column, idPage).is('archived_at', null)
        .order('transaction_date').order('id').range(from, to))
      paymentEntries.push(...rows)
    }
  }
  await Promise.all([
    collectPayments('student_rate_id', studentRates.map((row) => row.id)),
    collectPayments('class_tuition_rate_id', classTuitionRates.map((row) => row.id)),
    collectPayments('staff_rate_id', staffRates.map((row) => row.id)),
  ])
  return {
    staffAssignments, timesheets, studentRates, staffRates, classTuitionRates, studentTuitionDiscounts, tuitionAdjustments, tuitionSettings,
    paymentEntries: [...new Map(paymentEntries.map((entry) => [entry.id, entry])).values()], monthEntries,
  }
}

function buildFinanceSummary(
  monthKey: string,
  source: MonthlyActivitySource,
  rosterRows: MonthlySummaryRosterRow[],
  finance: MonthlyFinanceSource,
  tuitionNextSessions: MonthlySummarySession[] = [],
  tuitionNextRosterRows: MonthlySummaryRosterRow[] = [],
): MonthlySummary {
  return buildMonthlySummary(
    monthKey, source.sessions, rosterRows, source.memberships, finance.staffAssignments, finance.studentRates,
    finance.staffRates, finance.paymentEntries, finance.monthEntries, finance.classTuitionRates,
    finance.studentTuitionDiscounts,
    tuitionNextSessions, tuitionNextRosterRows, finance.tuitionSettings, finance.timesheets, finance.tuitionAdjustments,
  )
}

export async function getMonthlyLearningSummary(monthKey: string): Promise<MonthlySummary> {
  const source = await loadMonthlyActivity(monthKey)
  const rosterRows = await loadMonthlyRoster(source.sessions)
  return buildMonthlySummary(monthKey, source.sessions, rosterRows, source.memberships)
}

async function loadMonthlyFinanceSummary(monthKey: string): Promise<MonthlySummary> {
  const source = await loadMonthlyActivity(monthKey)
  const [rosterRows, finance, tuitionNextSessions] = await Promise.all([
    loadMonthlyRoster(source.sessions), loadMonthlyFinance(source), loadTuitionNextMonthSessions(monthKey),
  ])
  const tuitionNextRosterRows = await loadMonthlyRoster(tuitionNextSessions, false)
  return buildFinanceSummary(monthKey, source, rosterRows, finance, tuitionNextSessions, tuitionNextRosterRows)
}

export async function getMonthlyFinanceSummary(monthKey: string): Promise<MonthlySummary> {
  return loadMonthlyFinanceSummary(monthKey)
}

export async function getMonthlySummary(monthKey: string): Promise<MonthlySummary> {
  const source = await loadMonthlyActivity(monthKey)
  const [rosterRows, finance, tuitionNextSessions] = await Promise.all([
    loadMonthlyRoster(source.sessions), loadMonthlyFinance(source), loadTuitionNextMonthSessions(monthKey),
  ])
  const tuitionNextRosterRows = await loadMonthlyRoster(tuitionNextSessions, false)
  return buildMonthlySummary(
    monthKey, source.sessions, rosterRows, source.memberships, finance.staffAssignments,
    finance.studentRates, finance.staffRates, finance.paymentEntries, finance.monthEntries,
    finance.classTuitionRates, finance.studentTuitionDiscounts,
    tuitionNextSessions, tuitionNextRosterRows, finance.tuitionSettings, finance.timesheets, finance.tuitionAdjustments,
  )
}

export async function getRoomRentals(from?: string, to?: string): Promise<RoomRental[]> {
  let query = supabase.from('room_rentals')
    .select('id,staff_id,room,starts_at,ends_at,status,cancelled_at,staff(id,staff_code,full_name)')
    .order('starts_at', { ascending: true })
  if (from) query = query.gte('starts_at', from)
  if (to) query = query.lt('starts_at', to)
  const rows = await unwrap<any[]>(query)
  return rows.map((row) => ({ ...row, staff: oneRelation(row.staff) }) as RoomRental)
}

export async function getParentFeedbackList(offset = 0, limit = 21): Promise<ParentFeedbackListRow[]> {
  const start = Math.max(0, Math.floor(offset))
  const pageSize = Math.min(101, Math.max(1, Math.floor(limit)))
  return unwrap<ParentFeedbackListRow[]>(supabase.from('parent_feedback')
    .select('id,parent_name,student_name,class_name,created_at')
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(start, start + pageSize - 1))
}

export async function getParentFeedbackDetail(id: string): Promise<ParentFeedbackRow | null> {
  return unwrap<ParentFeedbackRow | null>(supabase.from('parent_feedback')
    .select('id,parent_name,student_name,class_name,feedback,created_at')
    .eq('id', id)
    .maybeSingle())
}

async function loadTimesheets(): Promise<TimesheetRow[]> {
  const rows = await unwrap<any[]>(supabase.from('timesheets')
    .select('id,session_id,staff_id,status,submitted_at,approved_at,approved_by,rejection_reason,revoked_at,revoked_by,revoked_reason,notes,sessions(id,class_id,scheduled_start_at,scheduled_end_at,status,classes(id,name)),staff(id,staff_code,full_name)')
    .order('submitted_at', { ascending: false }))
  return rows.map((row) => {
    const session = oneRelation(row.sessions)
    return {
      ...row,
      sessions: session ? { ...session, classes: oneRelation(session.classes) } : null,
      staff: oneRelation(row.staff),
    } as TimesheetRow
  })
}

export function getMyTimesheets() {
  return loadTimesheets()
}

export function getTimesheets() {
  return loadTimesheets()
}

export async function getMyStaff() {
  const { data: sessionData, error } = await supabase.auth.getSession()
  if (error) throw error
  if (!sessionData.session?.user) return null
  return unwrap(supabase.from('staff').select('id,user_id,staff_type,staff_code,full_name,phone,email,address,status').eq('user_id', sessionData.session.user.id).maybeSingle())
}

export async function getMyStudent() {
  const { data: sessionData, error } = await supabase.auth.getSession()
  if (error) throw error
  if (!sessionData.session?.user) return null
  return unwrap(supabase.from('students').select('id,user_id,student_code,full_name,phone,email,address,parent_name,parent_phone,status').eq('user_id', sessionData.session.user.id).maybeSingle())
}

export async function getSessionStudents(sessionId: string): Promise<SessionStudentQueryRow[]> {
  const rows = await unwrap<any[]>(supabase.from('session_students')
    .select('id,student_id,assessment_snapshot,students(student_code,full_name),student_attendances(id,status,late_minutes,absence_reason,homework_score,homework_note,understanding_score,attitude_score,positive_feedback_count,positive_feedback_raw,comment,updated_at)')
    .eq('session_id', sessionId)
    .order('created_at'))

  return rows.map((row) => {
    const relation = row.student_attendances
    const relationShape: SessionStudentAttendanceRelationShape = relation == null
      ? 'empty'
      : Array.isArray(relation)
        ? relation.length ? 'array' : 'empty'
        : 'object'

    return {
      ...row,
      student_attendances: relation == null ? [] : Array.isArray(relation) ? relation : [relation],
      attendance_relation_shape: relationShape,
    } as SessionStudentQueryRow
  })
}

export function getSessionRosterProtection(
  sessionId: string,
  studentIds: string[],
): Promise<SessionRosterProtectionResult> {
  return invokeFunction<
    { operation: 'read_protection'; session_id: string; student_ids: string[] },
    SessionRosterProtectionResult
  >('admin-session-roster', {
    operation: 'read_protection',
    session_id: sessionId,
    student_ids: studentIds,
  })
}

export interface SessionAttendanceSummary {
  roster_count: number
  attendance_count: number
}

export async function getSessionAttendanceSummaries(sessionIds: string[]): Promise<Record<string, SessionAttendanceSummary>> {
  const uniqueSessionIds = [...new Set(sessionIds)].filter(Boolean)
  const summaries: Record<string, SessionAttendanceSummary> = Object.fromEntries(
    uniqueSessionIds.map((sessionId) => [sessionId, { roster_count: 0, attendance_count: 0 }]),
  )
  if (!uniqueSessionIds.length) return summaries

  const sessionPageSize = 100
  const rowPageSize = 1000
  for (let sessionOffset = 0; sessionOffset < uniqueSessionIds.length; sessionOffset += sessionPageSize) {
    const sessionIdPage = uniqueSessionIds.slice(sessionOffset, sessionOffset + sessionPageSize)
    for (let rowOffset = 0; ; rowOffset += rowPageSize) {
      const rows = await unwrap<any[]>(supabase.from('session_students')
        .select('session_id,student_id,student_attendances(id)')
        .in('session_id', sessionIdPage)
        .order('session_id')
        .order('student_id')
        .range(rowOffset, rowOffset + rowPageSize - 1))

      for (const row of rows) {
        const summary = summaries[row.session_id]
        if (!summary) continue
        summary.roster_count += 1
        const attendance = row.student_attendances
        if (Array.isArray(attendance) ? attendance.length > 0 : attendance !== null && typeof attendance === 'object') {
          summary.attendance_count += 1
        }
      }
      if (rows.length < rowPageSize) break
    }
  }

  return summaries
}

export function getMyAttendance(studentId?: string) {
  let query = supabase.from('student_attendances').select('id,student_id,status,late_minutes,absence_reason,homework_score,homework_note,understanding_score,attitude_score,positive_feedback_count,positive_feedback_raw,comment,updated_at,students(id,student_code,full_name),sessions(id,class_id,scheduled_start_at,scheduled_end_at,status,session_note,classes(code,name),session_staff(staff_id,staff!session_staff_staff_id_fkey(id,full_name)))').order('updated_at', { ascending: false })
  if (studentId) query = query.eq('student_id', studentId)
  return unwrap<AttendanceHistoryRow[]>(query)
}

export async function getStudentHistory(studentId: string): Promise<StudentHistoryRow[]> {
  const sessions = await unwrap<any[]>(supabase.from('sessions').select('id,class_id,scheduled_start_at,scheduled_end_at,status,session_note,classes(code,name),session_students!inner(student_id),session_staff(staff!session_staff_staff_id_fkey(full_name))').eq('session_students.student_id', studentId).order('scheduled_start_at', { ascending: false }))
  if (!sessions.length) return []
  const attendances = await getMyAttendance(studentId)
  const attendanceBySession = new Map(attendances.map((row) => [row.sessions?.id, row]))
  return sessions.map((row) => ({
    id: row.id,
    class_id: row.class_id,
    scheduled_start_at: row.scheduled_start_at,
    scheduled_end_at: row.scheduled_end_at,
    status: row.status,
    session_note: row.session_note,
    classes: oneRelation(row.classes),
    attendance: attendanceBySession.get(row.id) || null,
    teachers: (row.session_staff || []).map((item: any) => oneRelation(item.staff)?.full_name).filter(Boolean),
  }))
}
