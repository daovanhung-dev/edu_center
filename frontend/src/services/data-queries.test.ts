import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockState = vi.hoisted(() => ({
  selections: [] as Array<{ table: string; columns: string }>,
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
  responses: {} as Record<string, unknown>,
  rpcCalls: [] as Array<{ name: string; args: unknown }>,
  rpcResponses: {} as Record<string, { data: unknown; error: Error | null }>,
  invokeFunction: vi.fn(),
}))

vi.mock('./supabase', () => ({
  supabase: {
    rpc(name: string, args: unknown) {
      mockState.rpcCalls.push({ name, args })
      return Promise.resolve(mockState.rpcResponses[name] ?? { data: [], error: null })
    },
    from(table: string) {
      const query: any = {
        rangeArgs: null as [number, number] | null,
        queryFilters: [] as Array<{ method: string; args: unknown[] }>,
        select(columns: string) {
          mockState.selections.push({ table, columns })
          return query
        },
        eq(...args: unknown[]) { mockState.calls.push({ table, method: 'eq', args }); return query },
        gte(...args: unknown[]) { query.queryFilters.push({ method: 'gte', args }); mockState.calls.push({ table, method: 'gte', args }); return query },
        in(...args: unknown[]) { query.queryFilters.push({ method: 'in', args }); mockState.calls.push({ table, method: 'in', args }); return query },
        lte(...args: unknown[]) { mockState.calls.push({ table, method: 'lte', args }); return query },
        lt(...args: unknown[]) { query.queryFilters.push({ method: 'lt', args }); mockState.calls.push({ table, method: 'lt', args }); return query },
        is(...args: unknown[]) { mockState.calls.push({ table, method: 'is', args }); return query },
        or(...args: unknown[]) { mockState.calls.push({ table, method: 'or', args }); return query },
        order(...args: unknown[]) { mockState.calls.push({ table, method: 'order', args }); return query },
        range(...args: [number, number]) { query.rangeArgs = args; mockState.calls.push({ table, method: 'range', args }); return query },
        limit() { return query },
        maybeSingle() { return query },
        then(resolve: (value: { data: unknown; error: null }) => unknown, reject?: (reason: unknown) => unknown) {
          const data = mockState.responses[table] ?? []
          let filtered = Array.isArray(data) ? data : data
          if (table === 'sessions' && Array.isArray(filtered)) {
            const dateFilters = query.queryFilters.filter((item) =>
              (item.method === 'gte' || item.method === 'lt') && item.args[0] === 'scheduled_start_at')
            filtered = filtered.filter((row) => dateFilters.every((filter) => {
              const sessionStart = new Date((row as { scheduled_start_at: string }).scheduled_start_at).getTime()
              const bound = new Date(String(filter.args[1])).getTime()
              return filter.method === 'gte' ? sessionStart >= bound : sessionStart < bound
            }))
          }
          if (table === 'session_students' && Array.isArray(filtered)) {
            const sessionIds = query.queryFilters.find((item) => item.method === 'in' && item.args[0] === 'session_id')?.args[1] as string[] | undefined
            if (sessionIds) filtered = filtered.filter((row) => sessionIds.includes((row as { session_id: string }).session_id))
          }
          const ranged = Array.isArray(filtered) && query.rangeArgs
            ? filtered.slice(query.rangeArgs[0], query.rangeArgs[1] + 1)
            : filtered
          return Promise.resolve({ data: ranged, error: null }).then(resolve, reject)
        },
      }
      return query
    },
  },
}))

vi.mock('./edge-functions', () => ({ invokeFunction: mockState.invokeFunction }))

import { getClassActiveRosterSize, getClassRosterForExport, getMonthlyFinanceSummary, getMonthlyLearningSummary, getMonthlySummary, getMonthlyTuitionAudit, getMyAttendance, getMySessions, getMyTimesheets, getParentFeedbackDetail, getParentFeedbackList, getSessionRosterProtection, getSessionsForMonth, getSessionAttendanceSummaries, getSessionStudents, getStudentCurrentClasses, getStudentHistory, getStudentIntakeDuplicateIdentities, getStudentsCurrentClassSummaries, getTimesheets } from './data-queries'

const assignedStaffRelation = 'staff!session_staff_staff_id_fkey('

