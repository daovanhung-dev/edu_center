import { getMonthlyFinanceCopyPolicy } from "./copy-policy.ts";

Deno.test("keeps the October 2026 copy on the legacy tuition model", () => {
  const policy = getMonthlyFinanceCopyPolicy("2026-10");
  if (!policy.studentRates || policy.classTuitionRates || policy.studentDiscounts || !policy.staffRates) {
    throw new Error("October copy should include legacy student and staff rates only");
  }
});

Deno.test("copies staff rates only into the November 2026 cutover month", () => {
  const policy = getMonthlyFinanceCopyPolicy("2026-11");
  if (policy.studentRates || policy.classTuitionRates || policy.studentDiscounts || !policy.staffRates) {
    throw new Error("November copy should leave tuition settings for manual entry");
  }
});

Deno.test("copies class rates, student discounts, and staff rates from December onward", () => {
  for (const monthKey of ["2026-12", "2027-01"]) {
    const policy = getMonthlyFinanceCopyPolicy(monthKey);
    if (policy.studentRates || !policy.classTuitionRates || !policy.studentDiscounts || !policy.staffRates) {
      throw new Error(`${monthKey} should use the class tuition model`);
    }
  }
});

Deno.test("rejects malformed month keys", () => {
  let rejected = false;
  try {
    getMonthlyFinanceCopyPolicy("2026-13");
  } catch (error) {
    rejected = error instanceof RangeError;
  }
  if (!rejected) throw new Error("invalid month key should be rejected");
});
