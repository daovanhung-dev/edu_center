import type { Sql } from "npm:postgres@3.4.7";
import { createMonthlyFinanceStore } from "./store.ts";
import type { MonthlyFinanceInput } from "./types.ts";

const QA_ADMIN = "f0720000-0000-0000-0000-000000000001";
const QA_CLASS = "f0720000-0000-0000-0000-000000000401";
const QA_STUDENT = "f0720000-0000-0000-0000-000000000201";
const QA_STAFF = "f0720000-0000-0000-0000-000000000202";
const QA_RATE = "f0720000-0000-0000-0000-000000000601";

type FakeOptions = {
  mode?: "POSTPAID" | "PREPAID";
  confirmedAt?: string | null;
  amountDue?: number;
  amountPaid?: number;
  paymentExists?: boolean;
};

function fakeSql(options: FakeOptions = {}) {
  const queries: Array<{ sql: string; values: unknown[] }> = [];
  const transactions = { begun: 0, committed: 0, rolledBack: 0 };
  const mode = options.mode ?? "POSTPAID";
  const confirmedAt = options.confirmedAt ?? null;
  const tag = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join(" ? ").replace(/\s+/g, " ").trim();
    queries.push({ sql, values });
    if (sql.includes("set_config('request.jwt.claim.sub'")) return [];
    if (sql.includes("from public.profiles")) return [{ allowed: true }];
    if (sql.includes("select exists (") && sql.includes("from public.session_staff ss")) return [{ allowed: true }];
    if (sql.includes("select to_jsonb(rate) as row from public.monthly_finance_staff_rates")) return [];
    if (sql.includes("select id from public.monthly_finance_staff_rates") && sql.includes("where class_id =")) return [{ id: QA_RATE }];
    if (sql.includes("select id, class_id, staff_id, session_fee from public.monthly_finance_staff_rates")) {
      return [{ id: QA_RATE, class_id: QA_CLASS, staff_id: QA_STAFF, session_fee: 100, year: 2026, month: 11 }];
    }
    if (sql.includes("with earned as (")) return [{ amount_due: options.amountDue ?? 200, amount_paid: options.amountPaid ?? 0 }];
    if (sql.includes("select id from public.monthly_finance_tuition_class_rates")) return [];
    if (sql.includes("select id, class_id, year, month, session_fee from public.monthly_finance_tuition_class_rates")) {
      return [{ id: QA_RATE, class_id: QA_CLASS, year: 2026, month: 11, session_fee: 101 }];
    }
    if (sql.includes("select id, class_id, student_id, year, month, monthly_fee from public.monthly_finance_student_rates")) {
      return [{ id: QA_RATE, class_id: QA_CLASS, student_id: QA_STUDENT, year: 2026, month: 11, monthly_fee: 900 }];
    }
    if (sql.includes("select collection_mode, schedule_confirmed_at")) return [{ collection_mode: mode, schedule_confirmed_at: confirmedAt }];
    if (sql.includes("select schedule_confirmed_at")) return [{ schedule_confirmed_at: confirmedAt }];
    if (sql.includes("select id from public.class_memberships")) return [{ id: "f0720000-0000-0000-0000-000000000701" }];
    if (sql.includes("select id from public.students")) return [{ id: QA_STUDENT }];
    if (sql.includes("select discount_percent from public.monthly_finance_tuition_student_discounts")) return [{ discount_percent: 50 }];
    if (sql.includes("select adjustment_amount from public.monthly_finance_tuition_student_adjustments")) return [];
    if (sql.includes("with service_sessions as")) return [{ amount_due: options.amountDue ?? 51, amount_paid: options.amountPaid ?? 0 }];
    if (sql.includes("with month_sessions as")) return [{ amount_due: options.amountDue ?? 100, amount_paid: options.amountPaid ?? 0 }];
    if (sql.includes("select exists ( select 1 from public.monthly_finance_entries entry")) return [{ exists: options.paymentExists ?? false }];
    if (sql.includes("insert into public.monthly_finance_entries(")) return [{ id: "f0720000-0000-0000-0000-000000000801" }];
    if (sql.includes("returning to_jsonb(monthly_finance_staff_rates) as row")) {
      return [{ row: { id: QA_RATE, class_id: QA_CLASS, staff_id: QA_STAFF, session_fee: 100 } }];
    }
    if (sql.includes("select to_jsonb(setting) as row from public.monthly_finance_tuition_class_settings")) {
      return [{ row: { id: "f0720000-0000-0000-0000-000000000901", collection_mode: mode, schedule_confirmed_at: confirmedAt } }];
    }
    if (sql.includes("returning to_jsonb(monthly_finance_tuition_class_settings) as row")) {
      return [{ row: { id: "f0720000-0000-0000-0000-000000000901", collection_mode: "PREPAID", schedule_confirmed_at: confirmedAt } }];
    }
    if (sql.includes("insert into public.monthly_finance_tuition_class_settings")) return [];
    if (sql.includes("insert into public.monthly_finance_tuition_class_rates")) return [];
    if (sql.includes("insert into public.monthly_finance_tuition_student_discounts")) return [];
    if (sql.includes("insert into public.monthly_finance_staff_rates")) return [];
    if (sql.includes("insert into public.monthly_finance_student_rates")) return [];
    if (sql.includes("select public.write_audit")) return [];
    if (sql.includes("insert into public.monthly_finance_tuition_class_settings(class_id, year, month, collection_mode, created_by)")) return [];
    if (sql.includes("insert into public.monthly_finance_tuition_class_rates(class_id, year, month, session_fee, created_by)")) return [];
    if (sql.includes("insert into public.monthly_finance_tuition_student_discounts(class_id, student_id, year, month, discount_percent, created_by)")) return [];
    if (sql.includes("insert into public.monthly_finance_staff_rates(class_id, staff_id, year, month, session_fee, created_by)")) return [];
    throw new Error(`Unexpected fake SQL: ${sql}`);
  };
  const sql = Object.assign(tag, {
    begin: async <T>(operation: (tx: typeof tag) => Promise<T>) => {
      transactions.begun += 1;
      try {
        const result = await operation(tag);
        transactions.committed += 1;
        return result;
      } catch (error) {
        transactions.rolledBack += 1;
        throw error;
      }
    },
    json: (value: unknown) => value,
  }) as unknown as Sql;
  return { store: createMonthlyFinanceStore(sql), queries, transactions };
}

