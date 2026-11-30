const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const SESSION_TUITION_START_MONTH = "2026-11";

export interface MonthlyFinanceCopyPolicy {
  studentRates: boolean;
  classTuitionRates: boolean;
  studentDiscounts: boolean;
  staffRates: true;
}

export function getMonthlyFinanceCopyPolicy(monthKey: string): MonthlyFinanceCopyPolicy {
  if (!MONTH_PATTERN.test(monthKey)) throw new RangeError(`Invalid month: ${monthKey}`);
  return {
    studentRates: monthKey < SESSION_TUITION_START_MONTH,
    classTuitionRates: monthKey > SESSION_TUITION_START_MONTH,
    studentDiscounts: monthKey > SESSION_TUITION_START_MONTH,
    staffRates: true,
  };
}
