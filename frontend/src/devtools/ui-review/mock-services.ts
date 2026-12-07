import { reviewState } from './review-state'
import { buildMonthlySummary, getMonthlySummaryMonthBounds } from '@/shared/utils/monthly-summary'

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
const dayOffset = (days: number) => {
  const date = new Date(`${today}T12:00:00+07:00`)
  date.setDate(date.getDate() + days)
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(date)
}
const at = (days: number, time: string) => `${dayOffset(days)}T${time}:00+07:00`

export const students = [
  { id: 'qa-student-1', user_id: 'qa-user-1', student_code: 'QA-S-001', full_name: 'QA- Nguyễn Minh An', phone: '0900000001', email: 'qa.an@example.test', parent_name: 'QA- Nguyễn Thu Hà', parent_phone: '0900000011', address: 'QA- Quận Hải Châu', status: 'ACTIVE', created_at: at(-35, '08:00') },
  { id: 'qa-student-2', user_id: 'qa-user-2', student_code: 'QA-S-002', full_name: 'QA- Trần Gia Linh', phone: '0900000002', email: 'qa.linh@example.test', parent_name: 'QA- Trần Minh Đức', parent_phone: '0900000022', address: 'QA- Quận Thanh Khê', status: 'ACTIVE', created_at: at(-20, '09:30') },
  { id: 'qa-student-3', user_id: 'qa-user-3', student_code: 'QA-S-003', full_name: 'QA- Lê Hoàng Nam', phone: '0900000003', email: null, parent_name: 'QA- Lê Thị Lan', parent_phone: '0900000033', address: 'QA- Quận Sơn Trà', status: 'LOCKED', created_at: at(-8, '14:15') },
  { id: 'qa-student-4', user_id: 'qa-user-4', student_code: 'QA-S-004', full_name: 'QA- Phan Bảo Ngọc', phone: null, email: null, parent_name: null, parent_phone: null, address: null, status: 'ACTIVE', created_at: at(0, '09:00') },
]

export const teachers = [
  { id: 'qa-teacher-1', user_id: 'qa-teacher-user-1', staff_code: 'QA-T-001', full_name: 'QA- Phạm Thu Trang', staff_type: 'TEACHER', phone: '0910000001', email: 'qa.trang@example.test', address: 'QA- Đà Nẵng', notes: 'QA- Giáo viên phụ trách Toán tư duy.', status: 'ACTIVE', created_at: at(-120, '08:30'), updated_at: at(-4, '16:15') },
  { id: 'qa-teacher-2', user_id: 'qa-teacher-user-2', staff_code: 'QA-T-002', full_name: 'QA- Võ Quốc Bảo', staff_type: 'TEACHER', phone: '0910000002', email: 'qa.bao@example.test', address: 'QA- Đà Nẵng', notes: 'QA- Giáo viên phụ trách Tiếng Anh.', status: 'ACTIVE', created_at: at(-90, '09:00'), updated_at: at(-2, '11:45') },
]

export const subjects = [{ id: 'qa-subject-1', name: 'QA- Toán' }, { id: 'qa-subject-2', name: 'QA- Tiếng Anh' }]
export const grades = [{ id: 'qa-grade-1', name: 'QA- Lớp 5' }, { id: 'qa-grade-2', name: 'QA- Lớp 8' }]

export const classes: any[] = [
  { id: 'qa-class-1', code: 'QA-MATH-05', name: 'QA- Toán tư duy 5A', subject_id: 'qa-subject-1', grade_id: 'qa-grade-1', max_students: 12, capacity_policy: 'WARNING', status: 'ACTIVE', subjects: subjects[0], grades: grades[0] },
  { id: 'qa-class-2', code: 'QA-ENG-08', name: 'QA- Tiếng Anh 8B', subject_id: 'qa-subject-2', grade_id: 'qa-grade-2', max_students: null, capacity_policy: 'UNLIMITED', status: 'ACTIVE', subjects: subjects[1], grades: grades[1] },
]

export const memberships: any[] = [
  { id: 'qa-membership-1', class_id: 'qa-class-1', student_id: 'qa-student-1', start_date: dayOffset(-55), end_date: null, status: 'ACTIVE', students: students[0] },
  { id: 'qa-membership-2', class_id: 'qa-class-1', student_id: 'qa-student-2', start_date: dayOffset(-25), end_date: null, status: 'ACTIVE', students: students[1] },
  { id: 'qa-membership-3', class_id: 'qa-class-1', student_id: 'qa-student-4', start_date: today, end_date: null, status: 'ACTIVE', students: students[3] },
  { id: 'qa-membership-4', class_id: 'qa-class-2', student_id: 'qa-student-1', start_date: dayOffset(-4), end_date: null, status: 'ACTIVE', students: students[0] },
  { id: 'qa-membership-5', class_id: 'qa-class-2', student_id: 'qa-student-3', start_date: dayOffset(-10), end_date: null, status: 'ACTIVE', students: students[2] },
]

export const schedules: any[] = [
  { id: 'qa-schedule-1', class_id: 'qa-class-1', day_of_week: new Date(`${today}T12:00:00Z`).getUTCDay() || 7, start_time: '17:30:00', end_time: '19:00:00', room: 'QA-A1', status: 'ACTIVE', reviewed_at: at(-15, '10:00'), class_schedule_staff: [{ staff_id: 'qa-teacher-1', staff: teachers[0] }] },
]
const monthScheduleTemplates = new Map<string, any[]>()
const monthlyStudentRateOverrides = new Map<string, number>()
const monthlyClassTuitionRateOverrides = new Map<string, number>()
const monthlyStudentDiscountOverrides = new Map<string, number>()
const monthlyTuitionAdjustmentOverrides = new Map<string, { adjustment_amount: number; reason: string }>()
const monthlyTuitionModeOverrides = new Map<string, 'POSTPAID' | 'PREPAID'>()
const monthlyScheduleConfirmations = new Set<string>()
const monthlyStaffRateOverrides = new Map<string, number>()
const monthlyFinanceEntryOverrides = new Map<string, any[]>()

export const sessions: any[] = [
  { id: 'qa-session-1', class_id: 'qa-class-1', recurrence_schedule_id: 'qa-schedule-1', manual_schedule: false, scheduled_start_at: at(1, '17:30'), scheduled_end_at: at(1, '19:00'), status: 'SCHEDULED', room: 'QA-A1', session_note: null, classes: classes[0], class_schedules: schedules[0], session_staff: [{ staff_id: 'qa-teacher-1', assignment_role: 'TEACHER', staff: teachers[0] }], session_students: memberships.filter((item) => item.class_id === 'qa-class-1' && item.student_id !== 'qa-student-4').map((item) => ({ student_id: item.student_id })) },
  { id: 'qa-session-2', class_id: 'qa-class-1', recurrence_schedule_id: 'qa-schedule-1', manual_schedule: false, scheduled_start_at: at(0, '10:00'), scheduled_end_at: at(0, '11:30'), status: 'IN_PROGRESS', room: 'QA-A1', session_note: 'Phân số và bài tập ứng dụng.', classes: classes[0], class_schedules: schedules[0], session_staff: [{ staff_id: 'qa-teacher-1', assignment_role: 'TEACHER', staff: teachers[0] }], session_students: memberships.filter((item) => item.class_id === 'qa-class-1').map((item) => ({ student_id: item.student_id })) },
  { id: 'qa-session-3', class_id: 'qa-class-2', scheduled_start_at: at(-1, '15:00'), scheduled_end_at: at(-1, '16:30'), status: 'COMPLETED', room: 'QA-B2', session_note: 'Ôn tập từ vựng.', lesson_youtube_url: 'https://youtu.be/dQw4w9WgXcQ', classes: classes[1], class_schedules: null, session_staff: [{ staff_id: 'qa-teacher-2', assignment_role: 'TEACHER', staff: teachers[1] }], session_students: [] },
  { id: 'qa-session-4', class_id: 'qa-class-1', recurrence_schedule_id: 'qa-schedule-1', manual_schedule: false, scheduled_start_at: at(-3, '17:30'), scheduled_end_at: at(-3, '19:00'), status: 'COMPLETED', room: 'QA-A1', session_note: 'Phép chia và luyện tập.', classes: classes[0], class_schedules: schedules[0], session_staff: [{ staff_id: 'qa-teacher-1', assignment_role: 'TEACHER', timesheet_eligible: false, staff: teachers[0] }], session_students: [{ student_id: 'qa-student-1' }, { student_id: 'qa-student-2' }] },
  { id: 'qa-session-5', class_id: 'qa-class-2', recurrence_schedule_id: null, manual_schedule: true, scheduled_start_at: at(3, '15:00'), scheduled_end_at: at(3, '16:30'), status: 'SCHEDULED', room: 'QA-B2', session_note: null, classes: classes[1], class_schedules: null, session_staff: [{ staff_id: 'qa-teacher-2', assignment_role: 'TEACHER', staff: teachers[1] }], session_students: [] },
  { id: 'qa-session-6', class_id: 'qa-class-2', recurrence_schedule_id: null, manual_schedule: true, scheduled_start_at: at(-2, '15:00'), scheduled_end_at: at(-2, '16:30'), status: 'CANCELLED', room: 'QA-B2', session_note: null, classes: classes[1], class_schedules: null, session_staff: [], session_students: [] },
  { id: 'qa-session-7', class_id: 'qa-class-1', recurrence_schedule_id: 'qa-schedule-1', manual_schedule: false, scheduled_start_at: at(-2, '17:30'), scheduled_end_at: at(-2, '19:00'), status: 'COMPLETED', room: 'QA-A1', session_note: 'Buổi học QA để kiểm tra buổi được bù.', classes: classes[0], class_schedules: schedules[0], session_staff: [{ staff_id: 'qa-teacher-1', assignment_role: 'TEACHER', staff: teachers[0] }], session_students: [{ student_id: 'qa-student-2' }] },
]

export const roomRentals: any[] = [
  { id: 'qa-rental-1', staff_id: 'qa-teacher-2', room: 'QA-B2', starts_at: at(2, '17:30'), ends_at: at(2, '19:00'), status: 'BOOKED', cancelled_at: null, staff: teachers[1] },
]

export const attendance: any[] = [
  { id: 'qa-attendance-1', session_id: 'qa-session-4', student_id: 'qa-student-1', status: 'PRESENT', late_minutes: null, absence_reason: null, homework_score: 8.5, homework_note: 'Bài làm đầy đủ', understanding_score: 4, attitude_score: 5, positive_feedback_count: 1, positive_feedback_raw: 'Chủ động giải thích cách làm', comment: 'Tập trung tốt.', sessions: { ...sessions[3], classes: classes[0], session_staff: sessions[3].session_staff } },
  { id: 'qa-attendance-2', session_id: 'qa-session-4', student_id: 'qa-student-2', status: 'LATE', late_minutes: 5, absence_reason: null, homework_score: 9, homework_note: null, understanding_score: 5, attitude_score: 4, positive_feedback_count: 0, positive_feedback_raw: null, comment: 'Tiến bộ rõ.', sessions: { ...sessions[3], classes: classes[0], session_staff: sessions[3].session_staff } },
  { id: 'qa-attendance-3', session_id: 'qa-session-7', student_id: 'qa-student-2', status: 'EXCUSED', late_minutes: null, absence_reason: 'QA- Nghỉ có phép', homework_score: null, homework_note: null, understanding_score: null, attitude_score: null, positive_feedback_count: 0, positive_feedback_raw: null, comment: 'QA- Buổi được tính bù.', sessions: { ...sessions[6], classes: classes[0], session_staff: sessions[6].session_staff } },
]

