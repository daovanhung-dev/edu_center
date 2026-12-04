import { createSessionRosterHandler } from "./handler.ts";
import type { SessionRosterStore } from "./handler.ts";

const QA_ADMIN = "f0640000-0000-0000-0000-000000000001";
const QA_TEACHER = "f0640000-0000-0000-0000-000000000101";
const QA_SESSION = "f0640000-0000-0000-0000-000000000201";
const QA_STUDENT = "f0640000-0000-0000-0000-000000000301";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function request(body: unknown, method = "POST") {
  return new Request("https://local.test/functions/v1/admin-session-roster", {
    method,
    headers: { "Content-Type": "application/json" },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
}

function dependencies(options: { role?: string; status?: string } = {}) {
  const calls = { auth: 0, store: 0, updates: 0, syncs: 0, protectionReads: 0 };
  const store: SessionRosterStore = {
    updateSessionRoster: async (sessionId, studentIds) => {
      calls.updates += 1;
      return {
        session_id: sessionId,
        added: studentIds.length,
        removed: 0,
        retained_with_history: 0,
        removed_attendances: 0,
        removed_snapshots: 0,
        student_count: studentIds.length,
      };
    },
    syncSessionRoster: async (sessionId) => {
      calls.syncs += 1;
      return {
        session_id: sessionId,
        added: 1,
        removed: 2,
        retained_with_history: 0,
        removed_attendances: 1,
        removed_snapshots: 2,
        student_count: 3,
      };
    },
    readSessionRosterProtection: async (sessionId, studentIds) => {
      calls.protectionReads += 1;
      return {
        session_id: sessionId,
        students: studentIds.map((student_id) => ({
          student_id,
          has_financial_snapshot: student_id === QA_STUDENT,
        })),
      };
    },
  };
  const handler = createSessionRosterHandler({
    getCaller: async () => {
      calls.auth += 1;
      return {
        user: { id: QA_ADMIN },
        profile: {
          role: options.role ?? "ADMIN",
          status: options.status ?? "ACTIVE",
        },
      };
    },
    getStore: () => {
      calls.store += 1;
      return store;
    },
  });
  return { calls, handler };
}

Deno.test("routes synchronization through the session roster transaction", async () => {
  const { calls, handler } = dependencies();
  const response = await handler(
    request({ operation: "sync", session_id: QA_SESSION }),
  );
  const body = await response.json();

  assert(
    response.status === 200,
    "future scheduled roster sync should succeed",
  );
  assert(
    body.data.removed_attendances === 1 && body.data.removed_snapshots === 2,
    "sync should report deleted linked records",
  );
  assert(
    calls.syncs === 1 && calls.updates === 0,
    "sync should call only the sync store method",
  );
});

Deno.test("routes manual roster edits through the same guarded transaction", async () => {
  const { calls, handler } = dependencies();
  const response = await handler(request({
    operation: "update",
    session_id: QA_SESSION,
    student_ids: [QA_STUDENT],
  }));
  const body = await response.json();

  assert(
    response.status === 200 && body.data.student_count === 1,
    "valid manual roster edit should succeed",
  );
  assert(
    calls.updates === 1 && calls.syncs === 0,
    "manual edit should call only the update store method",
  );
});

Deno.test("routes snapshot protection reads and returns only presence metadata", async () => {
  const { calls, handler } = dependencies();
  const response = await handler(request({
    operation: "read_protection",
    session_id: QA_SESSION,
    student_ids: [QA_STUDENT],
  }));
  const body = await response.json();

  assert(response.status === 200, "valid protection read should succeed");
  assert(
    body.data.session_id === QA_SESSION &&
      body.data.students[0].has_financial_snapshot === true,
    "protection read should return the requested snapshot presence flag",
  );
  assert(
    !("monthly_fee_snapshot" in body.data.students[0]) &&
      !("session_unit_value" in body.data.students[0]),
    "protection read must not return snapshot values",
  );
  assert(
    calls.protectionReads === 1 && calls.updates === 0 && calls.syncs === 0,
    "read operation must not call a roster mutation",
  );
});

Deno.test("rejects duplicate or malformed protection student ids before entering the store", async () => {
  const { calls, handler } = dependencies();
  const response = await handler(request({
    operation: "read_protection",
    session_id: QA_SESSION,
    student_ids: [QA_STUDENT, QA_STUDENT],
  }));
  const body = await response.json();

  assert(
    response.status === 400 && body.error.code === "INVALID_INPUT",
    "duplicate protection ids should be rejected",
  );
  assert(calls.store === 0, "invalid protection input must not construct the store");
});

Deno.test("rejects non-admin callers before constructing the store", async () => {
  const { calls, handler } = dependencies({ role: "TEACHER" });
  const response = await handler(
    request({ operation: "sync", session_id: QA_SESSION }),
  );
  const body = await response.json();

  assert(
    response.status === 403 && body.error.code === "FORBIDDEN",
    "teacher writes should be forbidden",
  );
  assert(calls.store === 0, "forbidden callers must not construct the store");
});

Deno.test("rejects inactive Admin callers before constructing the store", async () => {
  const { calls, handler } = dependencies({ status: "INACTIVE" });
  const response = await handler(
    request({ operation: "sync", session_id: QA_SESSION }),
  );
  const body = await response.json();

  assert(
    response.status === 403 && body.error.code === "FORBIDDEN",
    "inactive callers should be forbidden",
  );
  assert(calls.store === 0, "inactive callers must not construct the store");
});

Deno.test("rejects duplicate or malformed student ids before entering the store", async () => {
  const { calls, handler } = dependencies();
  const response = await handler(request({
    operation: "update",
    session_id: QA_SESSION,
    student_ids: [QA_STUDENT, QA_STUDENT],
  }));
  const body = await response.json();

  assert(
    response.status === 400 && body.error.code === "INVALID_INPUT",
    "duplicate ids should be rejected",
  );
  assert(calls.store === 0, "invalid input must not construct the store");
});

Deno.test("rejects unsupported methods without authenticating", async () => {
  const { calls, handler } = dependencies();
  const response = await handler(request(null, "GET"));

  assert(response.status === 405, "GET should be rejected");
  assert(calls.auth === 0, "unsupported methods must not authenticate");
});