describe('session staff PostgREST relations', () => {
  beforeEach(() => {
    mockState.selections.length = 0
    mockState.calls.length = 0
    mockState.rpcCalls.length = 0
    mockState.responses = {}
    mockState.rpcResponses = {}
    mockState.invokeFunction.mockReset().mockResolvedValue([])
  })

  it('uses the assigned staff foreign key when loading sessions', async () => {
    mockState.responses.sessions = [{ id: 'qa-session', session_staff: [] }]
    await getMySessions()

    const selection = mockState.selections.find((item) => item.table === 'sessions')
    expect(selection?.columns).toContain(assignedStaffRelation)
    expect(selection?.columns).toContain('classes(id,code,name,subjects(name),grades(name))')
    expect(selection?.columns).toContain('lesson_youtube_url')
    expect(selection?.columns).toContain('subjects(name)')
    expect(selection?.columns).toContain('room')
    expect(selection?.columns).not.toContain('classes(id,code,name)')
    expect(selection?.columns).not.toContain('manual_schedule')
    expect(selection?.columns).not.toContain('staff_assignment_override')
    expect(selection?.columns).not.toContain('timesheet_eligible')
    expect(mockState.invokeFunction).toHaveBeenCalledWith('admin-session-teachers', {
      operation: 'read_eligibility',
      session_ids: ['qa-session'],
    })
  })

  it('merges timesheet eligibility returned by the scoped Edge Function', async () => {
    mockState.responses.sessions = [{
      id: 'qa-session',
      session_staff: [
        { staff_id: 'qa-teacher-1', assignment_role: 'TEACHER' },
        { staff_id: 'qa-teacher-2', assignment_role: 'TEACHER' },
      ],
    }]
    mockState.invokeFunction.mockResolvedValue([
      { session_id: 'qa-session', staff_id: 'qa-teacher-1', timesheet_eligible: false },
      { session_id: 'qa-session', staff_id: 'qa-teacher-2', timesheet_eligible: null },
    ])

    await expect(getMySessions()).resolves.toMatchObject([{
      id: 'qa-session',
      session_staff: [
        { staff_id: 'qa-teacher-1', timesheet_eligible: false },
        { staff_id: 'qa-teacher-2', timesheet_eligible: null },
      ],
    }])
  })

  it('surfaces a failure from the permission-scoped eligibility Edge Function', async () => {
    mockState.responses.sessions = [{ id: 'qa-session', session_staff: [] }]
    mockState.invokeFunction.mockRejectedValue(new Error('QA eligibility read failure'))

    await expect(getMySessions()).rejects.toThrow('QA eligibility read failure')
  })

  it('does not call the eligibility function when no sessions are visible', async () => {
    mockState.responses.sessions = []

    await expect(getMySessions()).resolves.toEqual([])
    expect(mockState.invokeFunction).not.toHaveBeenCalled()
  })

  it('uses the assigned staff foreign key in attendance history', async () => {
    await getMyAttendance()

    const selection = mockState.selections.find((item) => item.table === 'student_attendances')
    expect(selection?.columns).toContain(assignedStaffRelation)
  })

  it('uses the assigned staff foreign key in student history', async () => {
    mockState.responses.sessions = [{
      id: 'qa-session',
      class_id: 'qa-class',
      scheduled_start_at: '2026-09-30T10:00:00.000Z',
      scheduled_end_at: '2026-09-30T12:00:00.000Z',
      status: 'COMPLETED',
      session_note: null,
      classes: null,
      session_students: [],
      session_staff: [],
    }]

    await getStudentHistory('qa-student')

    const selection = mockState.selections.find((item) => item.table === 'sessions')
    expect(selection?.columns).toContain(assignedStaffRelation)
  })
})

describe('previous month schedule source query', () => {
  beforeEach(() => {
    mockState.selections.length = 0
    mockState.calls.length = 0
    mockState.responses = {}
    mockState.invokeFunction.mockReset().mockResolvedValue([])
  })

  it('reads every session in the HCMC month through paginated Data API queries', async () => {
    mockState.responses.sessions = [{
      id: 'qa-session-1',
      class_id: 'qa-class-1',
      scheduled_start_at: '2026-11-30T18:00:00+07:00',
      scheduled_end_at: '2026-11-30T19:00:00+07:00',
      status: 'COMPLETED',
      session_staff: [],
    }]

    await expect(getSessionsForMonth('2026-11-01')).resolves.toHaveLength(1)

    expect(mockState.selections.find((item) => item.table === 'sessions')?.columns)
      .toContain('session_staff(staff_id,assignment_role,staff!session_staff_staff_id_fkey')
    expect(mockState.calls.filter((call) => call.table === 'sessions' && call.method === 'gte'))
      .toEqual([{ table: 'sessions', method: 'gte', args: ['scheduled_start_at', '2026-10-31T17:00:00.000Z'] }])
    expect(mockState.calls.filter((call) => call.table === 'sessions' && call.method === 'lt'))
      .toEqual([{ table: 'sessions', method: 'lt', args: ['scheduled_start_at', '2026-11-30T17:00:00.000Z'] }])
    expect(mockState.calls.some((call) => call.method === 'range')).toBe(true)
    expect(mockState.invokeFunction).not.toHaveBeenCalled()
    expect(mockState.rpcCalls).toEqual([])
  })

  it('rejects a non-month-start date before querying', async () => {
    await expect(getSessionsForMonth('2026-11-02')).rejects.toThrow('Invalid month start')
    expect(mockState.selections).toEqual([])
  })
})