function paymentInput(amount = 51, tuitionModel: "MONTHLY" | "CLASS_SESSION" = "CLASS_SESSION"): MonthlyFinanceInput {
  return {
    operation: "record_payment",
    target_type: "TUITION",
    tuition_model: tuitionModel,
    target_id: QA_RATE,
    student_id: QA_STUDENT,
    amount,
    transaction_date: "2026-11-30",
    payment_method: "CASH",
  };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("refuses prepaid tuition until the class schedule is confirmed", async () => {
  const { store, queries } = fakeSql({ mode: "PREPAID", confirmedAt: null });
  let code = "";
  try {
    await store.recordPayment(paymentInput(), QA_ADMIN);
  } catch (error) {
    code = (error as { code?: string }).code ?? "";
  }
  assert(code === "PREPAID_SCHEDULE_NOT_CONFIRMED", "unconfirmed prepaid periods must reject payments");
  assert(!queries.some((query) => query.sql.includes("insert into public.monthly_finance_entries")), "a rejected payment must not be written");
});

Deno.test("recalculates prepaid payment using roster, service month, absent and excused credits", async () => {
  const { store, queries } = fakeSql({ mode: "PREPAID", confirmedAt: "2026-11-30T10:00:00Z", amountDue: 51 });
  const result = await store.recordPayment(paymentInput(), QA_ADMIN);
  const dueQuery = queries.find((query) => query.sql.includes("with service_sessions as"));
  assert(result.saved === true, "a payment within the recomputed prepaid balance should save");
  assert(dueQuery?.sql.includes("public.session_students"), "the server must require student roster membership on each session");
  assert(dueQuery?.sql.includes("attendance.status in ('ABSENT', 'EXCUSED')"), "makeup credits must come from ABSENT or EXCUSED attendance");
  assert(dueQuery?.sql.includes("and not exists ( select 1 from public.student_attendances attendance"), "absent and excused service sessions must not be billed");
  assert(dueQuery?.sql.includes("public.class_memberships"), "the server must check membership effective on the business date");
  assert(dueQuery?.sql.includes("greatest(0, counts.eligible - least(counts.eligible, makeup.non_billable_count))"), "makeups are capped before applying the discount");
  assert(dueQuery?.sql.includes("Asia/Ho_Chi_Minh"), "session boundaries must use the business timezone");
  assert(queries.some((query) => query.sql.includes("s.status = 'COMPLETED'")), "the makeup source only includes completed sessions");
});

Deno.test("calculates postpaid payments from completed rostered sessions excluding absences", async () => {
  const { store, queries } = fakeSql({ mode: "POSTPAID", amountDue: 400 });
  const result = await store.recordPayment(paymentInput(400), QA_ADMIN);
  const dueQuery = queries.find((query) => query.sql.includes("with service_sessions as"));
  assert(result.saved === true, "a valid postpaid balance should be payable without schedule confirmation");
  assert(dueQuery?.sql.includes("s.status <> 'CANCELLED'") && dueQuery.sql.includes("s.status = 'COMPLETED'"), "postpaid only counts completed sessions");
  assert(dueQuery?.sql.includes("attendance.status in ('ABSENT', 'EXCUSED')"), "postpaid excludes absent and excused attendance");
  assert(dueQuery?.values.includes(false), "the server disables prepaid makeup credits in postpaid mode");
  assert(!queries.some((query) => query.sql.includes("PREPAID_SCHEDULE_NOT_CONFIRMED")), "postpaid must not require schedule confirmation");
});

Deno.test("recalculates legacy monthly tuition with roster and attendance exclusions", async () => {
  const { store, queries } = fakeSql({ amountDue: 100 });
  const result = await store.recordPayment(paymentInput(100, "MONTHLY"), QA_ADMIN);
  const dueQuery = queries.find((query) => query.sql.includes("with month_sessions as"));
  assert(result.saved === true, "a valid recalculated legacy monthly balance should be payable");
  assert(dueQuery?.sql.includes("public.session_students"), "monthly tuition must require the student to be in the session roster");
  assert(dueQuery?.sql.includes("public.student_attendances"), "monthly tuition must read attendance status");
  assert(dueQuery?.sql.includes("not exists ( select 1 from public.student_attendances attendance"), "monthly tuition must exclude absent and excused sessions");
  assert(dueQuery?.sql.includes("public.class_memberships"), "monthly tuition must keep membership date eligibility");
});

Deno.test("rejects prepaid overpayment against the recomputed server-side balance", async () => {
  const { store, queries } = fakeSql({ mode: "PREPAID", confirmedAt: "2026-11-30T10:00:00Z", amountDue: 50 });
  let code = "";
  try {
    await store.recordPayment(paymentInput(51), QA_ADMIN);
  } catch (error) {
    code = (error as { code?: string }).code ?? "";
  }
  assert(code === "PAYMENT_EXCEEDS_BALANCE", "overpayments must be refused after server recalculation");
  assert(!queries.some((query) => query.sql.includes("insert into public.monthly_finance_entries")), "an overpayment must not be written");
});

Deno.test("locks the collection mode after any existing class-period tuition transaction", async () => {
  const { store, queries } = fakeSql({ mode: "PREPAID", confirmedAt: "2026-11-30T10:00:00Z", paymentExists: true });
  let code = "";
  try {
    await store.saveTuitionCollectionMode({
      operation: "save_tuition_collection_mode", month_key: "2026-11", class_id: QA_CLASS, collection_mode: "POSTPAID",
    }, QA_ADMIN);
  } catch (error) {
    code = (error as { code?: string }).code ?? "";
  }
  assert(code === "TUITION_COLLECTION_MODE_LOCKED", "the mode must remain fixed after the first class-period payment");
  assert(!queries.some((query) => query.sql.includes("returning to_jsonb(monthly_finance_tuition_class_settings)")), "a locked mode must not be changed");
});

Deno.test("copies collection mode without copying the source schedule confirmation", async () => {
  const { store, queries } = fakeSql();
  const result = await store.copyPreviousMonth("2026-12", QA_ADMIN);
  const settingsInsert = queries.find((query) => query.sql.includes("insert into public.monthly_finance_tuition_class_settings(class_id, year, month, collection_mode, created_by)"));
  assert(result.copied_collection_modes === 0, "copy counts should report inserted settings only");
  assert(settingsInsert?.sql.includes("collection_mode"), "copy preserves the previous collection mode");
  assert(!settingsInsert?.sql.includes("schedule_confirmed_at"), "copy must not preserve schedule confirmation");
  assert(!settingsInsert?.sql.includes("schedule_confirmed_by"), "copy must not preserve the confirmer");
});

Deno.test("saves staff rates and payments in one outer transaction", async () => {
  const { store, transactions } = fakeSql();
  const result = await store.applyBatch({
    operation: "apply_batch", scope: "STAFF", month_key: "2026-11",
    staff_rates: [{ class_id: QA_CLASS, staff_id: QA_STAFF, session_fee: 100 }],
    payments: [{ class_id: QA_CLASS, staff_id: QA_STAFF, amount: 150 }],
    transaction_date: "2026-11-30", payment_method: "BANK_TRANSFER",
  }, QA_ADMIN);

  assert(result.saved === true && result.saved_settings === 1 && result.saved_payments === 1, "batch counts should report both saved rows");
  assert(result.payment_total === 150, "payment total should include only explicit payments");
  assert(transactions.begun === 1 && transactions.committed === 1 && transactions.rolledBack === 0,
    "settings and payment must share one committed transaction");
});

Deno.test("rolls all batch settings back when a payment fails server-side validation", async () => {
  const { store, transactions } = fakeSql({ amountDue: 50 });
  let code = "";
  let details: Record<string, unknown> | undefined;
  try {
    await store.applyBatch({
      operation: "apply_batch", scope: "STAFF", month_key: "2026-11",
      staff_rates: [{ class_id: QA_CLASS, staff_id: QA_STAFF, session_fee: 100 }],
      payments: [{ class_id: QA_CLASS, staff_id: QA_STAFF, amount: 150 }],
      transaction_date: "2026-11-30", payment_method: "BANK_TRANSFER",
    }, QA_ADMIN);
  } catch (error) {
    code = (error as { code?: string }).code ?? "";
    details = (error as { details?: Record<string, unknown> }).details;
  }

  assert(code === "FINANCE_BATCH_ITEM_FAILED", "the failed batch should surface its row-level conflict code");
  assert(details?.item_type === "staff_payment" && details.row_key === `${QA_CLASS}:${QA_STAFF}`,
    "the conflict should identify the failed staff row");
  assert(details.reason_code === "PAYMENT_EXCEEDS_BALANCE", "the wrapped reason should preserve server balance validation");
  assert(transactions.begun === 1 && transactions.committed === 0 && transactions.rolledBack === 1,
    "a failed payment must roll back all preceding rate writes in the outer transaction");
});
