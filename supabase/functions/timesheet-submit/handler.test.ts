import { createTimesheetSubmitHandler } from "./handler.ts";
import type { TimesheetSubmitStore } from "./store.ts";

const QA_TEACHER_ID = "f0740000-0000-0000-0000-000000000001";
const QA_SESSION_ID = "f0740000-0000-0000-0000-000000000101";

function fakeDependencies(role = "TEACHER") {
  const calls: unknown[][] = [];
  const store: TimesheetSubmitStore = {
    async submit(...args) {
      calls.push(args);
      return { timesheet_id: "f0740000-0000-0000-0000-000000000201", status: "PENDING" };
    },
  };
  return {
    calls,
    handler: createTimesheetSubmitHandler({
      async getCaller() {
        return {
          user: { id: QA_TEACHER_ID } as never,
          profile: { id: "qa-profile", user_id: QA_TEACHER_ID, role, status: "ACTIVE", username: null, force_password_change: false },
        };
      },
      getStore: () => store,
    }),
  };
}

async function post(handler: ReturnType<typeof createTimesheetSubmitHandler>, body: unknown) {
  return await handler(new Request("https://local.test/functions/v1/timesheet-submit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));
}

Deno.test("submits the existing teacher payload through the Edge Function store", async () => {
  const { handler, calls } = fakeDependencies();
  const response = await post(handler, { session_id: QA_SESSION_ID, notes: " QA ghi chú " });
  const body = await response.json() as { success?: boolean; data?: { status?: string } };

  if (response.status !== 200 || body.data?.status !== "PENDING") throw new Error("teacher submit should return PENDING");
  if (calls.length !== 1 || calls[0][0] !== QA_SESSION_ID || calls[0][2] !== "QA ghi chú") {
    throw new Error("store should receive the validated, trimmed submission");
  }
});

Deno.test("rejects invalid submission payloads and non-teacher roles", async () => {
  const invalid = fakeDependencies();
  const invalidResponse = await post(invalid.handler, { session_id: "not-a-uuid" });
  const invalidBody = await invalidResponse.json() as { error?: { code?: string } };
  if (invalidResponse.status !== 400 || invalidBody.error?.code !== "INVALID_INPUT") throw new Error("invalid session id should be rejected");
  if (invalid.calls.length) throw new Error("invalid payload should not reach the store");

  const admin = fakeDependencies("ADMIN");
  const deniedResponse = await post(admin.handler, { session_id: QA_SESSION_ID });
  const deniedBody = await deniedResponse.json() as { error?: { code?: string } };
  if (deniedResponse.status !== 403 || deniedBody.error?.code !== "FORBIDDEN") throw new Error("Admin should not use teacher submit endpoint");
  if (admin.calls.length) throw new Error("denied role should not reach the store");
});