export const timesheets: any[] = [
  { id: 'qa-timesheet-1', session_id: 'qa-session-4', staff_id: 'qa-teacher-1', status: 'REJECTED', submitted_at: at(-2, '09:15'), approved_at: null, approved_by: null, rejection_reason: 'Admin xác nhận buổi học không tính công.', notes: 'Đã dạy đủ thời lượng.', sessions: { ...sessions[3], classes: classes[0] }, staff: teachers[0] },
  { id: 'qa-timesheet-2', session_id: 'qa-session-3', staff_id: 'qa-teacher-2', status: 'APPROVED', submitted_at: at(-1, '18:00'), approved_at: at(-1, '18:30'), approved_by: 'qa-admin', rejection_reason: null, notes: null, sessions: { ...sessions[2], classes: classes[1] }, staff: teachers[1] },
]

export const parentFeedback: any[] = [
  { id: 'qa-parent-feedback-1', parent_name: 'QA- Nguyễn Thu Hà', student_name: 'QA- Nguyễn Minh An', class_name: 'QA- Toán tư duy 5A', created_at: at(-1, '18:20'), feedback: 'QA- Phụ huynh xin thêm bài luyện tập ngắn để học sinh ôn lại phân số tại nhà.' },
  { id: 'qa-parent-feedback-2', parent_name: 'QA- Trần Minh Đức', student_name: 'QA- Trần Gia Linh', class_name: 'QA- Tiếng Anh 8B', created_at: at(-3, '09:45'), feedback: 'QA- Cảm ơn thầy cô đã giúp con tự tin hơn khi nói tiếng Anh.' },
]

async function query<T>(value: T): Promise<T> {
  if (reviewState.mode === 'error') throw new Error('Lỗi mô phỏng QA. Hãy thử lại để kiểm tra trạng thái lỗi.')
  if (reviewState.mode === 'slow') await new Promise((resolve) => setTimeout(resolve, 1100))
  if (reviewState.mode === 'empty') return (Array.isArray(value) ? [] : typeof value === 'number' ? 0 : null) as T
  return structuredClone(value)
}

