import { createSessionTeachersHandler } from "./handler.ts";
import type { SessionTeachersStore } from "./handler.ts";

const QA_ADMIN = "f0640000-0000-0000-0000-000000000001";
const QA_TEACHER = "f0640000-0000-0000-0000-000000000101";
const QA_SESSION = "f0640000-0000-0000-0000-000000000201";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function request(body: unknown, method = "POST") {
  return new Request("https://local.test/functions/v1/admin-session-teachers", {
    method,
    headers: { "Content-Type": "application/json" },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
}

function dependencies(options: {
  role?: string;
  status?: string;
} = {}) {
  const calls = { auth: 0, store: 0, reads: 0, assignments: 0, timesheets: 0, decisions: 0 };
  const store: SessionTeachersStore = {
    readEligibility: async () => {
      calls.reads += 1;
      return [{ session_id: QA_SESSION, staff_id: QA_TEACHER, timesheet_eligible: false }];
    },
    updateAssignment: async (sessionId, staffIds) => {
      calls.assignments += 1;
      return {
        session_id: sessionId,
        staff_ids: staffIds,
        attendance_finalized: true,
        timesheets_revoked: 1,
        timesheets_rejected: 0,
        timesheets_pending_created: 1,
      };
    },
    updateTimesheets: async (sessionId) => {
      calls.timesheets += 1;
      return {
        session_id: sessionId,
        status: "COMPLETED",
        timesheets_approved: 1,
        teachers_not_eligible: 0,
      };
    },
    updateTimesheetDecision: async (sessionId, staffId, eligible) => {
      calls.decisions += 1;
      return {
        session_id: sessionId,
        staff_id: staffId,
        status: "COMPLETED",
        eligible,
        timesheet_status: eligible ? "APPROVED" : "REVOKED",
      };
    },
  };

  return {
    calls,
    handler: createSessionTeachersHandler({
      getCaller: async () => {
        calls.auth += 1;
        return {
          user: { id: QA_ADMIN },
          profile: { role: options.role ?? "ADMIN", status: options.status ?? "ACTIVE" },
        };
      },
      getStore: () => {
        calls.store += 1;
        return store;
      },
    }),
  };
}

Deno.test("dispatches finalized assignment correction to the transaction store", async () => {
  const { calls, handler } = dependencies();
  const response = await handler(request({
    operation: "update_assignment",
    session_id: QA_SESSION,
    staff_ids: [QA_TEACHER],
  }));
  const body = await response.json();

  assert(response.status === 200 && body.data.attendance_finalized, "assignment correction should succeed");
  assert(calls.assignments === 1 && calls.timesheets === 0, "only assignment operation should run");
});

Deno.test("replaces the completed-session timesheet caller with the same Edge Function", async () => {
  const { calls, handler } = dependencies();
  const response = await handler(request({
    operation: "update_timesheets",
    session_id: QA_SESSION,
    teacher_decisions: [{ staff_id: QA_TEACHER, eligible: true }],
  }));
  const body = await response.json();

  assert(response.status === 200 && body.data.timesheets_approved === 1, "timesheet decision should be returned");
  assert(calls.timesheets === 1 && calls.assignments === 0, "only timesheet operation should run");
});

Deno.test("updates one completed-session teacher decision without sending sibling decisions", async () => {
  const { calls, handler } = dependencies();
  const response = await handler(request({
    operation: "update_timesheet_decision",
    session_id: QA_SESSION,
    staff_id: QA_TEACHER,
    eligible: false,
  }));
  const body = await response.json();

  assert(response.status === 200 && body.data.timesheet_status === "REVOKED", "single decision result should be returned");
  assert(calls.decisions === 1 && calls.timesheets === 0 && calls.assignments === 0, "only the targeted decision operation should run");
});

Deno.test("serves eligibility only through the scoped read operation", async () => {
  const { calls, handler } = dependencies({ role: "TEACHER" });
  const response = await handler(request({ operation: "read_eligibility", session_ids: [QA_SESSION] }));
  const body = await response.json();

  assert(response.status === 200 && body.data[0].timesheet_eligible === false, "eligible teacher should receive scoped result");
  assert(calls.reads === 1 && calls.assignments === 0 && calls.timesheets === 0, "read should not reach write operations");
});

Deno.test("rejects write operations for non-admin callers before opening the store", async () => {
  const { calls, handler } = dependencies({ role: "TEACHER" });
  const response = await handler(request({
    operation: "update_assignment",
    session_id: QA_SESSION,
    staff_ids: [QA_TEACHER],
  }));
  const body = await response.json();

  assert(response.status === 403 && body.error.code === "FORBIDDEN", "teacher write should be denied");
  assert(calls.store === 0, "denied write must not construct the store");
});

Deno.test("rejects duplicate assignment ids before entering the transaction", async () => {
  const { calls, handler } = dependencies();
  const response = await handler(request({
    operation: "update_assignment",
    session_id: QA_SESSION,
    staff_ids: [QA_TEACHER, QA_TEACHER],
  }));
  const body = await response.json();

  assert(response.status === 400 && body.error.code === "INVALID_INPUT", "duplicate ids should fail validation");
  assert(calls.store === 0, "invalid input must not construct the store");
});

Deno.test("rejects unsupported methods without authenticating", async () => {
  const { calls, handler } = dependencies();
  const response = await handler(request(null, "GET"));
  assert(response.status === 405, "GET should be rejected");
  assert(calls.auth === 0, "unsupported method should not authenticate");
});
