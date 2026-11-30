import { describe, expect, it } from 'vitest'
import { buildMonthlySummary, getMonthlySummaryMonthBounds } from './monthly-summary'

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

  it('prorates tuition by non-cancelled scheduled sessions and calculates staff pay by completed assignments', () => {
    const summary = buildMonthlySummary('2026-11', [
      { id: 'qa-s1', class_id: 'qa-class', status: 'COMPLETED', scheduled_start_at: '2026-11-05T10:00:00+07:00', classes: { id: 'qa-class', code: 'QA-1', name: 'QA Toán' } },
      { id: 'qa-s2', class_id: 'qa-class', status: 'SCHEDULED', scheduled_start_at: '2026-11-20T10:00:00+07:00', classes: { id: 'qa-class', code: 'QA-1', name: 'QA Toán' } },
      { id: 'qa-s3', class_id: 'qa-class', status: 'CANCELLED', scheduled_start_at: '2026-11-25T10:00:00+07:00', classes: { id: 'qa-class', code: 'QA-1', name: 'QA Toán' } },
    ], [], [
      { class_id: 'qa-class', student_id: 'qa-student', start_date: '2026-11-15', end_date: null, students: { id: 'qa-student', student_code: 'QA-S1', full_name: 'QA Student' }, classes: { id: 'qa-class', code: 'QA-1', name: 'QA Toán' } },
    ], [
      { session_id: 'qa-s1', staff_id: 'qa-teacher', staff: { id: 'qa-teacher', staff_code: 'QA-T1', full_name: 'QA Teacher' } },
      { session_id: 'qa-s2', staff_id: 'qa-teacher', staff: { id: 'qa-teacher', staff_code: 'QA-T1', full_name: 'QA Teacher' } },
      { session_id: 'qa-s3', staff_id: 'qa-teacher', staff: { id: 'qa-teacher', staff_code: 'QA-T1', full_name: 'QA Teacher' } },
    ], [
      { id: 'qa-rate-student', class_id: 'qa-class', student_id: 'qa-student', monthly_fee: 1000000 },
    ], [
      { id: 'qa-rate-staff', class_id: 'qa-class', staff_id: 'qa-teacher', session_fee: 250000 },
    ], [
      { id: 'qa-payment', direction: 'INCOME', entry_type: 'TUITION_PAYMENT', category: 'Học phí', amount: 100000, transaction_date: '2026-11-21', payment_method: 'CASH', description: null, class_id: 'qa-class', student_id: 'qa-student', staff_id: null, student_rate_id: 'qa-rate-student', staff_rate_id: null },
      { id: 'qa-payroll', direction: 'EXPENSE', entry_type: 'STAFF_PAYMENT', category: 'Lương buổi', amount: 50000, transaction_date: '2026-11-21', payment_method: 'CASH', description: null, class_id: 'qa-class', student_id: null, staff_id: 'qa-teacher', student_rate_id: null, staff_rate_id: 'qa-rate-staff' },
    ])

    expect(summary.studentFees[0]).toMatchObject({ eligibleSessionCount: 1, totalSessionCount: 2, amountDue: 500000, amountPaid: 100000, balance: 400000 })
    expect(summary.staffPays[0]).toMatchObject({ sessionCount: 1, amountDue: 250000, amountPaid: 50000, balance: 200000 })
    expect(summary.incomeTotal).toBe(100000)
    expect(summary.expenseTotal).toBe(50000)
    expect(summary.financeBalance).toBe(50000)
  })

  it('returns null due and balances when rates are missing', () => {
    const summary = buildMonthlySummary('2026-11', [], [], [
      { class_id: 'qa-class', student_id: 'qa-student', start_date: '2026-11-01', end_date: null },
    ])
    expect(summary.studentFees[0]).toMatchObject({ monthlyFee: null, amountDue: null, balance: null })
    expect(summary.incomeTotal).toBe(0)
    expect(summary.expenseTotal).toBe(0)
  })
})