export function getStudents(search = '') {
  const term = search.trim().toLowerCase()
  return query(term ? students.filter((row) => `${row.full_name} ${row.student_code}`.toLowerCase().includes(term)) : students)
}
export function getStudentIntakeDuplicateIdentities() {
  return query(students.map(({ id, student_code, full_name, phone }) => ({ id, student_code, full_name, phone })))
}
export function getStudent(id: string) { return query(students.find((row) => row.id === id) || null) }
export function getStudentHistory() { return query(attendance.map((row) => ({ ...row, scheduled_start_at: row.sessions.scheduled_start_at, scheduled_end_at: row.sessions.scheduled_end_at, classes: row.sessions.classes, teachers: row.sessions.session_staff.map((item: any) => item.staff.full_name), status: row.sessions.status, session_note: row.sessions.session_note, attendance: row }))) }
export function getStudentsCurrentClassSummaries(studentIds: string[]) {
  const todayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
  const selectedIds = new Set(studentIds)
  const result: Record<string, Array<{ id: string; code: string; name: string }>> = Object.fromEntries(studentIds.map((id) => [id, []]))
  for (const membership of memberships) {
    if (!selectedIds.has(membership.student_id) || membership.status !== 'ACTIVE'
      || membership.start_date > todayKey || (membership.end_date && membership.end_date < todayKey)) continue
    const classRow = classes.find((row) => row.id === membership.class_id)
    if (!classRow || result[membership.student_id].some((row) => row.id === classRow.id)) continue
    result[membership.student_id].push({ id: classRow.id, code: classRow.code, name: classRow.name })
  }
  Object.values(result).forEach((classRows) => classRows.sort((left, right) => left.code.localeCompare(right.code, 'vi')))
  return query(result)
}
export function getStudentCurrentClasses(studentId: string) {
  const todayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
  const currentMemberships = memberships.filter((membership) => membership.student_id === studentId
    && membership.status === 'ACTIVE' && membership.start_date <= todayKey
    && (!membership.end_date || membership.end_date >= todayKey))
  const membershipByClass = new Map<string, any>()
  for (const membership of currentMemberships) {
    const previous = membershipByClass.get(membership.class_id)
    if (!previous || membership.start_date >= previous.start_date) membershipByClass.set(membership.class_id, membership)
  }
  const result = [...membershipByClass.values()].flatMap((membership) => {
    const classRow = classes.find((row) => row.id === membership.class_id)
    if (!classRow) return []
    return [{
      id: classRow.id,
      code: classRow.code,
      name: classRow.name,
      membership_id: membership.id,
      start_date: membership.start_date,
      status: classRow.status,
      subject_name: classRow.subjects?.name || null,
      grade_name: classRow.grades?.name || null,
      schedules: schedules.filter((schedule) => schedule.class_id === classRow.id && schedule.status === 'ACTIVE'),
    }]
  }).sort((left, right) => left.code.localeCompare(right.code, 'vi'))
  return query(result)
}
export function getStaff(search = '') { const term = search.trim().toLowerCase(); return query(term ? teachers.filter((row) => `${row.full_name} ${row.staff_code}`.toLowerCase().includes(term)) : teachers) }
export function getClasses() { return query(classes) }
export function getSubjects() { return query(subjects) }
export function getGrades() { return query(grades) }
export function getClassDetail(id: string) { return query(classes.find((row) => row.id === id) || null) }
export function getClassActiveMemberships(id: string) { return query(memberships.filter((row) => row.class_id === id && row.status === 'ACTIVE')) }
export async function updateClassMembershipStartDateAndSyncFutureRosters(input: { membership_id: string; start_date: string }) {
  const membership = memberships.find((row) => row.id === input.membership_id)
  if (!membership) throw new Error('MEMBERSHIP_NOT_FOUND')
  if (membership.end_date && input.start_date > membership.end_date) throw new Error('MEMBERSHIP_START_AFTER_END')
  const previousStartDate = membership.start_date
  if (membership.start_date === input.start_date) {
    return {
      membership_id: membership.id,
      previous_start_date: membership.start_date,
      start_date: membership.start_date,
      changed: false,
      sessions_updated: 0,
      students_added: 0,
      students_removed: 0,
      sessions_skipped_with_attendance: 0,
      roster_rows_retained_with_history: 0,
    }
  }

  const effectiveMemberships = memberships.map((row) => row.id === membership.id ? { ...row, start_date: input.start_date } : row)
  const futureSessions = sessions.filter((session) => session.class_id === membership.class_id
    && session.status === 'SCHEDULED'
    && new Date(session.scheduled_start_at).getTime() > Date.now()
    && !session.started_at && !session.ended_at)
  const plans = [] as Array<{ session: any; roster: any[]; added: number; removed: number; retained: number }>
  let studentsAdded = 0
  let studentsRemoved = 0
  let sessionsSkippedWithAttendance = 0
  let rosterRowsRetainedWithHistory = 0

  for (const session of futureSessions) {
    if (attendance.some((row) => row.session_id === session.id)) {
      sessionsSkippedWithAttendance += 1
      continue
    }
    const sessionDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(session.scheduled_start_at))
    const eligibleIds = new Set(effectiveMemberships.filter((row) => row.class_id === membership.class_id
      && row.status === 'ACTIVE'
      && row.start_date <= sessionDate
      && (!row.end_date || row.end_date >= sessionDate)
      && students.find((student) => student.id === row.student_id)?.status === 'ACTIVE')
      .map((row) => row.student_id))
    const existing = session.session_students || []
    const additions = [...eligibleIds].filter((studentId) => !existing.some((row: any) => row.student_id === studentId))

    for (const studentId of additions) {
      const overlapping = sessions.find((other) => other.id !== session.id
        && ['SCHEDULED', 'IN_PROGRESS'].includes(other.status)
        && other.scheduled_start_at < session.scheduled_end_at
        && other.scheduled_end_at > session.scheduled_start_at
        && (other.class_id === session.class_id
          || (other.session_students || []).some((row: any) => row.student_id === studentId)))
      if (overlapping) {
        const error = new Error('MEMBERSHIP_ROSTER_SYNC_CONFLICT') as Error & { details?: string }
        error.details = JSON.stringify({ session_id: session.id, session_date: sessionDate, reason: 'SCHEDULE_CONFLICT' })
        throw error
      }
      const sessionRoom = String(session.room || '').trim().toLowerCase()
      const roomConflict = sessions.find((other) => other.id !== session.id
        && ['SCHEDULED', 'IN_PROGRESS'].includes(other.status)
        && other.scheduled_start_at < session.scheduled_end_at
        && other.scheduled_end_at > session.scheduled_start_at
        && (!sessionRoom || !String(other.room || '').trim() || sessionRoom === String(other.room || '').trim().toLowerCase()))
      if (roomConflict) {
        const error = new Error('MEMBERSHIP_ROSTER_SYNC_CONFLICT') as Error & { details?: string }
        error.details = JSON.stringify({ session_id: session.id, session_date: sessionDate, reason: !sessionRoom || !String(roomConflict.room || '').trim() ? 'ROOM_REQUIRED_FOR_OVERLAP' : 'ROOM_ALREADY_BOOKED' })
        throw error
      }
    }

    const retainedRows = existing.filter((row: any) => !eligibleIds.has(row.student_id)
      && (row.assessment_snapshot && Object.keys(row.assessment_snapshot).length > 0
        || row.monthly_fee_snapshot != null
        || row.session_unit_value != null))
    const roster = [
      ...existing.filter((row: any) => eligibleIds.has(row.student_id)),
      ...retainedRows,
      ...additions.map((studentId) => ({ student_id: studentId })),
    ]
    const added = additions.length
    const actualRemoved = existing.filter((row: any) => !eligibleIds.has(row.student_id)
      && !retainedRows.includes(row)).length
    studentsAdded += added
    studentsRemoved += actualRemoved
    rosterRowsRetainedWithHistory += retainedRows.length
    plans.push({ session, roster, added, removed: actualRemoved, retained: retainedRows.length })
  }

  membership.start_date = input.start_date
  for (const plan of plans) {
    plan.session.session_students = plan.roster
  }
  return {
    membership_id: membership.id,
    previous_start_date: previousStartDate,
    start_date: input.start_date,
    changed: true,
    sessions_updated: plans.filter((plan) => plan.added > 0 || plan.removed > 0).length,
    students_added: studentsAdded,
    students_removed: studentsRemoved,
    sessions_skipped_with_attendance: sessionsSkippedWithAttendance,
    roster_rows_retained_with_history: rosterRowsRetainedWithHistory,
  }
}
export function getClassRosterForExport(classId: string) {
  const todayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
  const studentsById = new Map<string, any>()
  for (const membership of memberships) {
    if (membership.class_id !== classId || membership.status !== 'ACTIVE'
      || membership.start_date > todayKey || (membership.end_date && membership.end_date < todayKey)) continue
    const student = students.find((row) => row.id === membership.student_id)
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
  return query([...studentsById.values()].sort((left, right) => left.full_name.localeCompare(right.full_name, 'vi')))
}
export function getClassActiveRosterSize(id: string) { return query(memberships.filter((row) => row.class_id === id && row.status === 'ACTIVE').length) }
export function getClassMembershipsForSessionDate(classId: string, sessionDate: string) {
  return query(memberships.filter((row) => row.class_id === classId && row.status === 'ACTIVE'
    && row.start_date <= sessionDate && (!row.end_date || row.end_date >= sessionDate)
    && row.students?.status === 'ACTIVE'))
}
export function getClassSchedules(id: string) { return query(schedules.filter((row) => row.class_id === id)) }
export function getClassSchedulesForClasses(classIds: string[]) {
  return query(schedules.filter((row) => classIds.includes(row.class_id) && row.status === 'ACTIVE'))
}
export function getMySessions() { return query(sessions) }
export function getSessionsForMonth(monthStart: string) {
  const [year, month] = monthStart.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const monthDates = Array.from({ length: daysInMonth }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1, index + 1))
    return { key: date.toISOString().slice(0, 10), weekday: date.getUTCDay() || 7 }
  })
  const mondays = monthDates.filter((date) => date.weekday === 1)
  const tuesday = monthDates.find((date) => date.weekday === 2)
  const rows = [
    ...mondays.slice(0, 2).map((date, index) => ({
      id: `qa-copy-monday-${index + 1}`,
      class_id: 'qa-class-1',
      recurrence_schedule_id: null,
      recurrence_occurrence_date: null,
      scheduled_start_at: `${date.key}T17:30:00+07:00`,
      scheduled_end_at: `${date.key}T19:00:00+07:00`,
      status: 'COMPLETED',
      session_note: null,
      room: 'QA-A1',
      classes: classes[0],
      class_schedules: schedules[0],
      session_staff: [{ staff_id: 'qa-teacher-1', assignment_role: 'TEACHER', staff: teachers[0] }],
      session_students: [],
    })),
    ...(tuesday ? [{
      id: 'qa-copy-tuesday-once',
      class_id: 'qa-class-2',
      recurrence_schedule_id: null,
      recurrence_occurrence_date: null,
      scheduled_start_at: `${tuesday.key}T18:00:00+07:00`,
      scheduled_end_at: `${tuesday.key}T19:30:00+07:00`,
      status: 'COMPLETED',
      session_note: null,
      room: 'QA-B2',
      classes: classes[1],
      class_schedules: null,
      session_staff: [{ staff_id: 'qa-teacher-2', assignment_role: 'TEACHER', staff: teachers[1] }],
      session_students: [],
    }] : []),
    ...(mondays[2] ? [{
      id: 'qa-copy-cancelled-hidden',
      class_id: 'qa-class-1',
      recurrence_schedule_id: null,
      recurrence_occurrence_date: null,
      scheduled_start_at: `${mondays[2].key}T17:30:00+07:00`,
      scheduled_end_at: `${mondays[2].key}T19:00:00+07:00`,
      status: 'CANCELLED',
      session_note: null,
      room: 'QA-A1',
      classes: classes[0],
      class_schedules: schedules[0],
      session_staff: [{ staff_id: 'qa-teacher-1', assignment_role: 'TEACHER', staff: teachers[0] }],
      session_students: [],
    }] : []),
  ]
  return query(rows)
}
export async function getMonthlySummary(monthKey: string) {
  if (reviewState.mode === 'error') throw new Error('Lỗi mô phỏng QA. Hãy thử lại để kiểm tra trạng thái lỗi.')
  if (reviewState.mode === 'slow') await new Promise((resolve) => setTimeout(resolve, 1100))
  if (reviewState.mode === 'empty') return buildMonthlySummary(monthKey, [], [])

  const { startInclusive, endExclusive } = getMonthlySummaryMonthBounds(monthKey)
  const monthSessions = sessions.filter((session) => {
    const scheduledStart = Date.parse(session.scheduled_start_at)
    return scheduledStart >= Date.parse(startInclusive) && scheduledStart < Date.parse(endExclusive)
  })
  const serviceMonthKey = new Date(Date.UTC(Number(monthKey.slice(0, 4)), Number(monthKey.slice(5, 7)), 1)).toISOString().slice(0, 7)
  const serviceBounds = getMonthlySummaryMonthBounds(serviceMonthKey)
  const tuitionNextSessions = sessions.filter((session) => {
    const scheduledStart = Date.parse(session.scheduled_start_at)
    return scheduledStart >= Date.parse(serviceBounds.startInclusive) && scheduledStart < Date.parse(serviceBounds.endExclusive)
  })
  const rosterRows = monthSessions
    .filter((session) => session.status !== 'CANCELLED')
    .flatMap((session) => (session.session_students || []).map((student: any) => {
      const saved = attendance.find((row) => row.session_id === session.id && row.student_id === student.student_id)
      return {
        session_id: session.id,
        student_id: student.student_id,
        students: students.find((row) => row.id === student.student_id) || null,
        student_attendances: saved ? { id: saved.id, status: saved.status, homework_score: saved.homework_score } : null,
      }
    }))
  const tuitionNextRosterRows = tuitionNextSessions
    .filter((session) => session.status !== 'CANCELLED')
    .flatMap((session) => (session.session_students || []).map((student: any) => ({
      session_id: session.id,
      student_id: student.student_id,
    })))

  const monthStart = `${monthKey}-01`
  const nextMonth = new Date(Date.UTC(Number(monthKey.slice(0, 4)), Number(monthKey.slice(5, 7)), 1)).toISOString().slice(0, 10)
  const monthMemberships = memberships
    .filter((row) => row.start_date < nextMonth && (!row.end_date || row.end_date >= monthStart))
    .map((row) => ({ ...row, classes: classes.find((classRow) => classRow.id === row.class_id) }))
  const assignments = monthSessions
    .filter((session) => session.status !== 'CANCELLED')
    .flatMap((session) => (session.session_staff || []).map((row: any) => ({
      session_id: session.id,
      staff_id: row.staff_id,
      assignment_role: row.assignment_role,
      staff: row.staff || teachers.find((person) => person.id === row.staff_id),
    })))
  const studentRates = monthMemberships.map((membership) => {
    const key = `${monthKey}:${membership.class_id}:${membership.student_id}`
    return {
      id: `qa-student-rate-${membership.class_id}-${membership.student_id}-${monthKey}`,
      class_id: membership.class_id,
      student_id: membership.student_id,
      monthly_fee: monthlyStudentRateOverrides.get(key) ?? 850000,
    }
  })
  const classIds = [...new Set([
    ...monthSessions.map((session) => session.class_id),
    ...tuitionNextSessions.map((session) => session.class_id),
    ...monthMemberships.map((membership) => membership.class_id),
  ])]
  const classTuitionRates = monthKey >= '2026-11'
    ? classIds.map((class_id) => ({
      id: `qa-class-tuition-rate-${class_id}-${monthKey}`,
      class_id,
      session_fee: monthlyClassTuitionRateOverrides.get(`${monthKey}:${class_id}`) ?? 220000,
    }))
    : []
  const studentTuitionDiscounts = monthKey >= '2026-11'
    ? monthMemberships.flatMap((membership) => {
      const key = `${monthKey}:${membership.class_id}:${membership.student_id}`
      const discountPercent = monthlyStudentDiscountOverrides.get(key)
      return discountPercent === undefined ? [] : [{
        class_id: membership.class_id,
        student_id: membership.student_id,
        discount_percent: discountPercent,
      }]
    })
    : []
  const studentTuitionAdjustments = [...monthlyTuitionAdjustmentOverrides.entries()]
    .filter(([key]) => key.startsWith(`${monthKey}:`))
    .map(([key, value]) => {
      const [, class_id, student_id] = key.split(':')
      return { class_id, student_id, ...value }
    })
  const tuitionSettings = monthKey >= '2026-11'
    ? classIds.flatMap((class_id) => {
      const key = `${monthKey}:${class_id}`
      const collection_mode = monthlyTuitionModeOverrides.get(key)
      if (!collection_mode) return []
      return [{ class_id, collection_mode, schedule_confirmed_at: monthlyScheduleConfirmations.has(key) ? at(0, '10:00') : null }]
    })
    : []
  const staffPairs = [...new Map(assignments.map((row: any) => [`${row.session_id}:${row.staff_id}`, row])).values()]
  const staffRatePairs = [...new Map(staffPairs.map((assignment: any) => {
    const session = monthSessions.find((row) => row.id === assignment.session_id)!
    return [`${session.class_id}:${assignment.staff_id}`, { class_id: session.class_id, staff_id: assignment.staff_id }]
  })).values()]
  const staffRates = staffRatePairs.map((pair: any) => ({
    id: `qa-staff-rate-${pair.class_id}-${pair.staff_id}-${monthKey}`,
    class_id: pair.class_id,
    staff_id: pair.staff_id,
    session_fee: monthlyStaffRateOverrides.get(`${monthKey}:${pair.class_id}:${pair.staff_id}`) ?? 280000,
  }))
  const priorEntries = monthlyFinanceEntryOverrides.get(monthKey) || [
    { id: `qa-entry-operations-${monthKey}`, direction: 'EXPENSE', entry_type: 'MANUAL', category: 'Vận hành', amount: 120000, transaction_date: `${monthKey}-22`, payment_method: 'CASH', description: 'QA- Chi phí vật dụng lớp', class_id: 'qa-class-1', student_id: null, staff_id: null, student_rate_id: null, class_tuition_rate_id: null, staff_rate_id: null, archived_at: null, classes: classes[0] },
  ]
  const monthTimesheets = timesheets
    .filter((row) => monthSessions.some((session) => session.id === row.session_id))
    .map((row) => ({ session_id: row.session_id, staff_id: row.staff_id, status: row.status }))
  return buildMonthlySummary(monthKey, monthSessions, rosterRows, monthMemberships, assignments, studentRates, staffRates, priorEntries, priorEntries, classTuitionRates, studentTuitionDiscounts, tuitionNextSessions, tuitionNextRosterRows, tuitionSettings, monthTimesheets, studentTuitionAdjustments)
}
export async function getMonthlyLearningSummary(monthKey: string) { return getMonthlySummary(monthKey) }
export async function getMonthlyFinanceSummary(monthKey: string) { return getMonthlySummary(monthKey) }