describe('monthly summary query', () => {
  beforeEach(() => {
    mockState.selections.length = 0
    mockState.calls.length = 0
    mockState.responses = {}
    mockState.rpcCalls.length = 0
    mockState.invokeFunction.mockReset().mockResolvedValue([])
  })

  it('reads the selected Ho Chi Minh month and roster attendance through paginated Data API queries', async () => {
    mockState.responses.sessions = [
      { id: 'qa-session-completed', class_id: 'qa-class-1', status: 'COMPLETED', scheduled_start_at: '2026-02-01T10:00:00+07:00', classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' } },
      { id: 'qa-session-cancelled', class_id: 'qa-class-2', status: 'CANCELLED', scheduled_start_at: '2026-02-02T10:00:00+07:00', classes: { id: 'qa-class-2', code: 'QA-2', name: 'QA English' } },
    ]
    mockState.responses.session_students = [
      { session_id: 'qa-session-completed', student_id: 'qa-student-1', student_attendances: [{ id: 'qa-attendance', status: 'PRESENT' }] },
    ]

    const summary = await getMonthlySummary('2026-02')

    expect(summary.sessionCounts).toEqual({ SCHEDULED: 0, IN_PROGRESS: 0, COMPLETED: 1, CANCELLED: 1 })
    expect(summary.attendanceCounts.PRESENT).toBe(1)
    expect(mockState.calls).toContainEqual({ table: 'sessions', method: 'gte', args: ['scheduled_start_at', '2026-01-31T17:00:00.000Z'] })
    expect(mockState.calls).toContainEqual({ table: 'sessions', method: 'lt', args: ['scheduled_start_at', '2026-02-28T17:00:00.000Z'] })
    expect(mockState.selections.find((item) => item.table === 'sessions')?.columns).toContain('scheduled_end_at')
    expect(mockState.selections.find((item) => item.table === 'session_students')?.columns)
      .toBe('session_id,student_id,students(id,student_code,full_name),student_attendances(id,status,homework_score)')
    expect(mockState.calls).not.toContainEqual(expect.objectContaining({ table: 'session_students', method: 'in', args: expect.arrayContaining([expect.arrayContaining(['qa-session-cancelled'])]) }))
    expect(mockState.selections.find((item) => item.table === 'session_staff')?.columns).toBe('session_id,staff_id,assignment_role,staff!session_staff_staff_id_fkey(id,staff_code,full_name)')
    expect(mockState.selections.some((item) => item.table === 'monthly_finance_student_rates')).toBe(true)
    expect(mockState.selections.some((item) => item.table === 'monthly_finance_staff_rates')).toBe(true)
    expect(mockState.selections.some((item) => item.table === 'monthly_finance_entries')).toBe(true)
    expect(mockState.rpcCalls).toEqual([])
  })

  it('loads learning charts without requesting financial tables or staff assignments', async () => {
    mockState.responses.sessions = [{
      id: 'qa-session-learning', class_id: 'qa-class-1', status: 'COMPLETED', scheduled_start_at: '2026-02-03T10:00:00+07:00',
      classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' },
    }]
    mockState.responses.session_students = [{
      session_id: 'qa-session-learning', student_id: 'qa-student-1',
      students: { id: 'qa-student-1', student_code: 'QA-S1', full_name: 'QA An' },
      student_attendances: [{ status: 'PRESENT', homework_score: 8 }],
    }]

    const summary = await getMonthlyLearningSummary('2026-02')

    expect(summary.students[0]).toMatchObject({
      id: 'qa-student-1', name: 'QA An', completedSessionCount: 1, attendanceRate: 1,
      homeworkScoreAverage: 8, homeworkScoreCount: 1,
    })
    expect(mockState.selections.some(({ table }) => table.startsWith('monthly_finance_'))).toBe(false)
    expect(mockState.selections.some(({ table }) => table === 'session_staff')).toBe(false)
  })

  it('loads finance tuition using student roster and current student status', async () => {
    mockState.responses.sessions = [{
      id: 'qa-session-finance', class_id: 'qa-class-1', status: 'COMPLETED', scheduled_start_at: '2026-11-03T10:00:00+07:00', scheduled_end_at: '2026-11-03T11:00:00+07:00',
      classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' },
    }, {
      id: 'qa-session-finance-next', class_id: 'qa-class-1', status: 'SCHEDULED', scheduled_start_at: '2026-12-03T10:00:00+07:00',
      classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' },
    }]
    mockState.responses.class_memberships = [{
      class_id: 'qa-class-1', student_id: 'qa-student-1', start_date: '2026-11-01', end_date: null, status: 'ACTIVE',
      students: { id: 'qa-student-1', student_code: 'QA-S1', full_name: 'QA An', status: 'ACTIVE' },
      classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' },
    }]
    mockState.responses.session_students = [
      { session_id: 'qa-session-finance', student_id: 'qa-student-1', student_attendances: [{ status: 'EXCUSED' }] },
      { session_id: 'qa-session-finance-next', student_id: 'qa-student-1' },
    ]
    mockState.responses.monthly_finance_tuition_class_rates = [{ id: 'qa-class-rate', class_id: 'qa-class-1', session_fee: 100 }]
    mockState.responses.session_staff = [{
      session_id: 'qa-session-finance', staff_id: 'qa-teacher-1', assignment_role: 'TEACHER', staff: { id: 'qa-teacher-1', staff_code: 'QA-T1', full_name: 'QA Teacher' },
    }]

    const summary = await getMonthlyFinanceSummary('2026-11')

    expect(summary.staffPays[0]).toMatchObject({ staffName: 'QA Teacher', sessionCount: 1 })
    expect(summary.staffSessions[0]).toMatchObject({
      sessionId: 'qa-session-finance', scheduledEndAt: '2026-11-03T11:00:00+07:00', assignmentRole: 'TEACHER',
    })
    expect(summary.studentFees[0]).toMatchObject({ studentId: 'qa-student-1', eligibleSessionCount: 1, totalSessionCount: 1, amountDue: 100 })
    expect(mockState.selections.find(({ table }) => table === 'class_memberships')?.columns)
      .toContain('students(id,student_code,full_name,status)')
    expect(mockState.selections.some(({ table, columns }) => table === 'session_students'
      && columns === 'session_id,student_id,students(id,student_code,full_name),student_attendances(id,status,homework_score)')).toBe(true)
    expect(mockState.selections.some(({ table, columns }) => table === 'session_students' && columns === 'session_id,student_id')).toBe(true)
    expect(mockState.calls).toContainEqual({ table: 'sessions', method: 'gte', args: ['scheduled_start_at', '2026-11-30T17:00:00.000Z'] })
  })

  it('loads a fresh tuition audit with all session rows and eligibility reasons', async () => {
    mockState.responses.sessions = [
      { id: 'qa-audit-completed', class_id: 'qa-class-1', status: 'COMPLETED', scheduled_start_at: '2026-11-05T10:00:00+07:00', classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' } },
      { id: 'qa-audit-scheduled', class_id: 'qa-class-1', status: 'SCHEDULED', scheduled_start_at: '2026-11-12T10:00:00+07:00', classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' } },
    ]
    mockState.responses.class_memberships = [{
      class_id: 'qa-class-1', student_id: 'qa-student-1', start_date: '2026-11-01', end_date: null, status: 'ACTIVE',
      students: { id: 'qa-student-1', student_code: 'QA-S1', full_name: 'QA An', status: 'ACTIVE' },
      classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' },
    }]
    mockState.responses.session_students = [{ session_id: 'qa-audit-completed', student_id: 'qa-student-1' }]
    mockState.responses.monthly_finance_tuition_class_rates = [{ id: 'qa-class-rate', class_id: 'qa-class-1', session_fee: 125 }]

    const result = await getMonthlyTuitionAudit('2026-11')

    expect(result.summary.studentFees[0]).toMatchObject({ eligibleSessionCount: 1, amountDue: 125 })
    expect(result.students[0]?.sessions).toEqual(expect.arrayContaining([
      expect.objectContaining({ sessionId: 'qa-audit-completed', decision: 'SERVICE_INCLUDED' }),
      expect.objectContaining({ sessionId: 'qa-audit-scheduled', decision: 'SERVICE_EXCLUDED', reason: 'SESSION_NOT_COMPLETED' }),
    ]))
    expect(mockState.selections.some(({ table }) => table === 'session_students')).toBe(true)
    expect(mockState.rpcCalls).toEqual([])
  })

  it('loads class tuition rates and student discounts from the November 2026 model', async () => {
    mockState.responses.sessions = [{
      id: 'qa-class-session', class_id: 'qa-class-1', status: 'COMPLETED',
      scheduled_start_at: '2026-11-05T10:00:00+07:00',
      classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' },
    }]
    mockState.responses.class_memberships = [{
      class_id: 'qa-class-1', student_id: 'qa-student-1', start_date: '2026-11-01', end_date: null, status: 'ACTIVE',
      students: { id: 'qa-student-1', student_code: 'QA-S-1', full_name: 'QA An', status: 'ACTIVE' },
      classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' },
    }]
    mockState.responses.session_students = [{ session_id: 'qa-class-session', student_id: 'qa-student-1' }]
    mockState.responses.monthly_finance_student_rates = [
      { id: 'qa-legacy-rate', class_id: 'qa-class-1', student_id: 'qa-student-1', monthly_fee: 900000 },
    ]
    mockState.responses.monthly_finance_tuition_class_rates = [
      { id: 'qa-class-rate', class_id: 'qa-class-1', session_fee: 101 },
    ]
    mockState.responses.monthly_finance_tuition_student_discounts = [
      { class_id: 'qa-class-1', student_id: 'qa-student-1', discount_percent: 0 },
    ]

    const summary = await getMonthlySummary('2026-11')

    expect(summary.studentFees[0]).toMatchObject({
      billingModel: 'CLASS_SESSION', sessionFee: 101, discountPercent: 0, eligibleSessionCount: 1, amountDue: 101,
    })
    expect(mockState.selections.some((item) => item.table === 'monthly_finance_tuition_class_rates')).toBe(true)
    expect(mockState.selections.some((item) => item.table === 'monthly_finance_tuition_student_discounts')).toBe(true)
    expect(summary.studentFees[0]?.amountDue).not.toBe(900000)
    expect(mockState.rpcCalls).toEqual([])
  })

  it('uses actual next-month roster and prior-month EXCUSED attendance for unconfirmed prepayment', async () => {
    mockState.responses.sessions = [
      { id: 'qa-nov-completed', class_id: 'qa-class-1', status: 'COMPLETED', scheduled_start_at: '2026-11-03T10:00:00+07:00', classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' } },
      { id: 'qa-dec-one', class_id: 'qa-class-1', status: 'SCHEDULED', scheduled_start_at: '2026-12-03T10:00:00+07:00', classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' } },
      { id: 'qa-dec-two', class_id: 'qa-class-1', status: 'SCHEDULED', scheduled_start_at: '2026-12-17T10:00:00+07:00', classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' } },
    ]
    mockState.responses.class_memberships = [{
      class_id: 'qa-class-1', student_id: 'qa-student-1', start_date: '2026-11-01', end_date: null, status: 'ACTIVE',
      students: { id: 'qa-student-1', student_code: 'QA-S1', full_name: 'QA An', status: 'ACTIVE' },
      classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' },
    }]
    mockState.responses.session_students = [
      { session_id: 'qa-nov-completed', student_id: 'qa-student-1', student_attendances: [{ status: 'EXCUSED' }] },
      { session_id: 'qa-dec-one', student_id: 'qa-student-1' },
      { session_id: 'qa-dec-two', student_id: 'qa-student-1' },
    ]
    mockState.responses.monthly_finance_tuition_class_rates = [{ id: 'qa-class-rate', class_id: 'qa-class-1', session_fee: 100 }]
    mockState.responses.monthly_finance_tuition_student_discounts = [{ class_id: 'qa-class-1', student_id: 'qa-student-1', discount_percent: 0 }]
    mockState.responses.monthly_finance_tuition_class_settings = [{ class_id: 'qa-class-1', collection_mode: 'PREPAID', schedule_confirmed_at: null }]

    const summary = await getMonthlyFinanceSummary('2026-11')

    expect(summary.studentFees[0]).toMatchObject({
      collectionMode: 'PREPAID', serviceMonthKey: '2026-12', eligibleSessionCount: 2,
      makeupSessionCount: 1, billableSessionCount: 1, amountDue: 100, isProvisional: true,
    })
    expect(summary.tuitionDueTotal).toBe(0)
    expect(summary.tuitionClasses[0]).toMatchObject({ activeStudentCount: 1, sessionCount: 2, provisionalAmount: 100, amountDue: 0 })
    expect(mockState.selections.some(({ table }) => table === 'monthly_finance_tuition_class_settings')).toBe(true)
    expect(mockState.calls).toContainEqual({ table: 'sessions', method: 'gte', args: ['scheduled_start_at', '2026-11-30T17:00:00.000Z'] })
  })
})

describe('session attendance PostgREST relation', () => {
  beforeEach(() => {
    mockState.selections.length = 0
    mockState.calls.length = 0
    mockState.responses = {}
  })

  it('normalizes object, array, and null attendance relations while preserving the source shape', async () => {
    const savedAttendance = { id: 'qa-attendance-1', status: 'PRESENT', homework_score: 8 }
    mockState.responses.session_students = [
      { id: 'qa-roster-1', student_id: 'qa-student-1', student_attendances: savedAttendance },
      { id: 'qa-roster-2', student_id: 'qa-student-2', student_attendances: [{ id: 'qa-attendance-2', status: 'LATE' }] },
      { id: 'qa-roster-3', student_id: 'qa-student-3', student_attendances: null },
      { id: 'qa-roster-4', student_id: 'qa-student-4', student_attendances: [] },
    ]

    const rows = await getSessionStudents('qa-session')

    expect(rows.map((row) => row.student_attendances)).toEqual([
      [savedAttendance],
      [{ id: 'qa-attendance-2', status: 'LATE' }],
      [],
      [],
    ])
    expect(rows.map((row) => row.attendance_relation_shape)).toEqual(['object', 'array', 'empty', 'empty'])
    expect(mockState.calls).toContainEqual({ table: 'session_students', method: 'eq', args: ['session_id', 'qa-session'] })
    const rosterSelection = mockState.selections.find((selection) => selection.table === 'session_students')
    expect(rosterSelection?.columns).toContain('assessment_snapshot')
    expect(rosterSelection?.columns).not.toContain('monthly_fee_snapshot')
    expect(rosterSelection?.columns).not.toContain('session_unit_value')
  })

  it('loads financial snapshot presence through the roster Edge Function without requesting values', async () => {
    mockState.invokeFunction.mockResolvedValue({
      session_id: 'qa-session',
      students: [{ student_id: 'qa-student-1', has_financial_snapshot: true }],
    })

    await expect(getSessionRosterProtection('qa-session', ['qa-student-1'])).resolves.toEqual({
      session_id: 'qa-session',
      students: [{ student_id: 'qa-student-1', has_financial_snapshot: true }],
    })
    expect(mockState.invokeFunction).toHaveBeenCalledWith('admin-session-roster', {
      operation: 'read_protection',
      session_id: 'qa-session',
      student_ids: ['qa-student-1'],
    })
  })

  it('counts attendance rows when the one-to-one relation is an object, array, or null', async () => {
    mockState.responses.session_students = [
      { session_id: 'qa-object', student_id: 'qa-s1', student_attendances: { id: 'qa-a1' } },
      { session_id: 'qa-array', student_id: 'qa-s2', student_attendances: [{ id: 'qa-a2' }] },
      { session_id: 'qa-array', student_id: 'qa-s3', student_attendances: [] },
      { session_id: 'qa-null', student_id: 'qa-s4', student_attendances: null },
    ]

    await expect(getSessionAttendanceSummaries(['qa-object', 'qa-array', 'qa-null'])).resolves.toEqual({
      'qa-object': { roster_count: 1, attendance_count: 1 },
      'qa-array': { roster_count: 2, attendance_count: 1 },
      'qa-null': { roster_count: 1, attendance_count: 0 },
    })
    expect(mockState.selections.find((item) => item.table === 'session_students')?.columns)
      .toBe('session_id,student_id,student_attendances(id)')
  })
})

describe('class roster summary query', () => {
  beforeEach(() => {
    mockState.selections.length = 0
    mockState.calls.length = 0
    mockState.responses = { class_memberships: [{ id: 'qa-membership' }] }
  })

  it('checks for an active roster without fetching student profile fields', async () => {
    await expect(getClassActiveRosterSize('qa-class')).resolves.toBe(1)

    const selection = mockState.selections.find((item) => item.table === 'class_memberships')
    expect(selection?.columns).toBe('id')
  })

  it('exports one row per student who is effective in the selected class today', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-08T04:00:00.000Z'))
    const currentStudent = {
      id: 'qa-student-current', student_code: 'QA-S-02', full_name: 'QA- Bảo An', phone: '0123456789',
      parent_name: 'QA- Phụ huynh', status: 'ACTIVE', created_at: '2026-10-01T08:00:00.000Z',
    }
    const sameDayStudent = {
      id: 'qa-student-today', student_code: 'QA-S-01', full_name: 'QA- An Bình', phone: null,
      parent_name: null, status: 'INACTIVE', created_at: '2026-10-02T08:00:00.000Z',
    }
    mockState.responses.class_memberships = [
      { class_id: 'qa-class', student_id: currentStudent.id, start_date: '2026-10-01', end_date: null, status: 'ACTIVE', students: currentStudent },
      { class_id: 'qa-class', student_id: currentStudent.id, start_date: '2026-10-02', end_date: '2026-10-08', status: 'ACTIVE', students: [currentStudent] },
      { class_id: 'qa-class', student_id: sameDayStudent.id, start_date: '2026-10-08', end_date: '2026-10-08', status: 'ACTIVE', students: sameDayStudent },
      { class_id: 'qa-class', student_id: 'qa-student-ended', start_date: '2026-10-01', end_date: '2026-10-07', status: 'ACTIVE', students: { ...currentStudent, id: 'qa-student-ended' } },
      { class_id: 'qa-class', student_id: 'qa-student-future', start_date: '2026-10-09', end_date: null, status: 'ACTIVE', students: { ...currentStudent, id: 'qa-student-future' } },
      { class_id: 'qa-class-other', student_id: 'qa-student-other-class', start_date: '2026-10-01', end_date: null, status: 'ACTIVE', students: { ...currentStudent, id: 'qa-student-other-class' } },
      { class_id: 'qa-class', student_id: 'qa-student-inactive-membership', start_date: '2026-10-01', end_date: null, status: 'INACTIVE', students: { ...currentStudent, id: 'qa-student-inactive-membership' } },
    ]

    try {
      const roster = await getClassRosterForExport('qa-class')
      expect(roster.map((student) => student.id)).toEqual(['qa-student-today', 'qa-student-current'])
      expect(roster[1]).toMatchObject({ student_code: 'QA-S-02', phone: '0123456789', parent_name: 'QA- Phụ huynh' })
      expect(mockState.calls).toContainEqual({ table: 'class_memberships', method: 'eq', args: ['class_id', 'qa-class'] })
      expect(mockState.calls).toContainEqual({ table: 'class_memberships', method: 'eq', args: ['status', 'ACTIVE'] })
      expect(mockState.calls).toContainEqual({ table: 'class_memberships', method: 'lte', args: ['start_date', '2026-10-08'] })
      expect(mockState.calls).toContainEqual({ table: 'class_memberships', method: 'or', args: ['end_date.is.null,end_date.gte.2026-10-08'] })
      expect(mockState.selections.find((item) => item.table === 'class_memberships')?.columns)
        .toContain('students(id,student_code,full_name,phone,parent_name,status,created_at)')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('current student classes', () => {
  beforeEach(() => {
    mockState.selections.length = 0
    mockState.calls.length = 0
    mockState.responses = {}
  })

  it('loads multiple effective class summaries and ignores future, ended, or inactive memberships', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-09T17:30:00.000Z'))
    mockState.responses.class_memberships = [
      { id: 'qa-membership-a', student_id: 'qa-student-1', class_id: 'qa-class-1', start_date: '2026-10-10', end_date: '2026-10-10', status: 'ACTIVE', classes: { id: 'qa-class-1', code: 'QA-A', name: 'QA Toán' } },
      { id: 'qa-membership-b', student_id: 'qa-student-1', class_id: 'qa-class-2', start_date: '2026-10-01', end_date: null, status: 'ACTIVE', classes: [{ id: 'qa-class-2', code: 'QA-B', name: 'QA Anh' }] },
      { id: 'qa-membership-duplicate', student_id: 'qa-student-1', class_id: 'qa-class-1', start_date: '2026-10-02', end_date: null, status: 'ACTIVE', classes: { id: 'qa-class-1', code: 'QA-A', name: 'QA Toán' } },
      { id: 'qa-membership-future', student_id: 'qa-student-1', class_id: 'qa-future', start_date: '2026-10-11', end_date: null, status: 'ACTIVE', classes: { id: 'qa-future', code: 'QA-F', name: 'QA Tương lai' } },
      { id: 'qa-membership-ended', student_id: 'qa-student-1', class_id: 'qa-ended', start_date: '2026-10-01', end_date: '2026-10-09', status: 'ACTIVE', classes: { id: 'qa-ended', code: 'QA-E', name: 'QA Đã kết thúc' } },
      { id: 'qa-membership-inactive', student_id: 'qa-student-1', class_id: 'qa-inactive', start_date: '2026-10-01', end_date: null, status: 'INACTIVE', classes: { id: 'qa-inactive', code: 'QA-I', name: 'QA Không hoạt động' } },
      { id: 'qa-membership-other', student_id: 'qa-student-outside', class_id: 'qa-other', start_date: '2026-10-01', end_date: null, status: 'ACTIVE', classes: { id: 'qa-other', code: 'QA-O', name: 'QA Ngoài truy vấn' } },
    ]

    try {
      const result = await getStudentsCurrentClassSummaries(['qa-student-1', 'qa-student-2'])
      expect(result['qa-student-1']).toEqual([
        { id: 'qa-class-1', code: 'QA-A', name: 'QA Toán' },
        { id: 'qa-class-2', code: 'QA-B', name: 'QA Anh' },
      ])
      expect(result['qa-student-2']).toEqual([])
      expect(mockState.calls).toContainEqual({ table: 'class_memberships', method: 'in', args: ['student_id', ['qa-student-1', 'qa-student-2']] })
      expect(mockState.calls).toContainEqual({ table: 'class_memberships', method: 'eq', args: ['status', 'ACTIVE'] })
      expect(mockState.calls).toContainEqual({ table: 'class_memberships', method: 'lte', args: ['start_date', '2026-10-10'] })
      expect(mockState.calls).toContainEqual({ table: 'class_memberships', method: 'or', args: ['end_date.is.null,end_date.gte.2026-10-10'] })
    } finally {
      vi.useRealTimers()
    }
  })

  it('includes current enrollment date and active schedules with assigned teachers in the detail result', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-10T03:00:00.000Z'))
    mockState.responses.class_memberships = [{
      id: 'qa-membership-1', student_id: 'qa-student-1', class_id: 'qa-class-1',
      start_date: '2026-10-01', end_date: null, status: 'ACTIVE',
      classes: { id: 'qa-class-1', code: 'QA-MATH', name: 'QA Toán', status: 'ACTIVE', subjects: [{ name: 'QA Môn Toán' }], grades: { name: 'QA Khối 7' } },
    }]
    mockState.responses.class_schedules = [
      { id: 'qa-schedule-active', class_id: 'qa-class-1', day_of_week: 2, start_time: '17:30:00', end_time: '19:00:00', room: 'QA-A1', status: 'ACTIVE', reviewed_at: null, class_schedule_staff: [{ staff_id: 'qa-teacher-1', staff: [{ id: 'qa-teacher-1', staff_code: 'QA-T-1', full_name: 'QA Giáo viên' }] }] },
      { id: 'qa-schedule-inactive', class_id: 'qa-class-1', day_of_week: 4, start_time: '17:30:00', end_time: '19:00:00', room: null, status: 'INACTIVE', reviewed_at: null, class_schedule_staff: [] },
    ]

    try {
      const [classRow] = await getStudentCurrentClasses('qa-student-1')
      expect(classRow).toMatchObject({
        id: 'qa-class-1', code: 'QA-MATH', name: 'QA Toán', membership_id: 'qa-membership-1',
        start_date: '2026-10-01', subject_name: 'QA Môn Toán', grade_name: 'QA Khối 7',
      })
      expect(classRow.schedules).toHaveLength(1)
      expect(classRow.schedules[0].class_schedule_staff?.[0].staff?.full_name).toBe('QA Giáo viên')
      expect(mockState.calls).toContainEqual({ table: 'class_schedules', method: 'in', args: ['class_id', ['qa-class-1']] })
      expect(mockState.calls).toContainEqual({ table: 'class_schedules', method: 'eq', args: ['status', 'ACTIVE'] })
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('student intake duplicate lookup', () => {
  beforeEach(() => {
    mockState.selections.length = 0
    mockState.calls.length = 0
    mockState.responses = {}
  })

  it('loads all existing student identities in stable pages', async () => {
    mockState.responses.students = Array.from({ length: 1001 }, (_, index) => ({
      id: `qa-student-${index + 1}`,
      student_code: `QA-${index + 1}`,
      full_name: `QA Student ${index + 1}`,
      phone: null,
    }))

    const students = await getStudentIntakeDuplicateIdentities()

    expect(students).toHaveLength(1001)
    expect(students[0].id).toBe('qa-student-1')
    expect(students.at(-1)?.id).toBe('qa-student-1001')
    expect(mockState.selections.find((item) => item.table === 'students')?.columns).toBe('id,student_code,full_name,phone')
    expect(mockState.calls.filter((item) => item.table === 'students' && item.method === 'range')).toEqual([
      { table: 'students', method: 'range', args: [0, 999] },
      { table: 'students', method: 'range', args: [1000, 1999] },
    ])
  })
})

describe('timesheet queries', () => {
  beforeEach(() => {
    mockState.selections.length = 0
    mockState.responses = {
      timesheets: [{
        id: 'qa-timesheet', session_id: 'qa-session', staff_id: 'qa-teacher', status: 'PENDING',
        submitted_at: '2026-09-30T10:00:00Z', approved_at: null, approved_by: null,
        rejection_reason: null, notes: 'QA note',
        sessions: [{ id: 'qa-session', class_id: 'qa-class', scheduled_start_at: '2026-09-30T10:00:00Z', scheduled_end_at: '2026-09-30T12:00:00Z', status: 'COMPLETED', classes: [{ id: 'qa-class', name: 'QA class' }] }],
        staff: [{ id: 'qa-teacher', staff_code: 'QA-T-1', full_name: 'QA Teacher' }],
      }],
    }
  })

  it('loads and normalizes own timesheets using the same RLS-protected table query', async () => {
    const rows = await getMyTimesheets()
    expect(rows).toHaveLength(1)
    expect(rows[0].sessions?.classes?.name).toBe('QA class')
    expect(rows[0].sessions?.class_id).toBe('qa-class')
    expect(rows[0].staff?.full_name).toBe('QA Teacher')
    expect(mockState.selections.find((item) => item.table === 'timesheets')?.columns).toContain('sessions(')
  })

  it('loads the admin review queue through the same RLS-protected query', async () => {
    await expect(getTimesheets()).resolves.toHaveLength(1)
    expect(mockState.selections.filter((item) => item.table === 'timesheets')).toHaveLength(1)
  })
})

describe('parent feedback queries', () => {
  beforeEach(() => {
    mockState.selections.length = 0
    mockState.calls.length = 0
    mockState.responses = {}
  })

  it('loads inbox rows without the message body and applies stable pagination', async () => {
    await getParentFeedbackList(20, 21)

    const selection = mockState.selections.find((item) => item.table === 'parent_feedback')
    expect(selection?.columns).toBe('id,parent_name,student_name,class_name,created_at')
    expect(mockState.calls.filter((call) => call.table === 'parent_feedback' && call.method === 'order')).toEqual([
      { table: 'parent_feedback', method: 'order', args: ['created_at', { ascending: false }] },
      { table: 'parent_feedback', method: 'order', args: ['id', { ascending: false }] },
    ])
    expect(mockState.calls.find((call) => call.table === 'parent_feedback' && call.method === 'range')).toEqual({
      table: 'parent_feedback',
      method: 'range',
      args: [20, 40],
    })
  })

  it('fetches the full message only for the selected row', async () => {
    await getParentFeedbackDetail('qa-feedback-id')

    expect(mockState.selections.find((item) => item.table === 'parent_feedback')?.columns).toContain('feedback')
    expect(mockState.calls.find((call) => call.table === 'parent_feedback' && call.method === 'eq')).toEqual({
      table: 'parent_feedback',
      method: 'eq',
      args: ['id', 'qa-feedback-id'],
    })
  })
})
