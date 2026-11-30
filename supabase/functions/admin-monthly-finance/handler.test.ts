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
    "copyPreviousMonth", "saveStudentRate", "saveStaffRate", "recordPayment", "createEntry", "updateEntry", "archiveEntry",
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

Deno.test("saves a validated monthly tuition rate through the admin store", async () => {
  const { calls, deps } = dependencies();
  const handler = createMonthlyFinanceHandler(deps);
  const response = await handler(request({
    operation: "save_student_rate",
    month_key: "2026-11",
    class_id: QA_CLASS,
    student_id: QA_STUDENT,
    monthly_fee: 850000,
  }));
  const body = await response.json();
  assert(response.status === 200 && body.success, "valid admin finance input should be accepted");
  assert(calls.operations[0]?.monthly_fee === 850000, "the validated rate should reach the store");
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