export async function setCompletedSessionTimesheetDecision(input: { session_id: string; staff_id: string; eligible: boolean }) {
  await query(true)
  const session = sessions.find((row) => row.id === input.session_id)
  if (!session || session.status !== 'COMPLETED') throw new Error('QA session is not completed')
  const assignment = (session.session_staff || []).find((row: any) => row.staff_id === input.staff_id && row.assignment_role === 'TEACHER')
  if (!assignment) throw new Error('QA teacher is no longer assigned')
  assignment.timesheet_eligible = input.eligible
  let timesheet = timesheets.find((row) => row.session_id === input.session_id && row.staff_id === input.staff_id)
  if (!timesheet && input.eligible) {
    timesheet = {
      id: `qa-timesheet-${timesheets.length + 1}`,
      session_id: input.session_id,
      staff_id: input.staff_id,
      status: 'APPROVED',
      submitted_at: at(0, '10:00'),
      approved_at: at(0, '10:00'),
      approved_by: 'qa-admin',
      rejection_reason: null,
      revoked_at: null,
      revoked_by: null,
      revoked_reason: null,
      notes: null,
      sessions: { ...session, classes: session.classes },
      staff: assignment.staff || teachers.find((row) => row.id === input.staff_id),
    }
    timesheets.push(timesheet)
  } else if (timesheet) {
    if (input.eligible) {
      timesheet.status = 'APPROVED'
      timesheet.approved_at = at(0, '10:00')
      timesheet.approved_by = 'qa-admin'
      timesheet.rejection_reason = null
      timesheet.revoked_at = null
      timesheet.revoked_by = null
      timesheet.revoked_reason = null
    } else if (timesheet.status === 'APPROVED') {
      timesheet.status = 'REVOKED'
      timesheet.revoked_at = at(0, '10:00')
      timesheet.revoked_by = 'qa-admin'
      timesheet.revoked_reason = 'QA- Chấm công không tính lương.'
      timesheet.rejection_reason = null
    } else {
      timesheet.status = 'REJECTED'
      timesheet.rejection_reason = 'QA- Chấm công không tính lương.'
    }
  }
  return {
    session_id: input.session_id,
    staff_id: input.staff_id,
    status: 'COMPLETED' as const,
    eligible: input.eligible,
    timesheet_status: input.eligible ? 'APPROVED' as const : timesheet?.status ?? null,
  }
}

export async function copyPreviousMonthlyFinanceRates(month_key: string) {
  await query(true)
  return { copied_student_rates: 0, copied_class_tuition_rates: 0, copied_student_discounts: 0, copied_collection_modes: 0, copied_staff_rates: 0 }
}
export async function saveMonthlyStudentRate(input: any) {
  await query(true)
  monthlyStudentRateOverrides.set(`${input.month_key}:${input.class_id}:${input.student_id}`, input.monthly_fee)
  return { saved: true }
}
export async function saveMonthlyClassTuitionRate(input: any) {
  await query(true)
  monthlyClassTuitionRateOverrides.set(`${input.month_key}:${input.class_id}`, input.session_fee)
  return { saved: true }
}
export async function saveMonthlyStudentTuitionDiscount(input: any) {
  await query(true)
  monthlyStudentDiscountOverrides.set(`${input.month_key}:${input.class_id}:${input.student_id}`, input.discount_percent)
  return { saved: true }
}
export async function saveMonthlyStudentTuitionAdjustment(input: { month_key: string; class_id: string; student_id: string; adjustment_amount: number; reason: string }) {
  await query(true)
  const key = `${input.month_key}:${input.class_id}:${input.student_id}`
  if (input.adjustment_amount === 0) monthlyTuitionAdjustmentOverrides.delete(key)
  else monthlyTuitionAdjustmentOverrides.set(key, { adjustment_amount: input.adjustment_amount, reason: input.reason })
  return { saved: true }
}
export async function saveMonthlyTuitionCollectionMode(input: { month_key: string; class_id: string; collection_mode: 'POSTPAID' | 'PREPAID' }) {
  await query(true)
  const key = `${input.month_key}:${input.class_id}`
  const previousMode = monthlyTuitionModeOverrides.get(key) ?? 'POSTPAID'
  monthlyTuitionModeOverrides.set(key, input.collection_mode)
  if (previousMode !== input.collection_mode) monthlyScheduleConfirmations.delete(key)
  return { saved: true }
}
export async function confirmMonthlyPrepaidSchedule(input: { month_key: string; class_id: string }) {
  await query(true)
  monthlyScheduleConfirmations.add(`${input.month_key}:${input.class_id}`)
  return { saved: true }
}
export async function saveMonthlyStaffRate(input: any) {
  await query(true)
  monthlyStaffRateOverrides.set(`${input.month_key}:${input.class_id}:${input.staff_id}`, input.session_fee)
  return { saved: true }
}
export async function applyMonthlyFinanceBatch(input: any) {
  await query(true)
  for (const row of input.student_rates || []) {
    monthlyStudentRateOverrides.set(`${input.month_key}:${row.class_id}:${row.student_id}`, row.monthly_fee)
  }
  for (const row of input.class_tuition_rates || []) {
    monthlyClassTuitionRateOverrides.set(`${input.month_key}:${row.class_id}`, row.session_fee)
  }
  for (const row of input.student_discounts || []) {
    monthlyStudentDiscountOverrides.set(`${input.month_key}:${row.class_id}:${row.student_id}`, row.discount_percent)
  }
  for (const row of input.student_tuition_adjustments || []) {
    const key = `${input.month_key}:${row.class_id}:${row.student_id}`
    if (row.adjustment_amount === 0) monthlyTuitionAdjustmentOverrides.delete(key)
    else monthlyTuitionAdjustmentOverrides.set(key, { adjustment_amount: row.adjustment_amount, reason: row.reason })
  }
  for (const row of input.collection_modes || []) {
    const key = `${input.month_key}:${row.class_id}`
    const previousMode = monthlyTuitionModeOverrides.get(key) ?? 'POSTPAID'
    monthlyTuitionModeOverrides.set(key, row.collection_mode)
    if (previousMode !== row.collection_mode) monthlyScheduleConfirmations.delete(key)
  }
  for (const row of input.staff_rates || []) {
    monthlyStaffRateOverrides.set(`${input.month_key}:${row.class_id}:${row.staff_id}`, row.session_fee)
  }

  const transactionMonth = input.transaction_date?.slice(0, 7)
  if (transactionMonth && input.payments?.length) {
    const entries = monthlyFinanceEntryOverrides.get(transactionMonth) || []
    for (const payment of input.payments) {
      const isTuition = input.scope === 'TUITION'
      const targetId = isTuition
        ? input.month_key >= '2026-11'
          ? `qa-class-tuition-rate-${payment.class_id}-${input.month_key}`
          : `qa-student-rate-${payment.class_id}-${payment.student_id}-${input.month_key}`
        : `qa-staff-rate-${payment.class_id}-${payment.staff_id}-${input.month_key}`
      entries.push({
        id: `qa-entry-batch-${Date.now()}-${entries.length}`,
        direction: isTuition ? 'INCOME' : 'EXPENSE',
        entry_type: isTuition ? 'TUITION_PAYMENT' : 'STAFF_PAYMENT',
        category: isTuition ? 'Học phí' : 'Lương buổi',
        amount: payment.amount,
        transaction_date: input.transaction_date,
        payment_method: input.payment_method,
        description: 'QA- Thanh toán trong UI review',
        class_id: payment.class_id,
        student_id: isTuition ? payment.student_id ?? 'qa-student-1' : null,
        staff_id: isTuition ? null : payment.staff_id,
        student_rate_id: isTuition && input.month_key < '2026-11' ? targetId : null,
        class_tuition_rate_id: isTuition && input.month_key >= '2026-11' ? targetId : null,
        staff_rate_id: isTuition ? null : targetId,
        archived_at: null,
        classes: classes.find((item) => item.id === payment.class_id) ?? null,
      })
    }
    monthlyFinanceEntryOverrides.set(transactionMonth, entries)
  }
  return {
    saved: true,
    saved_settings: (input.student_rates?.length || 0) + (input.class_tuition_rates?.length || 0)
      + (input.student_discounts?.length || 0) + (input.student_tuition_adjustments?.length || 0)
      + (input.collection_modes?.length || 0) + (input.staff_rates?.length || 0),
    saved_payments: input.payments?.length || 0,
    payment_total: (input.payments || []).reduce((total: number, row: any) => total + row.amount, 0),
  }
}
export async function recordMonthlyFinancePayment(input: any) {
  await query(true)
  const entries = monthlyFinanceEntryOverrides.get(today.slice(0, 7)) || []
  entries.push({
    id: `qa-entry-payment-${Date.now()}`,
    direction: input.target_type === 'TUITION' ? 'INCOME' : 'EXPENSE',
    entry_type: input.target_type === 'TUITION' ? 'TUITION_PAYMENT' : 'STAFF_PAYMENT',
    category: input.target_type === 'TUITION' ? 'Học phí' : 'Lương buổi',
    amount: input.amount,
    transaction_date: input.transaction_date,
    payment_method: input.payment_method,
    description: 'QA- Thanh toán thử trong UI review',
    class_id: 'qa-class-1', student_id: input.target_type === 'TUITION' ? input.student_id ?? 'qa-student-1' : null,
    staff_id: input.target_type === 'STAFF' ? 'qa-teacher-1' : null,
    student_rate_id: input.target_type === 'TUITION' && input.tuition_model !== 'CLASS_SESSION' ? input.target_id : null,
    class_tuition_rate_id: input.target_type === 'TUITION' && input.tuition_model === 'CLASS_SESSION' ? input.target_id : null,
    staff_rate_id: input.target_type === 'STAFF' ? input.target_id : null,
    archived_at: null, classes: classes[0],
  })
  monthlyFinanceEntryOverrides.set(today.slice(0, 7), entries)
  return { entry_id: `qa-entry-payment-${Date.now()}`, saved: true }
}
export async function createMonthlyFinanceEntry(input: any) {
  await query(true)
  const entries = monthlyFinanceEntryOverrides.get(input.transaction_date.slice(0, 7)) || []
  const entry = { ...input, id: `qa-entry-${Date.now()}`, entry_type: 'MANUAL', student_id: null, student_rate_id: null, class_tuition_rate_id: null, staff_rate_id: null, archived_at: null }
  entries.push(entry)
  monthlyFinanceEntryOverrides.set(input.transaction_date.slice(0, 7), entries)
  return { entry_id: entry.id, saved: true }
}
export async function updateMonthlyFinanceEntry(input: any) {
  await query(true)
  const entries = monthlyFinanceEntryOverrides.get(input.transaction_date.slice(0, 7)) || []
  const index = entries.findIndex((entry: any) => entry.id === input.id)
  if (index >= 0) entries[index] = { ...entries[index], ...input }
  monthlyFinanceEntryOverrides.set(input.transaction_date.slice(0, 7), entries)
  return { entry_id: input.id, saved: true }
}
export async function archiveMonthlyFinanceEntry(input: any) {
  await query(true)
  for (const [month, entries] of monthlyFinanceEntryOverrides) {
    const entry = entries.find((row: any) => row.id === input.id)
    if (entry) entry.archived_at = at(0, '10:00')
    monthlyFinanceEntryOverrides.set(month, entries)
  }
  return { entry_id: input.id, saved: true }
}
export function getRoomRentals() { return query(roomRentals) }
export async function createRoomRental(input: any) {
  await query(true)
  const staff = teachers.find((teacher) => teacher.id === input.staff_id)
  const row = {
    id: `qa-rental-${Date.now()}`,
    staff_id: input.staff_id,
    room: input.room.trim(),
    starts_at: `${input.date}T${input.start_time}:00+07:00`,
    ends_at: `${input.date}T${input.end_time}:00+07:00`,
    status: 'BOOKED',
    cancelled_at: null,
    staff: staff ? { id: staff.id, staff_code: staff.staff_code, full_name: staff.full_name } : null,
  }
  roomRentals.push(row)
  return { rental_id: row.id, status: 'BOOKED' }
}
export async function createRoomRentalMonth(input: any) {
  await query(true)
  const [year, month] = input.month_start.split('-').map(Number)
  const endDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const staff = teachers.find((teacher) => teacher.id === input.staff_id)
  const created = [] as any[]
  for (const slot of input.slots || []) {
    for (let day = 1; day <= endDay; day += 1) {
      const date = `${input.month_start.slice(0, 8)}${String(day).padStart(2, '0')}`
      const jsDay = new Date(`${date}T00:00:00Z`).getUTCDay()
      if ((jsDay || 7) !== slot.day_of_week) continue
      const start = new Date(`${date}T${slot.start_time}:00+07:00`)
      if (input.range !== 'FULL_MONTH' && start <= new Date()) continue
      const row = {
        id: `qa-rental-${Date.now()}-${created.length}`,
        staff_id: input.staff_id,
        room: slot.room.trim(),
        starts_at: start.toISOString(),
        ends_at: new Date(`${date}T${slot.end_time}:00+07:00`).toISOString(),
        status: 'BOOKED',
        cancelled_at: null,
        staff: staff ? { id: staff.id, staff_code: staff.staff_code, full_name: staff.full_name } : null,
      }
      created.push(row)
    }
  }
  roomRentals.push(...created)
  return { created_count: created.length, overwritten_count: 0, status: 'BOOKED' }
}
export async function rescheduleRoomRental(input: any) {
  await query(true)
  const row = roomRentals.find((rental) => rental.id === input.id)
  if (row) {
    row.room = input.room.trim()
    row.starts_at = `${input.date}T${input.start_time}:00+07:00`
    row.ends_at = `${input.date}T${input.end_time}:00+07:00`
  }
  return { rental_id: input.id, status: 'BOOKED' }
}
export async function cancelRoomRental(id: string) {
  await query(true)
  const row = roomRentals.find((rental) => rental.id === id)
  if (row) { row.status = 'CANCELLED'; row.cancelled_at = new Date().toISOString() }
  return { rental_id: id, status: 'CANCELLED' }
}
export async function deleteRoomRental(id: string) {
  await query(true)
  const index = roomRentals.findIndex((rental) => rental.id === id)
  if (index < 0) throw new Error('ROOM_RENTAL_NOT_FOUND')
  roomRentals.splice(index, 1)
  return { rental_id: id, status: 'DELETED' }
}
export function getSessionAttendanceSummaries(sessionIds: string[]) {
  const summaries = Object.fromEntries(sessionIds.map((id) => [id, { roster_count: 0, attendance_count: 0 }]))
  for (const session of sessions.filter((item) => sessionIds.includes(item.id))) {
    const roster = session.session_students || []
    summaries[session.id] = {
      roster_count: roster.length,
      attendance_count: roster.filter((student: any) => attendance.some((row) => row.session_id === session.id && row.student_id === student.student_id)).length,
    }
  }
  return query(summaries).then((result) => result || summaries)
}
export function getSessionStudents(sessionId: string) {
  const session = sessions.find((item) => item.id === sessionId)
  return query((session?.session_students || []).map((item: any) => {
    const membership = memberships.find((row) => row.class_id === session?.class_id && row.student_id === item.student_id)
    const student = membership?.students || students.find((row) => row.id === item.student_id)
    return {
      ...item,
      student_id: item.student_id,
      students: student ? { student_code: student.student_code, full_name: student.full_name } : null,
      student_attendances: attendance.filter((row) => row.student_id === item.student_id && row.session_id === sessionId),
      assessment_snapshot: item.assessment_snapshot || {},
    }
  }))
}
export function getSessionRosterProtection(sessionId: string, studentIds: string[]) {
  const session = sessions.find((item) => item.id === sessionId)
  if (!session) return Promise.reject(new Error('SESSION_NOT_FOUND'))
  const roster = session.session_students || []
  const studentsForSession = studentIds.map((student_id) => {
    const row = roster.find((item: any) => item.student_id === student_id)
    if (!row) throw new Error('STUDENT_NOT_IN_SESSION')
    return {
      student_id,
      has_financial_snapshot: row.monthly_fee_snapshot != null || row.session_unit_value != null,
    }
  })
  return query({ session_id: sessionId, students: studentsForSession })
}
export function getTimesheets() { return query(timesheets) }
export function getParentFeedbackList(offset = 0, limit = 21) { return query(parentFeedback.slice(offset, offset + limit).map(({ feedback: _feedback, ...row }) => row)) }
export function getParentFeedbackDetail(id: string) { return query(parentFeedback.find((row) => row.id === id) || null) }
export function getMyTimesheets() { return query(timesheets.filter((row) => row.staff_id === 'qa-teacher-1')) }
export function getMyStaff() { return query(teachers[0]) }
export function getMyStudent() { return query(students[0]) }
export function getMyAttendance() { return query(attendance) }

