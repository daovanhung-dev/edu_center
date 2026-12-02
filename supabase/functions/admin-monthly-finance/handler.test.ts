import { createMonthlyFinanceHandler } from "./handler.ts";
import type { MonthlyFinanceDependencies } from "./handler.ts";
import type { MonthlyFinanceInput, MonthlyFinanceResult } from "./types.ts";

const QA_ADMIN = "f0640000-0000-0000-0000-000000000001";
const QA_CLASS = "f0640000-0000-0000-0000-000000000303";
const QA_STUDENT = "f0640000-0000-0000-0000-000000000404";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function request(body: unknown, method = "POST") {
  return new Request("https://local.test/functions/v1/admin-monthly-finance", {
    method,
    headers: { "Content-Type": "application/json" },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
}

function dependencies(overrides: Partial<MonthlyFinanceDependencies> = {}) {
  const calls: { auth: number; operations: MonthlyFinanceInput[] } = { auth: 0, operations: [] };
  const store = Object.fromEntries([
    "copyPreviousMonth", "saveStudentRate", "saveClassTuitionRate", "saveStudentTuitionDiscount",
    "saveTuitionCollectionMode", "confirmPrepaidSchedule", "saveStaffRate", "applyBatch", "recordPayment", "createEntry", "updateEntry", "archiveEntry",
  ].map((key) => [key, async (...args: unknown[]) => {
    const input = key === "copyPreviousMonth" ? { operation: key, month_key: args[0] } : args[0];
    calls.operations.push(input as MonthlyFinanceInput);
    return { saved: true } satisfies MonthlyFinanceResult;
  }])) as unknown as ReturnType<MonthlyFinanceDependencies["getStore"]>;
  const deps: MonthlyFinanceDependencies = {
    getCaller: async () => {
      calls.auth += 1;
      return { user: { id: QA_ADMIN }, profile: { role: "ADMIN", status: "ACTIVE" } };
    },
    getStore: () => store,
    ...overrides,
  };
  return { calls, deps };
}

Deno.test("saves a validated legacy monthly tuition rate only before the class tuition cutover", async () => {
  const { calls, deps } = dependencies();
  const handler = createMonthlyFinanceHandler(deps);
  const response = await handler(request({
    operation: "save_student_rate",
    month_key: "2026-10",
    class_id: QA_CLASS,
    student_id: QA_STUDENT,
    monthly_fee: 850000,
  }));
  const body = await response.json();
  assert(response.status === 200 && body.success, "valid admin finance input should be accepted");
  assert(calls.operations[0]?.monthly_fee === 850000, "the validated rate should reach the store");
});

Deno.test("saves a per-session class rate from November 2026", async () => {
  const { calls, deps } = dependencies();
  const handler = createMonthlyFinanceHandler(deps);
  const response = await handler(request({
    operation: "save_class_tuition_rate",
    month_key: "2026-11",
    class_id: QA_CLASS,
    session_fee: 0,
  }));
  assert(response.status === 200, "zero is a valid class per-session rate");
  assert(calls.operations[0]?.session_fee === 0, "validated class rate should reach the store");
});

Deno.test("accepts integer discounts from 0 through 100 and rejects fractional or out-of-range values", async () => {
  const { calls, deps } = dependencies();
  const handler = createMonthlyFinanceHandler(deps);
  const valid = await handler(request({
    operation: "save_student_tuition_discount",
    month_key: "2026-11",
    class_id: QA_CLASS,
    student_id: QA_STUDENT,
    discount_percent: 100,
  }));
  assert(valid.status === 200, "100 percent is a valid discount");
  const fractional = await handler(request({
    operation: "save_student_tuition_discount",
    month_key: "2026-11",
    class_id: QA_CLASS,
    student_id: QA_STUDENT,
    discount_percent: 12.5,
  }));
  const tooHigh = await handler(request({
    operation: "save_student_tuition_discount",
    month_key: "2026-11",
    class_id: QA_CLASS,
    student_id: QA_STUDENT,
    discount_percent: 101,
  }));
  assert(fractional.status === 400 && tooHigh.status === 400, "fractional and out-of-range discounts should be rejected");
  assert(calls.operations.length === 1 && calls.operations[0]?.discount_percent === 100, "invalid discounts must not reach the store");
});

Deno.test("validates and routes collection mode changes for post-cutover tuition periods", async () => {
  const { calls, deps } = dependencies();
  const handler = createMonthlyFinanceHandler(deps);
  const valid = await handler(request({
    operation: "save_tuition_collection_mode",
    month_key: "2026-11",
    class_id: QA_CLASS,
    collection_mode: "PREPAID",
  }));
  const invalid = await handler(request({
    operation: "save_tuition_collection_mode",
    month_key: "2026-10",
    class_id: QA_CLASS,
    collection_mode: "UNKNOWN",
  }));
  assert(valid.status === 200, "a valid prepaid mode should be accepted");
  assert(calls.operations[0]?.collection_mode === "PREPAID", "the validated collection mode should reach the store");
  assert(invalid.status === 400 && calls.operations.length === 1, "unsupported modes or legacy periods should be rejected");
});

Deno.test("requires a class and month to confirm a prepaid schedule", async () => {
  const { calls, deps } = dependencies();
  const handler = createMonthlyFinanceHandler(deps);
  const valid = await handler(request({
    operation: "confirm_prepaid_schedule",
    month_key: "2026-11",
    class_id: QA_CLASS,
  }));
  const invalid = await handler(request({ operation: "confirm_prepaid_schedule", month_key: "2026-10", class_id: QA_CLASS }));
  assert(valid.status === 200 && calls.operations[0]?.operation === "confirm_prepaid_schedule", "valid schedule confirmations should route to the store");
  assert(invalid.status === 400 && calls.operations.length === 1, "pre-cutover schedule confirmations should be rejected");
});

Deno.test("returns an actionable conflict when a prepaid schedule is not confirmed", async () => {
  const { deps } = dependencies();
  const store = deps.getStore();
  store.confirmPrepaidSchedule = async () => ({ saved: true });
  store.recordPayment = async () => {
    throw Object.assign(new Error("PREPAID_SCHEDULE_NOT_CONFIRMED"), { code: "PREPAID_SCHEDULE_NOT_CONFIRMED" });
  };
  const handler = createMonthlyFinanceHandler(deps);
  const response = await handler(request({
    operation: "record_payment",
    target_type: "TUITION",
    target_id: QA_CLASS,
    tuition_model: "CLASS_SESSION",
    student_id: QA_STUDENT,
    amount: 100000,
    transaction_date: "2026-11-30",
    payment_method: "CASH",
  }));
  const body = await response.json();
  assert(response.status === 409, "unconfirmed prepaid tuition should be returned as a conflict");
  assert(body.error.code === "PREPAID_SCHEDULE_NOT_CONFIRMED", "the confirmation error code should be preserved");
  assert(body.error.message.includes("chưa được chốt"), "the response should tell the Admin to confirm the schedule");
});

Deno.test("keeps the legacy monthly-rate command compatible during the frontend cutover", async () => {
  const { calls, deps } = dependencies();
  const handler = createMonthlyFinanceHandler(deps);
  const response = await handler(request({
    operation: "save_student_rate",
    month_key: "2026-11",
    class_id: QA_CLASS,
    student_id: QA_STUDENT,
    monthly_fee: 850000,
  }));
  assert(response.status === 200, "previously deployed clients may complete a legacy save during rollout");
  assert(calls.operations[0]?.monthly_fee === 850000, "the old operation remains backwards compatible");
});

Deno.test("rejects an unsafe or negative payment amount before writing", async () => {
  const { calls, deps } = dependencies();
  const handler = createMonthlyFinanceHandler(deps);
  const response = await handler(request({
    operation: "record_payment",
    target_type: "TUITION",
    target_id: QA_CLASS,
    amount: -100,
    transaction_date: "2026-11-30",
    payment_method: "CASH",
  }));
  assert(response.status === 400, "negative payments should be rejected");
  assert(calls.operations.length === 0, "invalid requests must not reach the store");
});

Deno.test("routes a class-session tuition payment with the selected student", async () => {
  const { calls, deps } = dependencies();
  const handler = createMonthlyFinanceHandler(deps);
  const response = await handler(request({
    operation: "record_payment",
    target_type: "TUITION",
    target_id: QA_CLASS,
    tuition_model: "CLASS_SESSION",
    student_id: QA_STUDENT,
    amount: 50000,
    transaction_date: "2026-11-30",
    payment_method: "CASH",
  }));
  assert(response.status === 200, "class-session tuition payments should be accepted");
  assert(calls.operations[0]?.tuition_model === "CLASS_SESSION" && calls.operations[0]?.student_id === QA_STUDENT,
    "the model and selected student should reach the transactional store");
});

Deno.test("requires a student id for a class-session tuition payment", async () => {
  const { calls, deps } = dependencies();
  const handler = createMonthlyFinanceHandler(deps);
  const response = await handler(request({
    operation: "record_payment",
    target_type: "TUITION",
    target_id: QA_CLASS,
    tuition_model: "CLASS_SESSION",
    amount: 50000,
    transaction_date: "2026-11-30",
    payment_method: "CASH",
  }));
  assert(response.status === 400, "a class-session payment without a student must be rejected");
  assert(calls.operations.length === 0, "invalid payment targets must not reach the store");
});

Deno.test("normalizes and routes tuition settings and explicit payments as one batch", async () => {
  const { calls, deps } = dependencies();
  const handler = createMonthlyFinanceHandler(deps);
  const response = await handler(request({
    operation: "apply_batch", scope: "TUITION", month_key: "2026-11",
    class_tuition_rates: [{ class_id: QA_CLASS, session_fee: 250000 }],
    student_discounts: [{ class_id: QA_CLASS, student_id: QA_STUDENT, discount_percent: 10 }],
    collection_modes: [{ class_id: QA_CLASS, collection_mode: "POSTPAID" }],
    payments: [{ class_id: QA_CLASS, student_id: QA_STUDENT, amount: 100000 }],
    transaction_date: "2026-11-30", payment_method: "BANK_TRANSFER",
  }));
  const body = await response.json();
  assert(response.status === 200 && body.success, "a valid tuition batch should be accepted");
  const input = calls.operations[0];
  assert(input.operation === "apply_batch" && input.scope === "TUITION", "the handler should route exactly one batch operation");
  assert(input.class_tuition_rates?.[0]?.session_fee === 250000 && input.student_discounts?.[0]?.discount_percent === 10,
    "all changed settings should be normalized into the same batch");
  assert(input.payments?.[0]?.amount === 100000 && input.transaction_date === "2026-11-30"
    && input.payment_method === "BANK_TRANSFER", "only submitted payments should receive the shared transaction metadata");
});

Deno.test("rejects empty, duplicate, or incompatible batches before reaching the store", async () => {
  const { calls, deps } = dependencies();
  const handler = createMonthlyFinanceHandler(deps);
  const empty = await handler(request({ operation: "apply_batch", scope: "TUITION", month_key: "2026-11" }));
  const duplicate = await handler(request({
    operation: "apply_batch", scope: "TUITION", month_key: "2026-11",
    class_tuition_rates: [
      { class_id: QA_CLASS, session_fee: 250000 },
      { class_id: QA_CLASS, session_fee: 300000 },
    ],
  }));
  const incompatible = await handler(request({
    operation: "apply_batch", scope: "TUITION", month_key: "2026-11",
    staff_rates: [{ class_id: QA_CLASS, staff_id: "f0640000-0000-0000-0000-000000000505", session_fee: 100000 }],
  }));
  const noSharedPaymentDate = await handler(request({
    operation: "apply_batch", scope: "STAFF", month_key: "2026-11",
    payments: [{ class_id: QA_CLASS, staff_id: "f0640000-0000-0000-0000-000000000505", amount: 100000 }],
    payment_method: "CASH",
  }));
  assert([empty.status, duplicate.status, incompatible.status, noSharedPaymentDate.status].every((status) => status === 400),
    "malformed, duplicate, incompatible, or incomplete payment batches should be rejected");
  assert(calls.operations.length === 0, "invalid batches must not reach the store");
});

Deno.test("denies non-admin roles before accessing finance data", async () => {
  const { calls, deps } = dependencies({
    getCaller: async () => ({ user: { id: QA_ADMIN }, profile: { role: "TEACHER", status: "ACTIVE" } }),
  });
  const handler = createMonthlyFinanceHandler(deps);
  const response = await handler(request({ operation: "copy_previous_month", month_key: "2026-11" }));
  assert(response.status === 403, "teacher role should be denied");
  assert(calls.operations.length === 0, "forbidden requests must not reach the store");
});

Deno.test("archives entries with a reason and routes the normalized operation", async () => {
  const { calls, deps } = dependencies();
  const handler = createMonthlyFinanceHandler(deps);
  const response = await handler(request({
    operation: "archive_entry",
    id: QA_CLASS,
    reason: "QA-duplicate",
  }));
  assert(response.status === 200, "valid archive action should be accepted");
  assert(calls.operations[0]?.reason === "QA-duplicate", "archive reason should be retained");
});
