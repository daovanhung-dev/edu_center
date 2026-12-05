import { describe, expect, it } from 'vitest'
import { buildMonthlySummary, getMonthlySummaryMonthBounds, summarizeMonthlyExpenses, summarizeMonthlyFinancialEstimate } from './monthly-summary'
import type { MonthlySummarySession } from './monthly-summary'

describe('monthly summary', () => {
  it('uses inclusive Ho Chi Minh month boundaries, including year rollover', () => {
    expect(getMonthlySummaryMonthBounds('2026-02')).toEqual({
      startInclusive: '2026-01-31T17:00:00.000Z',
      endExclusive: '2026-02-28T17:00:00.000Z',
    })
    expect(getMonthlySummaryMonthBounds('2026-12').endExclusive).toBe('2026-12-31T17:00:00.000Z')
    expect(() => getMonthlySummaryMonthBounds('2026-13')).toThrow(RangeError)
  })

  it('summarizes class attendance and homework only from completed sessions', () => {
    const summary = buildMonthlySummary('2026-11', [
      { id: 'qa-completed', class_id: 'qa-class', status: 'COMPLETED', scheduled_start_at: '2026-11-05T10:00:00+07:00', classes: { id: 'qa-class', code: 'QA-1', name: 'QA Toán' } },
      { id: 'qa-scheduled', class_id: 'qa-class', status: 'SCHEDULED', scheduled_start_at: '2026-11-20T10:00:00+07:00', classes: { id: 'qa-class', code: 'QA-1', name: 'QA Toán' } },
      { id: 'qa-cancelled', class_id: 'qa-other', status: 'CANCELLED', scheduled_start_at: '2026-11-25T10:00:00+07:00', classes: { id: 'qa-other', code: 'QA-2', name: 'QA English' } },
    ], [
      { session_id: 'qa-completed', student_id: 'qa-s1', student_attendances: { status: 'PRESENT', homework_score: 8 } },
      { session_id: 'qa-completed', student_id: 'qa-s2', student_attendances: { status: 'LATE', homework_score: 10 } },
      { session_id: 'qa-completed', student_id: 'qa-s3', student_attendances: { status: 'ABSENT', homework_score: null } },
      { session_id: 'qa-completed', student_id: 'qa-s4', student_attendances: { status: 'EXCUSED', homework_score: 6 } },
      { session_id: 'qa-scheduled', student_id: 'qa-s1', student_attendances: { status: 'PRESENT', homework_score: 1 } },
    ])

    expect(summary.attendanceRate).toBeCloseTo(2 / 3)
    expect(summary.attendanceCounts).toEqual({ PRESENT: 1, LATE: 1, ABSENT: 1, EXCUSED: 1 })
    expect(summary.classes.find((row) => row.id === 'qa-class')?.homeworkScoreAverage).toBe(8)
    expect(summary.classes.find((row) => row.id === 'qa-class')?.homeworkScoreCount).toBe(3)
    expect(summary.plannedClassCount).toBe(1)
    expect(summary.completedClassCount).toBe(1)
  })

  it('aggregates completed-session learning charts by student across classes without double counting roster duplicates', () => {
    const student = { id: 'qa-student', student_code: 'QA-S1', full_name: 'QA An' }
    const summary = buildMonthlySummary('2026-11', [
      { id: 'qa-c1-s1', class_id: 'qa-class-1', status: 'COMPLETED', scheduled_start_at: '2026-11-02T10:00:00+07:00', classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' } },
      { id: 'qa-c1-s2', class_id: 'qa-class-1', status: 'COMPLETED', scheduled_start_at: '2026-11-09T10:00:00+07:00', classes: { id: 'qa-class-1', code: 'QA-1', name: 'QA Toán' } },
      { id: 'qa-c2-s1', class_id: 'qa-class-2', status: 'COMPLETED', scheduled_start_at: '2026-11-03T10:00:00+07:00', classes: { id: 'qa-class-2', code: 'QA-2', name: 'QA Anh' } },
      { id: 'qa-scheduled', class_id: 'qa-class-2', status: 'SCHEDULED', scheduled_start_at: '2026-11-20T10:00:00+07:00' },
      { id: 'qa-cancelled', class_id: 'qa-class-2', status: 'CANCELLED', scheduled_start_at: '2026-11-25T10:00:00+07:00' },
    ], [
      { session_id: 'qa-c1-s1', student_id: student.id, students: student, student_attendances: { status: 'PRESENT', homework_score: 8 } },
      { session_id: 'qa-c1-s1', student_id: student.id, students: student, student_attendances: { status: 'PRESENT', homework_score: 8 } },
      { session_id: 'qa-c1-s2', student_id: student.id, students: student, student_attendances: { status: 'ABSENT', homework_score: null } },
      { session_id: 'qa-c2-s1', student_id: student.id, students: student, student_attendances: { status: 'EXCUSED', homework_score: 6 } },
      { session_id: 'qa-scheduled', student_id: student.id, students: student, student_attendances: { status: 'PRESENT', homework_score: 10 } },
    ])

    expect(summary.students).toHaveLength(1)
    expect(summary.students[0]).toMatchObject({
      id: student.id,
      name: student.full_name,
      completedSessionCount: 3,
      attendanceCounts: { PRESENT: 1, LATE: 0, ABSENT: 1, EXCUSED: 1 },
      attendanceRate: 0.5,
      attendanceRosterCount: 3,
      attendanceRecordedCount: 3,
      homeworkScoreAverage: 7,
      homeworkScoreCount: 2,
    })
    expect(summary.students[0]?.classBreakdown).toEqual(expect.arrayContaining([
      expect.objectContaining({ classId: 'qa-class-1', completedSessionCount: 2, attendanceCounts: { PRESENT: 1, LATE: 0, ABSENT: 1, EXCUSED: 0 } }),
      expect.objectContaining({ classId: 'qa-class-2', completedSessionCount: 1, attendanceCounts: { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 1 } }),
    ]))
  })

  it('keeps legacy monthly tuition proration and calculates staff pay by approved completed timesheets', () => {
    const summary = buildMonthlySummary('2026-10', [
      { id: 'qa-s1', class_id: 'qa-class', status: 'COMPLETED', scheduled_start_at: '2026-10-05T10:00:00+07:00', classes: { id: 'qa-class', code: 'QA-1', name: 'QA Toán' } },
      { id: 'qa-s2', class_id: 'qa-class', status: 'SCHEDULED', scheduled_start_at: '2026-10-20T10:00:00+07:00', classes: { id: 'qa-class', code: 'QA-1', name: 'QA Toán' } },
      { id: 'qa-s3', class_id: 'qa-class', status: 'CANCELLED', scheduled_start_at: '2026-10-25T10:00:00+07:00', classes: { id: 'qa-class', code: 'QA-1', name: 'QA Toán' } },
    ], [
      { session_id: 'qa-s1', student_id: 'qa-student' },
      { session_id: 'qa-s2', student_id: 'qa-student' },
    ], [
      { class_id: 'qa-class', student_id: 'qa-student', start_date: '2026-10-15', end_date: null, students: { id: 'qa-student', student_code: 'QA-S1', full_name: 'QA Student', status: 'ACTIVE' }, classes: { id: 'qa-class', code: 'QA-1', name: 'QA Toán' } },
    ], [
      { session_id: 'qa-s1', staff_id: 'qa-teacher', staff: { id: 'qa-teacher', staff_code: 'QA-T1', full_name: 'QA Teacher' } },
      { session_id: 'qa-s2', staff_id: 'qa-teacher', assignment_role: 'TEACHER', staff: { id: 'qa-teacher', staff_code: 'QA-T1', full_name: 'QA Teacher' } },
      { session_id: 'qa-s3', staff_id: 'qa-teacher', assignment_role: 'TEACHER', staff: { id: 'qa-teacher', staff_code: 'QA-T1', full_name: 'QA Teacher' } },
    ], [
      { id: 'qa-rate-student', class_id: 'qa-class', student_id: 'qa-student', monthly_fee: 1000000 },
    ], [
      { id: 'qa-rate-staff', class_id: 'qa-class', staff_id: 'qa-teacher', session_fee: 250000 },
    ], [
      { id: 'qa-payment', direction: 'INCOME', entry_type: 'TUITION_PAYMENT', category: 'Học phí', amount: 100000, transaction_date: '2026-10-21', payment_method: 'CASH', description: null, class_id: 'qa-class', student_id: 'qa-student', staff_id: null, student_rate_id: 'qa-rate-student', staff_rate_id: null },
      { id: 'qa-payroll', direction: 'EXPENSE', entry_type: 'STAFF_PAYMENT', category: 'Lương buổi', amount: 50000, transaction_date: '2026-10-21', payment_method: 'CASH', description: null, class_id: 'qa-class', student_id: null, staff_id: 'qa-teacher', student_rate_id: null, staff_rate_id: 'qa-rate-staff' },
    ], [
      { id: 'qa-payment', direction: 'INCOME', entry_type: 'TUITION_PAYMENT', category: 'Học phí', amount: 100000, transaction_date: '2026-10-21', payment_method: 'CASH', description: null, class_id: 'qa-class', student_id: 'qa-student', staff_id: null, student_rate_id: 'qa-rate-student', staff_rate_id: null },
      { id: 'qa-payroll', direction: 'EXPENSE', entry_type: 'STAFF_PAYMENT', category: 'Lương buổi', amount: 50000, transaction_date: '2026-10-21', payment_method: 'CASH', description: null, class_id: 'qa-class', student_id: null, staff_id: 'qa-teacher', student_rate_id: null, staff_rate_id: 'qa-rate-staff' },
    ], [], [], [], [], [], [{ session_id: 'qa-s1', staff_id: 'qa-teacher', status: 'APPROVED' }])

    expect(summary.studentFees[0]).toMatchObject({ eligibleSessionCount: 1, totalSessionCount: 2, amountDue: 500000, amountPaid: 100000, balance: 400000 })
    expect(summary.staffPays[0]).toMatchObject({ sessionCount: 1, amountDue: 250000, amountPaid: 50000, balance: 200000 })
    expect(summary.staffPays[0]).toMatchObject({ forecastSessionCount: 2, forecastAmount: 500000 })
    expect(summary.staffSessions).toEqual(expect.arrayContaining([
      expect.objectContaining({ sessionId: 'qa-s1', status: 'COMPLETED', assignmentRole: null, scheduledEndAt: null, timesheetStatus: 'APPROVED' }),
      expect.objectContaining({ sessionId: 'qa-s2', status: 'SCHEDULED', assignmentRole: 'TEACHER', timesheetStatus: null }),
    ]))
    expect(summary.staffSessions.some((row) => row.sessionId === 'qa-s3')).toBe(false)
    expect(summary.incomeTotal).toBe(100000)
    expect(summary.expenseTotal).toBe(50000)
    expect(summary.financeBalance).toBe(50000)
  })

  it('excludes pending, rejected, revoked, scheduled and cancelled assignments from payable staff sessions', () => {
    const sessions = [
      { id: 'qa-approved', class_id: 'qa-class', status: 'COMPLETED' as const, scheduled_start_at: '2026-11-03T10:00:00+07:00' },
      { id: 'qa-revoked', class_id: 'qa-class', status: 'COMPLETED' as const, scheduled_start_at: '2026-11-04T10:00:00+07:00' },
      { id: 'qa-rejected', class_id: 'qa-class', status: 'COMPLETED' as const, scheduled_start_at: '2026-11-05T10:00:00+07:00' },
      { id: 'qa-pending', class_id: 'qa-class', status: 'COMPLETED' as const, scheduled_start_at: '2026-11-06T10:00:00+07:00' },
      { id: 'qa-scheduled', class_id: 'qa-class', status: 'SCHEDULED' as const, scheduled_start_at: '2026-11-07T10:00:00+07:00' },
      { id: 'qa-cancelled', class_id: 'qa-class', status: 'CANCELLED' as const, scheduled_start_at: '2026-11-08T10:00:00+07:00' },
    ]
    const assignments = sessions.map((session) => ({
      session_id: session.id,
      staff_id: 'qa-teacher',
      assignment_role: 'TEACHER' as const,
      staff: { id: 'qa-teacher', staff_code: 'QA-T1', full_name: 'QA Teacher' },
    }))
    const summary = buildMonthlySummary('2026-11', sessions, [], [], assignments, [], [
      { id: 'qa-staff-rate', class_id: 'qa-class', staff_id: 'qa-teacher', session_fee: 250000 },
    ], [], [], [], [], [], [], [], [
      { session_id: 'qa-approved', staff_id: 'qa-teacher', status: 'APPROVED' },
      { session_id: 'qa-revoked', staff_id: 'qa-teacher', status: 'REVOKED' },
      { session_id: 'qa-rejected', staff_id: 'qa-teacher', status: 'REJECTED' },
      { session_id: 'qa-pending', staff_id: 'qa-teacher', status: 'PENDING' },
      { session_id: 'qa-scheduled', staff_id: 'qa-teacher', status: 'APPROVED' },
      { session_id: 'qa-cancelled', staff_id: 'qa-teacher', status: 'APPROVED' },
    ])

    expect(summary.staffPays[0]).toMatchObject({ sessionCount: 1, amountDue: 250000, forecastSessionCount: 2, forecastAmount: 500000 })
    expect(summary.staffSessions).toEqual(expect.arrayContaining([
      expect.objectContaining({ sessionId: 'qa-revoked', timesheetStatus: 'REVOKED' }),
      expect.objectContaining({ sessionId: 'qa-pending', timesheetStatus: 'PENDING' }),
    ]))
    expect(summary.staffSessions.some((row) => row.sessionId === 'qa-cancelled')).toBe(false)
  })

  it('calculates expense category shares from active transaction-month expenses only', () => {
    const expenses = summarizeMonthlyExpenses([
      { id: 'qa-expense-payroll', direction: 'EXPENSE', entry_type: 'STAFF_PAYMENT', category: 'Lương', amount: '750', transaction_date: '2026-11-10', payment_method: 'CASH', description: null, class_id: null, student_id: null, staff_id: 'qa-staff', student_rate_id: null, staff_rate_id: 'qa-rate' },
      { id: 'qa-expense-room', direction: 'EXPENSE', entry_type: 'MANUAL', category: 'Phòng học', amount: 250, transaction_date: '2026-11-11', payment_method: 'CASH', description: null, class_id: null, student_id: null, staff_id: null, student_rate_id: null, staff_rate_id: null },
      { id: 'qa-income', direction: 'INCOME', entry_type: 'TUITION_PAYMENT', category: 'Học phí', amount: 1000, transaction_date: '2026-11-12', payment_method: 'CASH', description: null, class_id: null, student_id: null, staff_id: null, student_rate_id: null, staff_rate_id: null },
      { id: 'qa-archived', direction: 'EXPENSE', entry_type: 'MANUAL', category: 'Lương', amount: 500, transaction_date: '2026-11-13', payment_method: 'CASH', description: null, class_id: null, student_id: null, staff_id: null, student_rate_id: null, staff_rate_id: null, archived_at: '2026-11-14T00:00:00Z' },
    ])

    expect(expenses).toEqual([
      { category: 'Lương', amount: 750, share: 0.75 },
      { category: 'Phòng học', amount: 250, share: 0.25 },
    ])
  })

  it('estimates tuition and payroll without double counting linked payments and adds recorded manual entries', () => {
    const summary = buildMonthlySummary('2026-11', [
      { id: 'qa-completed', class_id: 'qa-class', status: 'COMPLETED', scheduled_start_at: '2026-11-05T10:00:00+07:00' },
      { id: 'qa-scheduled', class_id: 'qa-class', status: 'SCHEDULED', scheduled_start_at: '2026-11-20T10:00:00+07:00' },
    ], [
      { session_id: 'qa-completed', student_id: 'qa-student' },
      { session_id: 'qa-scheduled', student_id: 'qa-student' },
    ], [
      { class_id: 'qa-class', student_id: 'qa-student', start_date: '2026-11-01', end_date: null, status: 'ACTIVE',
        students: { id: 'qa-student', student_code: 'QA-S', full_name: 'QA Student', status: 'ACTIVE' } },
    ], [
      { session_id: 'qa-completed', staff_id: 'qa-staff', assignment_role: 'TEACHER', staff: { id: 'qa-staff', staff_code: 'QA-T', full_name: 'QA Teacher' } },
      { session_id: 'qa-scheduled', staff_id: 'qa-staff', assignment_role: 'TEACHER', staff: { id: 'qa-staff', staff_code: 'QA-T', full_name: 'QA Teacher' } },
    ], [], [
      { id: 'qa-staff-rate', class_id: 'qa-class', staff_id: 'qa-staff', session_fee: 50 },
    ], [
      { id: 'qa-tuition-payment', direction: 'INCOME', entry_type: 'TUITION_PAYMENT', category: 'Học phí', amount: 75, transaction_date: '2026-11-08', payment_method: 'CASH', description: null, class_id: 'qa-class', student_id: 'qa-student', staff_id: null, student_rate_id: null, class_tuition_rate_id: 'qa-tuition-rate', staff_rate_id: null },
      { id: 'qa-staff-payment', direction: 'EXPENSE', entry_type: 'STAFF_PAYMENT', category: 'Lương', amount: 25, transaction_date: '2026-11-09', payment_method: 'CASH', description: null, class_id: 'qa-class', student_id: null, staff_id: 'qa-staff', student_rate_id: null, class_tuition_rate_id: null, staff_rate_id: 'qa-staff-rate' },
      { id: 'qa-manual-income', direction: 'INCOME', entry_type: 'MANUAL', category: 'Tài liệu', amount: 20, transaction_date: '2026-11-10', payment_method: 'CASH', description: null, class_id: null, student_id: null, staff_id: null, student_rate_id: null, class_tuition_rate_id: null, staff_rate_id: null },
      { id: 'qa-manual-expense', direction: 'EXPENSE', entry_type: 'MANUAL', category: 'Vận hành', amount: 30, transaction_date: '2026-11-11', payment_method: 'CASH', description: null, class_id: null, student_id: null, staff_id: null, student_rate_id: null, class_tuition_rate_id: null, staff_rate_id: null },
      { id: 'qa-archived-expense', direction: 'EXPENSE', entry_type: 'MANUAL', category: 'Vận hành', amount: 500, transaction_date: '2026-11-12', payment_method: 'CASH', description: null, class_id: null, student_id: null, staff_id: null, student_rate_id: null, class_tuition_rate_id: null, staff_rate_id: null, archived_at: '2026-11-13T00:00:00Z' },
    ], undefined, [
      { id: 'qa-tuition-rate', class_id: 'qa-class', session_fee: 100 },
    ], [], [], [], [], [
      { session_id: 'qa-completed', staff_id: 'qa-staff', status: 'APPROVED' },
    ])

    const estimate = summarizeMonthlyFinancialEstimate(summary)
    expect(estimate).toMatchObject({
      tuitionTotal: 200,
      staffTotal: 100,
      otherIncomeTotal: 20,
      otherExpenseTotal: 30,
      incomeTotal: 220,
      expenseTotal: 130,
      netTotal: 90,
      isComplete: true,
    })
    expect(estimate.expenseBreakdown).toEqual([
      { category: 'Lương dự kiến', amount: 100, share: 100 / 130 },
      { category: 'Vận hành', amount: 30, share: 30 / 130 },
    ])
  })

  it('keeps the estimate incomplete when a forecast-eligible tuition rate is missing', () => {
    const summary = buildMonthlySummary('2026-10', [
      { id: 'qa-session', class_id: 'qa-class', status: 'SCHEDULED', scheduled_start_at: '2026-10-05T10:00:00+07:00' },
    ], [
      { session_id: 'qa-session', student_id: 'qa-student' },
    ], [
      { class_id: 'qa-class', student_id: 'qa-student', start_date: '2026-10-01', end_date: null, status: 'ACTIVE',
        students: { id: 'qa-student', student_code: 'QA-S', full_name: 'QA Student', status: 'ACTIVE' } },
    ])

    expect(summary.tuitionEstimates[0]).toMatchObject({ amount: null, eligibleSessionCount: 1 })
    expect(summarizeMonthlyFinancialEstimate(summary)).toMatchObject({
      missingTuitionRateCount: 1,
      isComplete: false,
      netTotal: null,
    })
  })

  it('returns null due and balances when legacy rates are missing', () => {
    const summary = buildMonthlySummary('2026-10', [
      { id: 'qa-session', class_id: 'qa-class', status: 'SCHEDULED', scheduled_start_at: '2026-10-05T10:00:00+07:00' },
    ], [
      { session_id: 'qa-session', student_id: 'qa-student' },
    ], [
      { class_id: 'qa-class', student_id: 'qa-student', start_date: '2026-10-01', end_date: null, status: 'ACTIVE', students: { id: 'qa-student', student_code: 'QA-S1', full_name: 'QA Student', status: 'ACTIVE' } },
    ])
    expect(summary.studentFees[0]).toMatchObject({ billingModel: 'MONTHLY', monthlyFee: null, amountDue: null, balance: null })
    expect(summary.incomeTotal).toBe(0)
    expect(summary.expenseTotal).toBe(0)
  })

  it('calculates class per-session tuition with selected student discounts and round-once VND amounts', () => {
    const summary = buildMonthlySummary('2026-11', [
      { id: 'qa-before-membership', class_id: 'qa-class', status: 'SCHEDULED', scheduled_start_at: '2026-11-05T10:00:00+07:00' },
      { id: 'qa-eligible-session', class_id: 'qa-class', status: 'COMPLETED', scheduled_start_at: '2026-11-20T10:00:00+07:00' },
      { id: 'qa-scheduled-session', class_id: 'qa-class', status: 'SCHEDULED', scheduled_start_at: '2026-11-23T10:00:00+07:00' },
      { id: 'qa-in-progress-session', class_id: 'qa-class', status: 'IN_PROGRESS', scheduled_start_at: '2026-11-24T10:00:00+07:00' },
      { id: 'qa-cancelled-session', class_id: 'qa-class', status: 'CANCELLED', scheduled_start_at: '2026-11-25T10:00:00+07:00' },
    ], [
      { session_id: 'qa-before-membership', student_id: 'qa-student-a' },
      { session_id: 'qa-eligible-session', student_id: 'qa-student-a' },
      { session_id: 'qa-eligible-session', student_id: 'qa-student-a' },
      { session_id: 'qa-scheduled-session', student_id: 'qa-student-a' },
      { session_id: 'qa-in-progress-session', student_id: 'qa-student-a' },
      { session_id: 'qa-before-membership', student_id: 'qa-student-b' },
      { session_id: 'qa-eligible-session', student_id: 'qa-student-b' },
      { session_id: 'qa-scheduled-session', student_id: 'qa-student-b' },
      { session_id: 'qa-in-progress-session', student_id: 'qa-student-b' },
      { session_id: 'qa-cancelled-session', student_id: 'qa-student-b' },
    ], [
      { class_id: 'qa-class', student_id: 'qa-student-a', start_date: '2026-11-15', end_date: null,
        status: 'ACTIVE', students: { id: 'qa-student-a', student_code: 'QA-A', full_name: 'QA An', status: 'ACTIVE' } },
      { class_id: 'qa-class', student_id: 'qa-student-b', start_date: '2026-11-01', end_date: null,
        status: 'ACTIVE', students: { id: 'qa-student-b', student_code: 'QA-B', full_name: 'QA Bình', status: 'ACTIVE' } },
    ], [], [], [], [
      { id: 'qa-class-payment-a', direction: 'INCOME', entry_type: 'TUITION_PAYMENT', category: 'Học phí', amount: 20, transaction_date: '2026-11-21', payment_method: 'CASH', description: null, class_id: 'qa-class', student_id: 'qa-student-a', staff_id: null, student_rate_id: null, class_tuition_rate_id: 'qa-class-rate', staff_rate_id: null },
    ], undefined, [
      { id: 'qa-class-rate', class_id: 'qa-class', session_fee: 150 },
    ], [
      { class_id: 'qa-class', student_id: 'qa-student-a', discount_percent: 1 },
      { class_id: 'qa-class', student_id: 'qa-student-b', discount_percent: 100 },
    ])

    expect(summary.studentFees[0]).toMatchObject({ billingModel: 'CLASS_SESSION', sessionFee: 150, discountPercent: 1, eligibleSessionCount: 1, billableSessionCount: 1, totalSessionCount: 1, amountDue: 149, amountPaid: 20, balance: 129 })
    expect(summary.studentFees[1]).toMatchObject({ billingModel: 'CLASS_SESSION', discountPercent: 100, eligibleSessionCount: 1, billableSessionCount: 1, amountDue: 0, amountPaid: 0, balance: 0 })
    expect(summary.tuitionEstimates).toEqual(expect.arrayContaining([
      expect.objectContaining({ studentId: 'qa-student-a', eligibleSessionCount: 3, billableSessionCount: 3, amount: 446 }),
      expect.objectContaining({ studentId: 'qa-student-b', eligibleSessionCount: 4, billableSessionCount: 4, amount: 0 }),
    ]))
  })

  it('charges completed rostered sessions except absences and excused absences', () => {
    const statuses = ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED', null] as const
    const sessions: MonthlySummarySession[] = statuses.map((_, index) => ({
      id: `qa-completed-${index}`,
      class_id: 'qa-class',
      status: 'COMPLETED' as const,
      scheduled_start_at: `2026-11-${String(index + 2).padStart(2, '0')}T10:00:00+07:00`,
    }))
    sessions.push(
      { id: 'qa-scheduled', class_id: 'qa-class', status: 'SCHEDULED', scheduled_start_at: '2026-11-10T10:00:00+07:00' },
      { id: 'qa-in-progress', class_id: 'qa-class', status: 'IN_PROGRESS', scheduled_start_at: '2026-11-11T10:00:00+07:00' },
      { id: 'qa-cancelled', class_id: 'qa-class', status: 'CANCELLED', scheduled_start_at: '2026-11-12T10:00:00+07:00' },
    )
    const summary = buildMonthlySummary('2026-11', sessions, [
      ...statuses.map((status, index) => ({
        session_id: `qa-completed-${index}`,
        student_id: 'qa-active-student',
      student_attendances: { status, homework_score: null },
      })),
      { session_id: 'qa-scheduled', student_id: 'qa-active-student', student_attendances: { status: 'PRESENT', homework_score: null } },
      { session_id: 'qa-in-progress', student_id: 'qa-active-student', student_attendances: { status: 'PRESENT', homework_score: null } },
      { session_id: 'qa-cancelled', student_id: 'qa-active-student', student_attendances: { status: 'PRESENT', homework_score: null } },
    ], [
      { class_id: 'qa-class', student_id: 'qa-active-student', start_date: '2026-11-01', end_date: null,
        status: 'ACTIVE', students: { id: 'qa-active-student', student_code: 'QA-A', full_name: 'QA An', status: 'ACTIVE' } },
      { class_id: 'qa-class', student_id: 'qa-locked-student', start_date: '2026-11-01', end_date: null,
        status: 'ACTIVE', students: { id: 'qa-locked-student', student_code: 'QA-L', full_name: 'QA Locked', status: 'INACTIVE' } },
    ], [], [], [], [], undefined, [{ id: 'qa-rate', class_id: 'qa-class', session_fee: 100 }])

    expect(summary.studentFees).toHaveLength(1)
    expect(summary.studentFees[0]).toMatchObject({
      studentId: 'qa-active-student', collectionMode: 'POSTPAID', eligibleSessionCount: 3,
      billableSessionCount: 3, totalSessionCount: 5, amountDue: 300, isProvisional: false,
    })
    expect(summary.tuitionEstimates[0]).toMatchObject({
      studentId: 'qa-active-student', eligibleSessionCount: 5, amount: 500, isProvisional: false,
    })
  })

  it('calculates prepaid tuition with capped absence and excused credits, discount and VND rounding', () => {
    const memberships = [{
      class_id: 'qa-class', student_id: 'qa-student', start_date: '2026-11-01', end_date: '2026-12-31',
      status: 'ACTIVE' as const,
      students: { id: 'qa-student', student_code: 'QA-S', full_name: 'QA Student', status: 'ACTIVE' as const },
      classes: { id: 'qa-class', code: 'QA-1', name: 'QA Class' },
    }]
    const sourceSessions = [
      { id: 'qa-nov-excused', class_id: 'qa-class', status: 'COMPLETED' as const, scheduled_start_at: '2026-11-03T10:00:00+07:00' },
      { id: 'qa-nov-absent', class_id: 'qa-class', status: 'COMPLETED' as const, scheduled_start_at: '2026-11-17T10:00:00+07:00' },
      { id: 'qa-nov-cancelled', class_id: 'qa-class', status: 'CANCELLED' as const, scheduled_start_at: '2026-11-24T10:00:00+07:00' },
    ]
    const sourceRoster = [
      { session_id: 'qa-nov-excused', student_id: 'qa-student', students: memberships[0]!.students, student_attendances: { status: 'EXCUSED' as const } },
      { session_id: 'qa-nov-absent', student_id: 'qa-student', students: memberships[0]!.students, student_attendances: { status: 'ABSENT' as const } },
      { session_id: 'qa-nov-cancelled', student_id: 'qa-student', students: memberships[0]!.students, student_attendances: { status: 'EXCUSED' as const } },
    ]
    const nextSessions = [
      { id: 'qa-dec-1', class_id: 'qa-class', status: 'SCHEDULED' as const, scheduled_start_at: '2026-12-04T10:00:00+07:00' },
      { id: 'qa-dec-2', class_id: 'qa-class', status: 'COMPLETED' as const, scheduled_start_at: '2026-12-18T10:00:00+07:00' },
      { id: 'qa-dec-3', class_id: 'qa-class', status: 'SCHEDULED' as const, scheduled_start_at: '2026-12-20T10:00:00+07:00' },
      { id: 'qa-dec-cancelled', class_id: 'qa-class', status: 'CANCELLED' as const, scheduled_start_at: '2026-12-25T10:00:00+07:00' },
    ]
    const nextRoster = [
      { session_id: 'qa-dec-1', student_id: 'qa-student' },
      { session_id: 'qa-dec-2', student_id: 'qa-student' },
      { session_id: 'qa-dec-3', student_id: 'qa-student' },
      { session_id: 'qa-dec-cancelled', student_id: 'qa-student' },
    ]
    const args = [
      '2026-11', sourceSessions, sourceRoster, memberships, [], [], [], [], undefined,
      [{ id: 'qa-rate', class_id: 'qa-class', session_fee: 101 }],
      [{ class_id: 'qa-class', student_id: 'qa-student', discount_percent: 50 }],
      nextSessions, nextRoster,
    ] as const
    const provisional = buildMonthlySummary(...args, [{ class_id: 'qa-class', collection_mode: 'PREPAID', schedule_confirmed_at: null }])
    expect(provisional.studentFees[0]).toMatchObject({
      collectionMode: 'PREPAID', serviceMonthKey: '2026-12', eligibleSessionCount: 3,
      makeupSessionCount: 2, billableSessionCount: 1, amountDue: 51, isProvisional: true, balance: null,
    })
    expect(provisional.tuitionDueTotal).toBe(0)
    expect(provisional.tuitionClasses[0]).toMatchObject({ activeStudentCount: 1, sessionCount: 3, provisionalAmount: 51, amountDue: 0 })

    const confirmed = buildMonthlySummary(...args, [{ class_id: 'qa-class', collection_mode: 'PREPAID', schedule_confirmed_at: '2026-11-30T10:00:00Z' }])
    expect(confirmed.studentFees[0]?.isProvisional).toBe(false)
    expect(confirmed.tuitionDueTotal).toBe(51)
    expect(confirmed.tuitionClasses[0]?.amountDue).toBe(51)
  })

  it('applies attendance exclusions to legacy monthly-fee proration without changing its denominator', () => {
    const summary = buildMonthlySummary('2026-10', [
      { id: 'qa-oct-present', class_id: 'qa-class', status: 'COMPLETED', scheduled_start_at: '2026-10-05T10:00:00+07:00' },
      { id: 'qa-oct-excused', class_id: 'qa-class', status: 'COMPLETED', scheduled_start_at: '2026-10-12T10:00:00+07:00' },
      { id: 'qa-oct-scheduled', class_id: 'qa-class', status: 'SCHEDULED', scheduled_start_at: '2026-10-19T10:00:00+07:00' },
    ], [
      { session_id: 'qa-oct-present', student_id: 'qa-student', student_attendances: { status: 'PRESENT' } },
      { session_id: 'qa-oct-excused', student_id: 'qa-student', student_attendances: { status: 'EXCUSED' } },
      { session_id: 'qa-oct-scheduled', student_id: 'qa-student' },
    ], [{
      class_id: 'qa-class', student_id: 'qa-student', start_date: '2026-10-01', end_date: null, status: 'ACTIVE',
      students: { id: 'qa-student', student_code: 'QA-S', full_name: 'QA Student', status: 'ACTIVE' },
    }], [], [{ id: 'qa-monthly-rate', class_id: 'qa-class', student_id: 'qa-student', monthly_fee: 900000 }])

    expect(summary.studentFees[0]).toMatchObject({ eligibleSessionCount: 2, totalSessionCount: 3, amountDue: 600000 })
  })

  it('caps leftover excused sessions to next-month scheduled sessions and does not predict recurring events', () => {
    const session = { id: 'qa-dec-only', class_id: 'qa-class', status: 'SCHEDULED' as const, scheduled_start_at: '2026-12-04T10:00:00+07:00' }
    const memberships = [{
      class_id: 'qa-class', student_id: 'qa-student', start_date: '2026-11-01', end_date: null, status: 'ACTIVE' as const,
      students: { id: 'qa-student', student_code: 'QA-S', full_name: 'QA Student', status: 'ACTIVE' as const },
    }]
    const summary = buildMonthlySummary('2026-11', [
      { id: 'qa-nov-1', class_id: 'qa-class', status: 'COMPLETED', scheduled_start_at: '2026-11-03T10:00:00+07:00' },
      { id: 'qa-nov-2', class_id: 'qa-class', status: 'COMPLETED', scheduled_start_at: '2026-11-10T10:00:00+07:00' },
    ], [
      { session_id: 'qa-nov-1', student_id: 'qa-student', student_attendances: { status: 'EXCUSED' } },
      { session_id: 'qa-nov-2', student_id: 'qa-student', student_attendances: { status: 'EXCUSED' } },
    ], memberships, [], [], [], [], undefined, [{ id: 'qa-rate', class_id: 'qa-class', session_fee: 100 }], [],
    [session], [{ session_id: session.id, student_id: 'qa-student' }],
    [{ class_id: 'qa-class', collection_mode: 'PREPAID', schedule_confirmed_at: '2026-11-30T10:00:00Z' }],
    )
    expect(summary.studentFees[0]).toMatchObject({ eligibleSessionCount: 1, makeupSessionCount: 1, billableSessionCount: 0, amountDue: 0 })

    const noActualNextSessions = buildMonthlySummary('2026-11', [
      { id: 'qa-nov', class_id: 'qa-class', status: 'COMPLETED', scheduled_start_at: '2026-11-03T10:00:00+07:00' },
    ], [{ session_id: 'qa-nov', student_id: 'qa-student', student_attendances: { status: 'EXCUSED' } }], memberships, [], [], [], [], undefined,
    [{ id: 'qa-rate', class_id: 'qa-class', session_fee: 100 }], [], [], [],
    [{ class_id: 'qa-class', collection_mode: 'PREPAID', schedule_confirmed_at: '2026-11-30T10:00:00Z' }])
    expect(noActualNextSessions.studentFees).toHaveLength(0)
    expect(noActualNextSessions.tuitionDueTotal).toBe(0)
  })

  it('shows only active students with completed rostered tuition sessions and preserves completed learning history', () => {
    const summary = buildMonthlySummary('2026-11', [
      { id: 'qa-locked-completed', class_id: 'qa-class', status: 'COMPLETED', scheduled_start_at: '2026-11-05T10:00:00+07:00' },
      { id: 'qa-active-scheduled', class_id: 'qa-class', status: 'SCHEDULED', scheduled_start_at: '2026-11-12T10:00:00+07:00' },
      { id: 'qa-active-completed', class_id: 'qa-class', status: 'COMPLETED', scheduled_start_at: '2026-11-15T10:00:00+07:00' },
      { id: 'qa-cancelled', class_id: 'qa-class', status: 'CANCELLED', scheduled_start_at: '2026-11-19T10:00:00+07:00' },
    ], [
      { session_id: 'qa-locked-completed', student_id: 'qa-locked', students: { id: 'qa-locked', student_code: 'QA-LOCKED', full_name: 'QA Đã khóa' } },
      { session_id: 'qa-active-scheduled', student_id: 'qa-active' },
      { session_id: 'qa-active-scheduled', student_id: 'qa-active' },
      { session_id: 'qa-active-completed', student_id: 'qa-active' },
      { session_id: 'qa-cancelled', student_id: 'qa-active' },
    ], [
      { class_id: 'qa-class', student_id: 'qa-locked', start_date: '2026-11-01', end_date: null, status: 'ACTIVE',
        students: { id: 'qa-locked', student_code: 'QA-LOCKED', full_name: 'QA Đã khóa', status: 'INACTIVE' } },
      { class_id: 'qa-class', student_id: 'qa-active', start_date: '2026-11-10', end_date: null, status: 'ACTIVE',
        students: { id: 'qa-active', student_code: 'QA-ACTIVE', full_name: 'QA Đang học', status: 'ACTIVE' } },
      { class_id: 'qa-class', student_id: 'qa-no-roster', start_date: '2026-11-01', end_date: null, status: 'ACTIVE',
        students: { id: 'qa-no-roster', student_code: 'QA-NO-ROSTER', full_name: 'QA Không có roster', status: 'ACTIVE' } },
    ], [], [], [], [{
      id: 'qa-locked-payment', direction: 'INCOME', entry_type: 'TUITION_PAYMENT', category: 'Học phí', amount: 300,
      transaction_date: '2026-11-30', payment_method: 'CASH', description: null, class_id: 'qa-class',
      student_id: 'qa-locked', staff_id: null, student_rate_id: null, class_tuition_rate_id: 'qa-class-rate', staff_rate_id: null,
    }], undefined, [
      { id: 'qa-class-rate', class_id: 'qa-class', session_fee: 100 },
    ])

    expect(summary.studentFees).toHaveLength(1)
    expect(summary.studentFees[0]).toMatchObject({
      studentId: 'qa-active', eligibleSessionCount: 1, totalSessionCount: 2, amountDue: 100,
    })
    expect(summary.tuitionClasses[0]?.activeStudentCount).toBe(2)
    expect(summary.tuitionClasses[0]?.amountPaid).toBe(300)
    expect(summary.tuitionPaidTotal).toBe(300)
    expect(summary.students.map((student) => student.id)).toContain('qa-locked')
  })

  it('does not fall back to legacy monthly rates after the class tuition cutover', () => {
    const summary = buildMonthlySummary('2026-11', [
      { id: 'qa-session', class_id: 'qa-class', status: 'COMPLETED', scheduled_start_at: '2026-11-05T10:00:00+07:00' },
    ], [
      { session_id: 'qa-session', student_id: 'qa-student' },
    ], [
      { class_id: 'qa-class', student_id: 'qa-student', start_date: '2026-11-01', end_date: null, status: 'ACTIVE',
        students: { id: 'qa-student', student_code: 'QA-S1', full_name: 'QA Student', status: 'ACTIVE' } },
    ], [], [
      { id: 'qa-old-rate', class_id: 'qa-class', student_id: 'qa-student', monthly_fee: 900000 },
    ])
    expect(summary.studentFees[0]).toMatchObject({ billingModel: 'CLASS_SESSION', monthlyFee: null, sessionFee: null, amountDue: null, balance: null })
  })
})