export async function adminCreateUser(input: any) {
  if (input.role === 'STUDENT') students.unshift({ ...input.student, id: `qa-student-${Date.now()}`, user_id: `qa-user-${Date.now()}`, student_code: input.student.student_code || 'QA-S-NEW', phone: input.phone || null, email: null, address: null, status: 'ACTIVE', created_at: new Date().toISOString() })
  else teachers.unshift({ id: `qa-teacher-${Date.now()}`, user_id: `qa-user-${Date.now()}`, staff_code: input.staff?.staff_code || 'QA-T-NEW', full_name: input.staff.full_name, staff_type: 'TEACHER', phone: input.phone || null, status: 'ACTIVE' })
  return { temporary_password: 'QA-temp-pass-46' }
}
export async function adminEnrollStudents(input: any) {
  await query(true)
  const results = []
  for (const candidate of input.students || []) {
    const rowNumber = candidate.row_number
    const studentId = `qa-student-intake-${rowNumber}-${Date.now()}`
    const userId = `qa-user-intake-${rowNumber}-${Date.now()}`
    const studentCode = candidate.student_code || `QA-S-NEW-${rowNumber}`
    const student = {
      ...candidate,
      id: studentId,
      user_id: userId,
      student_code: studentCode,
      email: null,
      address: null,
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
    }
    students.unshift(student)
    memberships.push({
      id: `qa-membership-intake-${rowNumber}-${Date.now()}`,
      class_id: input.class_id,
      student_id: studentId,
      start_date: input.start_date,
      end_date: null,
      status: 'ACTIVE',
      students: student,
    })
    results.push({
      row_number: rowNumber,
      status: 'CREATED',
      student_code: studentCode,
      username: `qa-student-${rowNumber}`,
      temporary_password: `QA-temp-${rowNumber}`,
    })
  }
  return { results }
}
export async function adminResetPassword() { return { temporary_password: '12345678' } }
export async function adminResetPasswordBulk(userIds: string[]) {
  const accounts = [...students, ...teachers]
  const results = userIds.map((userId, index) => {
    const account = accounts.find((row) => row.user_id === userId)
    if (!account) return { user_id: userId, status: 'SKIPPED', password_reset: false, reason_codes: ['ACCOUNT_NOT_FOUND'] }
    if (account.status !== 'ACTIVE') return { user_id: userId, status: 'SKIPPED', password_reset: false, reason_codes: ['TARGET_PROFILE_NOT_ACTIVE'] }
    if (index === 1) return { user_id: userId, status: 'PARTIAL', password_reset: true, reason_codes: ['AUDIT_WRITE_FAILED'] }
    return { user_id: userId, status: 'SUCCESS', password_reset: true, reason_codes: [] }
  })
  return { temporary_password: results.some((result) => result.password_reset) ? '12345678' : null, results }
}
export async function adminExportStudentLogins(userIds: string[]) {
  const authLoginEmails: Record<string, string | null> = {
    'qa-user-1': 'qa-minh-an@hvc-edu.local',
    'qa-user-2': null,
  }
  const active = students.filter((row) => userIds.includes(row.user_id) && row.status === 'ACTIVE')
  const rows = active.map((row) => ({
    student_code: row.student_code,
    full_name: row.full_name,
    login_email: authLoginEmails[row.user_id] || null,
  }))
  return {
    rows,
    missing_email_count: rows.filter((row) => !row.login_email).length,
    skipped_count: userIds.length - active.length,
  }
}
export async function archiveStudent(id: string) { const row = students.find((item) => item.id === id); if (row) row.status = 'ARCHIVED' }
export async function archiveStaff(id: string) { const row = teachers.find((item) => item.id === id); if (row) row.status = 'ARCHIVED' }
export async function setAccountStatus(userId: string, status: string) { const row = [...students, ...teachers].find((item) => item.user_id === userId); if (row) row.status = status }
export async function updateStudent(id: string, input: any) { const row = students.find((item) => item.id === id); if (row) Object.assign(row, input) }
export async function updateStaff(id: string, input: any) { const row = teachers.find((item) => item.id === id); if (row) Object.assign(row, input) }
export async function createClass(input: any) { classes.unshift({ ...input, id: `qa-class-${Date.now()}`, status: 'ACTIVE', subjects: subjects.find((item) => item.id === input.subject_id), grades: grades.find((item) => item.id === input.grade_id) }) }
export async function updateClass(id: string, input: any) { const row = classes.find((item) => item.id === id); if (row) Object.assign(row, input, { subjects: subjects.find((item) => item.id === input.subject_id), grades: grades.find((item) => item.id === input.grade_id) }) }
export async function archiveClass(id: string) { const row = classes.find((item) => item.id === id); if (row) row.status = 'ARCHIVED' }
export async function addClassMembership(input: any) { const student = students.find((item) => item.id === input.student_id); if (student) memberships.push({ ...input, id: `qa-membership-${Date.now()}`, status: 'ACTIVE', end_date: null, students: student }) }
export async function updateClassMembership(id: string, input: any) { const row = memberships.find((item) => item.id === id); if (row) Object.assign(row, input) }
export async function createClassSchedule(input: any) { const row = { ...input, id: `qa-schedule-${Date.now()}`, status: 'PENDING_REVIEW', reviewed_at: null, class_schedule_staff: [] }; schedules.push(row); return row }
export async function updateClassSchedule(id: string, input: any) { const row = schedules.find((item) => item.id === id); if (row) Object.assign(row, input); return {} }
export async function setClassScheduleStatus(id: string, status: string) { const row = schedules.find((item) => item.id === id); if (row) row.status = status; return {} }
function sessionMonth(session: any) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(session.scheduled_start_at))
  return day.slice(0, 7)
}
export async function previewDeleteSessionsForMonth(monthStart: string) {
  const month = monthStart.slice(0, 7)
  const targets = sessions.filter((item) => sessionMonth(item) === month)
  const statusCount = (status: string) => targets.filter((item) => item.status === status).length
  return query({
    month_start: monthStart,
    schedule_count: schedules.length,
    schedule_staff_count: schedules.reduce((sum, item) => sum + (item.class_schedule_staff?.length || 0), 0),
    session_count: targets.length,
    status_counts: {
      SCHEDULED: statusCount('SCHEDULED'),
      IN_PROGRESS: statusCount('IN_PROGRESS'),
      COMPLETED: statusCount('COMPLETED'),
      CANCELLED: statusCount('CANCELLED'),
    },
    session_student_count: targets.reduce((sum, item) => sum + (item.session_students?.length || 0), 0),
    assessment_count: 0,
    session_staff_count: targets.reduce((sum, item) => sum + (item.session_staff?.length || 0), 0),
    staff_replacement_count: 0,
    attendance_count: attendance.filter((item) => targets.some((session) => session.id === item.session_id)).length,
    timesheet_count: timesheets.filter((item) => targets.some((session) => session.id === item.session_id)).length,
    payroll_item_count: 0,
  })
}
export async function deleteSessionsForMonth(monthStart: string) {
  await query(true)
  const month = monthStart.slice(0, 7)
  const targets = sessions.filter((item) => sessionMonth(item) === month)
  const deleted_status_counts = {
    SCHEDULED: targets.filter((item) => item.status === 'SCHEDULED').length,
    IN_PROGRESS: targets.filter((item) => item.status === 'IN_PROGRESS').length,
    COMPLETED: targets.filter((item) => item.status === 'COMPLETED').length,
    CANCELLED: targets.filter((item) => item.status === 'CANCELLED').length,
  }
  const deletedIds = new Set(targets.map((item) => item.id))
  const deleted_schedules = schedules.length
  const deleted_schedule_staff = schedules.reduce((sum, item) => sum + (item.class_schedule_staff?.length || 0), 0)
  const deleted_attendances = attendance.filter((item) => deletedIds.has(item.session_id)).length
  const deleted_timesheets = timesheets.filter((item) => deletedIds.has(item.session_id)).length
  sessions.splice(0, sessions.length, ...sessions.filter((item) => !deletedIds.has(item.id)))
  attendance.splice(0, attendance.length, ...attendance.filter((item) => !deletedIds.has(item.session_id)))
  timesheets.splice(0, timesheets.length, ...timesheets.filter((item) => !deletedIds.has(item.session_id)))
  schedules.splice(0, schedules.length)
  return {
    month_start: monthStart,
    deleted_sessions: targets.length,
    deleted_schedules,
    deleted_schedule_staff,
    deleted_status_counts,
    deleted_session_students: targets.reduce((sum, item) => sum + (item.session_students?.length || 0), 0),
    deleted_session_staff: targets.reduce((sum, item) => sum + (item.session_staff?.length || 0), 0),
    deleted_staff_replacements: 0,
    deleted_attendances,
    deleted_timesheets,
    deleted_payroll_items: 0,
  }
}
export async function addTeacherToClassSchedule(id: string, staffId: string) { const row = schedules.find((item) => item.id === id); const staff = teachers.find((item) => item.id === staffId); if (row && staff) row.class_schedule_staff.push({ staff_id: staffId, staff }); return {} }
export async function removeTeacherFromClassSchedule(id: string, staffId: string) { const row = schedules.find((item) => item.id === id); if (row) row.class_schedule_staff = row.class_schedule_staff.filter((item: any) => item.staff_id !== staffId); return {} }
export async function createManualSession(input: any) { const row = { id: `qa-session-${Date.now()}`, class_id: input.class_id, recurrence_schedule_id: null, recurrence_occurrence_date: null, manual_schedule: true, scheduled_start_at: input.start, scheduled_end_at: input.end, room: input.room, status: 'SCHEDULED', session_note: null, classes: classes.find((item) => item.id === input.class_id), session_staff: input.staff_ids.map((id: string) => ({ staff_id: id, assignment_role: 'TEACHER', staff: teachers.find((item) => item.id === id) })) }; sessions.unshift(row); return { session_id: row.id } }
export async function updateSessionOccurrence(input: any) { const row = sessions.find((item) => item.id === input.session_id); if (row) { if (input.start) row.scheduled_start_at = input.start; if (input.end) row.scheduled_end_at = input.end; if (input.cancel) row.status = 'CANCELLED'; row.room = input.room } }
export async function correctSessionSchedule(input: any) {
  await query(true)
  const row = sessions.find((item) => item.id === input.session_id)
  if (row) {
    row.scheduled_start_at = input.start
    row.scheduled_end_at = input.end
    row.room = input.room
  }
  return { session_id: input.session_id, status: row?.status, room: input.room }
}
export async function correctCompletedSession(input: any) {
  await query(true)
  const row = sessions.find((item) => item.id === input.session_id)
  if (!row || row.status !== 'COMPLETED') throw new Error('SESSION_NOT_COMPLETED')
  Object.assign(row, {
    scheduled_start_at: input.scheduled_start_at,
    scheduled_end_at: input.scheduled_end_at,
    room: input.room,
    session_note: input.session_note,
    lesson_youtube_url: input.lesson_youtube_url,
  })
  for (const change of input.students || []) {
    const existing = attendance.find((item) => item.session_id === input.session_id && item.student_id === change.student_id)
    if (existing) Object.assign(existing, change)
  }
  return { session_id: input.session_id, status: 'COMPLETED', students_updated: (input.students || []).length }
}
export async function correctSessionLearning(input: any) {
  await query(true)
  const session = sessions.find((item) => item.id === input.session_id)
  if (session) {
    session.session_note = input.session_note
    session.lesson_youtube_url = input.lesson_youtube_url
  }
  for (const change of input.students || []) {
    const existing = attendance.find((item) => item.session_id === input.session_id && item.student_id === change.student_id)
    if (existing) Object.assign(existing, change)
    else attendance.push({ id: `qa-attendance-${Date.now()}-${change.student_id}`, session_id: input.session_id, ...change })
  }
  return { session_id: input.session_id, students_updated: (input.students || []).length }
}
export async function recordAdminSessionAttendance(input: any) {
  await query(true)
  const session = sessions.find((item) => item.id === input.session_id)
  if (!session) throw new Error('SESSION_NOT_FOUND')
  const wasInProgress = session.status === 'IN_PROGRESS'
  session.status = 'COMPLETED'
  session.ended_at = session.ended_at || new Date().toISOString()
  session.ended_by = session.ended_by || 'qa-admin'
  session.session_note = input.session_note
  session.lesson_youtube_url = input.lesson_youtube_url
  for (const change of input.students || []) {
    const existing = attendance.find((item) => item.session_id === input.session_id && item.student_id === change.student_id)
    if (existing) Object.assign(existing, change)
    else attendance.push({ id: `qa-attendance-${Date.now()}-${change.student_id}`, session_id: input.session_id, ...change })
  }
  let timesheetsApproved = 0
  let teachersNotEligible = 0
  for (const decision of input.teacher_decisions || []) {
    const assignment = session.session_staff?.find((item: any) => item.staff_id === decision.staff_id)
    if (!assignment) continue
    assignment.timesheet_eligible = decision.eligible
    const row = timesheets.find((item) => item.session_id === input.session_id && item.staff_id === decision.staff_id)
    if (decision.eligible) {
      timesheetsApproved += 1
      if (row) Object.assign(row, { status: 'APPROVED', approved_at: new Date().toISOString(), approved_by: 'qa-admin', rejection_reason: null, revoked_at: null, revoked_by: null, revoked_reason: null })
      else timesheets.unshift({ id: `qa-timesheet-${Date.now()}`, session_id: input.session_id, staff_id: decision.staff_id, status: 'APPROVED', submitted_at: new Date().toISOString(), approved_at: new Date().toISOString(), approved_by: 'qa-admin', rejection_reason: null, revoked_at: null, revoked_by: null, revoked_reason: null, notes: null, sessions: { ...session, classes: session.classes }, staff: assignment.staff })
    } else if (row?.status === 'APPROVED') {
      teachersNotEligible += 1
      Object.assign(row, { status: 'REVOKED', revoked_at: new Date().toISOString(), revoked_by: 'qa-admin', revoked_reason: 'Admin xác nhận buổi học không tính công.', rejection_reason: null })
    } else if (row?.status === 'PENDING') {
      teachersNotEligible += 1
      Object.assign(row, { status: 'REJECTED', rejection_reason: 'Admin xác nhận buổi học không tính công.' })
    } else {
      teachersNotEligible += 1
    }
  }
  return {
    session_id: input.session_id,
    status: 'COMPLETED',
    students_updated: (input.students || []).length,
    timesheets_approved: timesheetsApproved,
    teachers_not_eligible: teachersNotEligible,
    ended_at: session.ended_at,
    ended_by: session.ended_by,
    ended_early: wasInProgress && new Date(session.ended_at).getTime() < new Date(session.scheduled_end_at).getTime(),
  }
}
export async function setCompletedSessionTimesheets(input: any) {
  await query(true)
  const session = sessions.find((item) => item.id === input.session_id)
  if (!session || session.status !== 'COMPLETED') throw new Error('SESSION_NOT_COMPLETED')
  let timesheetsApproved = 0
  let teachersNotEligible = 0
  for (const decision of input.teacher_decisions || []) {
    const assignment = session.session_staff?.find((item: any) => item.staff_id === decision.staff_id)
    if (!assignment) throw new Error('SESSION_TEACHER_DECISION_REQUIRED')
    assignment.timesheet_eligible = decision.eligible
    const row = timesheets.find((item) => item.session_id === input.session_id && item.staff_id === decision.staff_id)
    if (decision.eligible) {
      timesheetsApproved += 1
      if (row) Object.assign(row, { status: 'APPROVED', approved_at: new Date().toISOString(), approved_by: 'qa-admin', rejection_reason: null, revoked_at: null, revoked_by: null, revoked_reason: null })
      else timesheets.unshift({ id: `qa-timesheet-${Date.now()}`, session_id: input.session_id, staff_id: decision.staff_id, status: 'APPROVED', submitted_at: new Date().toISOString(), approved_at: new Date().toISOString(), approved_by: 'qa-admin', rejection_reason: null, revoked_at: null, revoked_by: null, revoked_reason: null, notes: null, sessions: { ...session, classes: session.classes }, staff: assignment.staff })
    } else {
      teachersNotEligible += 1
      if (row?.status === 'APPROVED') Object.assign(row, { status: 'REVOKED', revoked_at: new Date().toISOString(), revoked_by: 'qa-admin', revoked_reason: 'Admin xác nhận buổi học không tính công.', rejection_reason: null })
      else if (row?.status === 'PENDING') Object.assign(row, { status: 'REJECTED', rejection_reason: 'Admin xác nhận buổi học không tính công.' })
    }
  }
  return { session_id: input.session_id, status: 'COMPLETED', timesheets_approved: timesheetsApproved, teachers_not_eligible: teachersNotEligible }
}
export async function updateSessionStudentRoster(input: any) {
  await query(true)
  const session = sessions.find((row) => row.id === input.session_id)
  if (!session) throw new Error('SESSION_NOT_FOUND')
  if (session.status !== 'SCHEDULED' || new Date(session.scheduled_start_at).getTime() <= Date.now()) {
    throw new Error('SESSION_ROSTER_CHANGE_NOT_ALLOWED')
  }
  const previous = session.session_students || []
  const requested = new Set(input.student_ids)
  const protectedIds = new Set(previous.filter((row: any) => attendance.some((item) => item.session_id === session.id && item.student_id === row.student_id)
    || Object.keys(row.assessment_snapshot || {}).length > 0
    || row.monthly_fee_snapshot !== null && row.monthly_fee_snapshot !== undefined
    || row.session_unit_value !== null && row.session_unit_value !== undefined).map((row: any) => row.student_id))
  const nextIds = new Set([...requested, ...protectedIds])
  const removed = previous.filter((row: any) => !nextIds.has(row.student_id))
  const existingById = new Map(previous.map((row: any) => [row.student_id, row]))
  session.session_students = [...nextIds].map((student_id) => existingById.get(student_id) || { student_id })
  return {
    session_id: session.id,
    added: [...nextIds].filter((id) => !previous.some((row: any) => row.student_id === id)).length,
    removed: removed.length,
    retained_with_history: [...protectedIds].filter((id) => !requested.has(id)).length,
    removed_attendances: 0,
    removed_snapshots: 0,
    student_count: session.session_students.length,
  }
}
export async function syncSessionStudentRoster(sessionId: string) {
  await query(true)
  const session = sessions.find((row) => row.id === sessionId)
  if (!session) throw new Error('SESSION_NOT_FOUND')
  if (session.status !== 'SCHEDULED' || new Date(session.scheduled_start_at).getTime() <= Date.now()) {
    throw new Error('SESSION_ROSTER_CHANGE_NOT_ALLOWED')
  }
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(session.scheduled_start_at))
  const target = [...new Set(memberships.filter((row) => row.class_id === session.class_id && row.status === 'ACTIVE'
    && row.start_date <= date && (!row.end_date || row.end_date >= date)
    && row.students?.status === 'ACTIVE').map((row) => row.student_id))]
  const targetIds = new Set(target)
  const previous = session.session_students || []
  const stale = previous.filter((row: any) => !targetIds.has(row.student_id))
  const staleIds = new Set(stale.map((row: any) => row.student_id))
  const removedAttendanceRows = attendance.filter((row) => row.session_id === sessionId && staleIds.has(row.student_id))
  for (let index = attendance.length - 1; index >= 0; index -= 1) {
    if (attendance[index].session_id === sessionId && staleIds.has(attendance[index].student_id)) attendance.splice(index, 1)
  }
  const removedSnapshots = stale.filter((row: any) => Object.keys(row.assessment_snapshot || {}).length > 0
    || row.monthly_fee_snapshot !== null && row.monthly_fee_snapshot !== undefined
    || row.session_unit_value !== null && row.session_unit_value !== undefined).length
  const existingById = new Map(previous.map((row: any) => [row.student_id, row]))
  session.session_students = target.map((student_id) => existingById.get(student_id) || { student_id })
  return {
    session_id: sessionId,
    added: target.filter((id) => !previous.some((row: any) => row.student_id === id)).length,
    removed: stale.length,
    retained_with_history: 0,
    removed_attendances: removedAttendanceRows.length,
    removed_snapshots: removedSnapshots,
    student_count: session.session_students.length,
  }
}
export async function previewDeleteSession(sessionId: string) {
  await query(true)
  const session = sessions.find((row) => row.id === sessionId)
  if (!session) throw new Error('SESSION_NOT_FOUND')
  const sessionAttendance = attendance.filter((row) => row.session_id === sessionId)
  const sessionTimesheets = timesheets.filter((row) => row.session_id === sessionId)
  const hasHistory = sessionAttendance.length > 0 || sessionTimesheets.length > 0 || Boolean(session.session_note)
  const isFutureScheduled = session.status === 'SCHEDULED' && new Date(session.scheduled_start_at).getTime() > Date.now()
  return {
    session_id: session.id,
    class_id: session.class_id,
    status: session.status,
    scheduled_start_at: session.scheduled_start_at,
    scheduled_end_at: session.scheduled_end_at,
    recurring: Boolean(session.recurrence_schedule_id),
    can_delete: session.status !== 'CANCELLED' && (!isFutureScheduled || !hasHistory),
    blocked_reason: session.status === 'CANCELLED' ? 'SESSION_DELETE_NOT_ALLOWED' : isFutureScheduled && hasHistory ? 'SESSION_HAS_HISTORY' : null,
    session_students: session.session_students?.length || 0,
    session_staff: session.session_staff?.length || 0,
    staff_replacements: 0,
    attendances: sessionAttendance.length,
    timesheets: sessionTimesheets.length,
    payroll_items: 0,
    month_week_occurrences: 0,
    financial_snapshot_rows: session.session_students?.filter((row: any) => row.monthly_fee_snapshot != null || row.session_unit_value != null).length || 0,
    has_revenue_snapshot: session.revenue_snapshot != null && session.revenue_snapshot !== 0,
  }
}
export async function deleteSession(sessionId: string) {
  await query(true)
  const index = sessions.findIndex((row) => row.id === sessionId)
  const session = index >= 0 ? sessions[index] : null
  if (!session) throw new Error('SESSION_NOT_FOUND')
  const deletedSessionStudents = session.session_students?.length || 0
  const deletedSessionStaff = session.session_staff?.length || 0
  const deletedAttendances = attendance.filter((row) => row.session_id === sessionId).length
  const deletedTimesheets = timesheets.filter((row) => row.session_id === sessionId).length
  sessions.splice(index, 1)
  attendance.splice(0, attendance.length, ...attendance.filter((row) => row.session_id !== sessionId))
  timesheets.splice(0, timesheets.length, ...timesheets.filter((row) => row.session_id !== sessionId))
  return {
    session_id: sessionId, deleted: true, excluded_occurrence: Boolean(session.recurrence_schedule_id),
    deleted_sessions: 1, deleted_session_students: deletedSessionStudents, deleted_session_staff: deletedSessionStaff,
    deleted_staff_replacements: 0, deleted_attendances: deletedAttendances, deleted_timesheets: deletedTimesheets,
    deleted_payroll_items: 0, deleted_month_week_occurrences: 0,
  }
}
export async function applyWeekToMonth() { return { created: 3 } }
export async function previewMonthWeekTemplateReplacement(monthStart: string, slots: any[]) {
  const month = monthStart.slice(0, 7)
  const targets = sessions.filter((item) => sessionMonth(item) === month)
  const statusCount = (status: string) => targets.filter((item) => item.status === status).length
  const targetIds = new Set(targets.map((item) => item.id))
  let newSessionCount = 0
  const [year, monthNumber] = month.split('-').map(Number)
  const monthLength = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  for (const slot of slots) {
    for (let day = 1; day <= monthLength; day += 1) {
      const weekday = new Date(Date.UTC(year, monthNumber - 1, day)).getUTCDay() || 7
      if (weekday === slot.day_of_week) newSessionCount += 1
    }
  }
  return query({
    month_start: monthStart,
    session_count: targets.length,
    status_counts: {
      SCHEDULED: statusCount('SCHEDULED'),
      IN_PROGRESS: statusCount('IN_PROGRESS'),
      COMPLETED: statusCount('COMPLETED'),
      CANCELLED: statusCount('CANCELLED'),
    },
    session_student_count: targets.reduce((sum, item) => sum + (item.session_students?.length || 0), 0),
    assessment_count: 0,
    session_staff_count: targets.reduce((sum, item) => sum + (item.session_staff?.length || 0), 0),
    staff_replacement_count: 0,
    attendance_count: attendance.filter((item) => targetIds.has(item.session_id)).length,
    timesheet_count: timesheets.filter((item) => targetIds.has(item.session_id)).length,
    payroll_item_count: 0,
    new_session_count: newSessionCount,
  })
}
export async function replaceMonthWithWeekTemplate(monthStart: string, slots: any[]) {
  await query(true)
  const month = monthStart.slice(0, 7)
  const targets = sessions.filter((item) => sessionMonth(item) === month)
  const targetIds = new Set(targets.map((item) => item.id))
  const deletedStatusCounts = {
    SCHEDULED: targets.filter((item) => item.status === 'SCHEDULED').length,
    IN_PROGRESS: targets.filter((item) => item.status === 'IN_PROGRESS').length,
    COMPLETED: targets.filter((item) => item.status === 'COMPLETED').length,
    CANCELLED: targets.filter((item) => item.status === 'CANCELLED').length,
  }
  const deletedAttendanceCount = attendance.filter((item) => targetIds.has(item.session_id)).length
  const deletedTimesheetCount = timesheets.filter((item) => targetIds.has(item.session_id)).length
  sessions.splice(0, sessions.length, ...sessions.filter((item) => !targetIds.has(item.id)))
  attendance.splice(0, attendance.length, ...attendance.filter((item) => !targetIds.has(item.session_id)))
  timesheets.splice(0, timesheets.length, ...timesheets.filter((item) => !targetIds.has(item.session_id)))

  const [year, monthNumber] = month.split('-').map(Number)
  const monthLength = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  let createdSessions = 0
  for (let day = 1; day <= monthLength; day += 1) {
    const date = `${month}-${String(day).padStart(2, '0')}`
    const weekday = new Date(Date.UTC(year, monthNumber - 1, day)).getUTCDay() || 7
    for (const slot of slots.filter((item) => item.day_of_week === weekday)) {
      const classRow = classes.find((item) => item.id === slot.class_id)
      const roster = memberships.filter((item) => item.class_id === slot.class_id
        && item.status === 'ACTIVE' && item.start_date <= date && (!item.end_date || item.end_date >= date))
      const id = `qa-template-session-${month.replace('-', '')}-${createdSessions + 1}`
      const session = {
        id,
        class_id: slot.class_id,
        recurrence_schedule_id: null,
        recurrence_occurrence_date: null,
        manual_schedule: true,
        scheduled_start_at: `${date}T${slot.start_time}:00+07:00`,
        scheduled_end_at: `${date}T${slot.end_time}:00+07:00`,
        status: 'SCHEDULED',
        room: slot.room,
        session_note: null,
        classes: classRow,
        class_schedules: null,
        session_staff: slot.staff_ids.map((staffId: string) => ({ staff_id: staffId, assignment_role: 'TEACHER', staff: teachers.find((teacher) => teacher.id === staffId) })),
        session_students: roster.map((membership) => ({ student_id: membership.student_id })),
      }
      sessions.push(session)
      createdSessions += 1
    }
  }
  return {
    month_start: monthStart,
    deleted_sessions: targets.length,
    deleted_status_counts: deletedStatusCounts,
    deleted_session_students: targets.reduce((sum, item) => sum + (item.session_students?.length || 0), 0),
    deleted_session_staff: targets.reduce((sum, item) => sum + (item.session_staff?.length || 0), 0),
    deleted_staff_replacements: 0,
    deleted_attendances: deletedAttendanceCount,
    deleted_timesheets: deletedTimesheetCount,
    deleted_payroll_items: 0,
    created_sessions: createdSessions,
  }
}
export async function previewMonthWeekTemplateAddition(monthStart: string, slots: any[], range: 'FULL_MONTH' | 'REMAINING_DAYS', duplicateAction: 'OVERWRITE_SAFE' | 'SKIP', sameDayConflictPolicy?: 'EXISTING' | 'BLOCK_DIFFERENT_SLOT') {
  await query(true)
  const month = monthStart.slice(0, 7)
  const [year, monthNumber] = month.split('-').map(Number)
  const monthLength = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  const todayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
  let createCount = 0
  let updateCount = 0
  let overwriteableDuplicates = 0
  let recurringDuplicates = 0
  let skippedDuplicates = 0
  let protectedDuplicates = 0
  const blockers: Array<{ date: string; class_id: string; code: string; message: string }> = []
  const matches: Array<{ date: string; class_id: string; action: 'BLOCKED'; reason: string }> = []
  for (let day = 1; day <= monthLength; day += 1) {
    const date = `${month}-${String(day).padStart(2, '0')}`
    const weekday = new Date(Date.UTC(year, monthNumber - 1, day)).getUTCDay() || 7
    for (const slot of slots.filter((item) => item.day_of_week === weekday)) {
      const start = `${date}T${slot.start_time}:00+07:00`
      const end = `${date}T${slot.end_time}:00+07:00`
      if (range === 'REMAINING_DAYS' && (date < todayKey || Date.parse(start) <= Date.now())) continue
      const exact = sessions.filter((item) => item.class_id === slot.class_id
        && item.scheduled_start_at === start && item.scheduled_end_at === end)
      if (exact.length) {
        const safe = exact[0].status === 'SCHEDULED' && Date.parse(start) > Date.now()
          && !attendance.some((item) => item.session_id === exact[0].id)
          && !timesheets.some((item) => item.session_id === exact[0].id)
        if (safe) {
          overwriteableDuplicates += 1
          if (duplicateAction === 'OVERWRITE_SAFE') updateCount += 1
          else skippedDuplicates += 1
        } else protectedDuplicates += 1
        continue
      }
      if (sameDayConflictPolicy === 'BLOCK_DIFFERENT_SLOT'
        && (sessions.some((item) => item.class_id === slot.class_id && item.scheduled_start_at.slice(0, 10) === date)
          || schedules.some((schedule) => schedule.class_id === slot.class_id
            && schedule.status === 'ACTIVE' && schedule.reviewed_at
            && schedule.day_of_week === weekday
            && (schedule.start_time.slice(0, 5) !== slot.start_time || schedule.end_time.slice(0, 5) !== slot.end_time)))) {
        blockers.push({ date, class_id: slot.class_id, code: 'SAME_DAY_DIFFERENT_SLOT', message: 'Lớp đã có buổi hoặc lịch lặp khác giờ trong cùng ngày.' })
        matches.push({ date, class_id: slot.class_id, action: 'BLOCKED', reason: 'SAME_DAY_DIFFERENT_SLOT' })
        continue
      }
      const recurring = schedules.some((schedule) => schedule.class_id === slot.class_id
        && schedule.status === 'ACTIVE' && schedule.day_of_week === weekday
        && schedule.start_time.slice(0, 5) === slot.start_time
        && schedule.end_time.slice(0, 5) === slot.end_time)
      if (recurring && Date.parse(start) > Date.now()) {
        recurringDuplicates += 1
        if (duplicateAction === 'OVERWRITE_SAFE') createCount += 1
        else skippedDuplicates += 1
      } else createCount += 1
    }
  }
  return query({
    month_start: monthStart, range, create_count: createCount, update_count: updateCount,
    overwriteable_duplicate_count: overwriteableDuplicates, recurring_duplicate_count: recurringDuplicates,
    skipped_duplicate_count: skippedDuplicates, protected_duplicate_count: protectedDuplicates,
    blockers, matches,
  })
}
export async function addMonthWithWeekTemplate(monthStart: string, slots: any[], range: 'FULL_MONTH' | 'REMAINING_DAYS', duplicateAction: 'OVERWRITE_SAFE' | 'SKIP', sameDayConflictPolicy?: 'EXISTING' | 'BLOCK_DIFFERENT_SLOT') {
  await query(true)
  const preview = await previewMonthWeekTemplateAddition(monthStart, slots, range, duplicateAction, sameDayConflictPolicy)
  return {
    month_start: monthStart, range, created_sessions: preview.create_count,
    updated_sessions: preview.update_count, skipped_duplicates: preview.skipped_duplicate_count,
    protected_duplicates: preview.protected_duplicate_count,
  }
}
export async function getMonthWeekScheduleTemplate(monthStart: string) {
  const slots = monthScheduleTemplates.get(monthStart)
  return query(slots ? { month_start: monthStart, slots } : null)
}
export async function previewMonthWeekScheduleImport(monthStart: string, slots: any[]) {
  await query(true)
  const [year, monthNumber] = monthStart.slice(0, 7).split('-').map(Number)
  const monthLength = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  let occurrences = 0
  for (let day = 1; day <= monthLength; day += 1) {
    const weekday = new Date(Date.UTC(year, monthNumber - 1, day)).getUTCDay() || 7
    occurrences += slots.filter((slot) => slot.day_of_week === weekday).length
  }
  const saved = monthScheduleTemplates.get(monthStart) || []
  const hasSameTemplate = JSON.stringify(saved) === JSON.stringify(slots)
  return {
    month_start: monthStart,
    create_count: hasSameTemplate ? 0 : occurrences,
    update_count: hasSameTemplate ? occurrences : 0,
    cancel_future_count: 0,
    preserve_history_count: 0,
    blockers: [],
    actions: [],
  }
}
export async function importMonthWeekSchedule(monthStart: string, slots: any[]) {
  await query(true)
  const preview = await previewMonthWeekScheduleImport(monthStart, slots)
  monthScheduleTemplates.set(monthStart, structuredClone(slots))
  return {
    month_start: monthStart,
    created_sessions: preview.create_count,
    updated_sessions: preview.update_count,
    cancelled_sessions: preview.cancel_future_count,
    preserved_sessions: preview.preserve_history_count,
    slot_count: slots.length,
  }
}
export async function updateSessionTeachers(input: any) {
  const row = sessions.find((item) => item.id === input.session_id)
  if (!row) return {}
  const previous = new Map((row.session_staff || []).map((assignment: any) => [assignment.staff_id, assignment]))
  const attendanceFinalized = row.status === 'COMPLETED'
    && (row.session_staff || []).some((assignment: any) => assignment.timesheet_eligible !== null && assignment.timesheet_eligible !== undefined)
  row.session_staff = input.staff_ids.map((id: string) => previous.has(id)
    ? previous.get(id)
    : {
      staff_id: id,
      assignment_role: 'TEACHER',
      timesheet_eligible: attendanceFinalized ? false : null,
      staff: teachers.find((item) => item.id === id),
    })
  return { session_id: input.session_id, staff_ids: input.staff_ids, attendance_finalized: attendanceFinalized }
}
export async function startSession(id: string) { const row = sessions.find((item) => item.id === id); if (row) row.status = 'IN_PROGRESS' }
export async function completeSession(id: string) { const row = sessions.find((item) => item.id === id); if (row) row.status = 'COMPLETED' }
export async function updateSessionLearning(input: any) {
  const session = sessions.find((item) => item.id === input.session_id)
  if (session) { session.session_note = input.session_note; if (input.lesson_youtube_url !== undefined) session.lesson_youtube_url = input.lesson_youtube_url || null }
  for (const change of input.students || []) {
    const existing = attendance.find((item) => item.session_id === input.session_id && item.student_id === change.student_id)
    if (existing) Object.assign(existing, change)
    else attendance.push({ id: `qa-attendance-${Date.now()}-${change.student_id}`, session_id: input.session_id, ...change })
  }
}
export async function askStudentAI(input: any) { return { answer: `QA- Mình sẽ hướng dẫn từng bước${input.session_id ? ' theo bài đã chọn' : ''}.` } }
export async function optimizeTeacherComment(comment: string) {
  return { optimized_comment: `QA- Gợi ý diễn đạt: ${comment.trim().replace(/[.!?]+$/u, '')} với lời nhận xét rõ ràng và tích cực hơn.` }
}
export async function submitTimesheet(input: any) { const row = { id: `qa-timesheet-${Date.now()}`, session_id: input.session_id, staff_id: 'qa-teacher-1', status: 'PENDING', submitted_at: new Date().toISOString(), approved_at: null, approved_by: null, rejection_reason: null, notes: input.notes, sessions: sessions.find((item) => item.id === input.session_id), staff: teachers[0] }; timesheets.unshift(row); return row }
export async function submitParentFeedback(input: any) {
  await query(true)
  const { website: _website, ...submission } = input
  parentFeedback.unshift({ id: `qa-parent-feedback-${Date.now()}`, ...submission, created_at: new Date().toISOString() })
  return { accepted: true as const }
}
export async function reviewTimesheet(input: any) { const row = timesheets.find((item) => item.id === input.timesheet_id); if (row) { row.status = input.approve ? 'APPROVED' : 'REJECTED'; row.rejection_reason = input.reason || null }; return row }
export async function updateTimesheetStatus(input: any) {
  await query(true)
  const row = timesheets.find((item) => item.id === input.timesheet_id)
  if (row) {
    row.status = input.status
    row.rejection_reason = input.status === 'REJECTED' ? input.reason : null
  }
  return { timesheet_id: input.timesheet_id, status: input.status, changed: Boolean(row) }
}
export async function bulkApproveTimesheetsForMonth(month_key: string) {
  await query(true)
  const pending = timesheets.filter((row) => row.status === 'PENDING'
    && row.sessions?.scheduled_start_at?.startsWith(month_key))
  pending.forEach((row) => { row.status = 'APPROVED' })
  return { month_key, timesheets_approved: pending.length }
}
export async function syncTimesheetsFromSchedule(month_key: string) {
  await query(true)
  return {
    month_key, sessions_completed: 0, sessions_synced: 0, sessions_skipped_incomplete: 0,
    sessions_skipped_without_teacher: 0, timesheets_created_approved: 0, timesheets_approved: 0,
    timesheets_revoked: 0, timesheets_rejected: 0, timesheets_preserved: 0, teacher_eligibility_updated: 0,
  }
}
export async function updateMyStaffProfile(input: any) { Object.assign(teachers[0], input) }
