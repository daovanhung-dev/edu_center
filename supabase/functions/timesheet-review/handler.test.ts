import { createTimesheetReviewHandler, type TimesheetReviewDependencies } from "./handler.ts";
import type { TimesheetReviewStore } from "./store.ts";

const QA_ADMIN_ID = "f0730000-0000-0000-0000-000000000001";
const QA_TIMESHEET_ID = "f0730000-0000-0000-0000-000000000101";

interface StoreCalls {
  review: unknown[][];
  status: unknown[][];
  bulk: unknown[][];
  sync: unknown[][];
}

function fakeDependencies(role = "ADMIN") {
  const calls: StoreCalls = { review: [], status: [], bulk: [], sync: [] };
  const store: TimesheetReviewStore = {
    async review(...args) {
      calls.review.push(args);
      return { timesheet_id: args[0], status: args[1] ? "APPROVED" : "REJECTED" };
    },
    async setStatus(...args) {
      calls.status.push(args);
      return { timesheet_id: args[0], status: args[1], changed: true };
    },
    async bulkApproveMonth(...args) {
      calls.bulk.push(args);
      return { month_key: args[0], timesheets_approved: 2 };
    },
    async syncMonth(...args) {
      calls.sync.push(args);
      return {
        month_key: args[0], sessions_completed: 3, sessions_synced: 2,
        sessions_skipped_incomplete: 1, sessions_skipped_without_teacher: 0,
        timesheets_created_approved: 1, timesheets_approved: 1,
        timesheets_revoked: 0, timesheets_rejected: 0,
        timesheets_preserved: 1, teacher_eligibility_updated: 1,
      };
    },
  };
  const dependencies: TimesheetReviewDependencies = {
    async getCaller() {
      return {
        user: { id: QA_ADMIN_ID } as never,
        profile: { id: "qa-profile", user_id: QA_ADMIN_ID, role, status: "ACTIVE", username: null, force_password_change: false },
      };
    },
    getStore: () => store,
  };
  return { handler: createTimesheetReviewHandler(dependencies), calls };
}

async function post(handler: ReturnType<typeof createTimesheetReviewHandler>, body: unknown) {
  return await handler(new Request("https://local.test/functions/v1/timesheet-review", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));
}

async function responseBody(response: Response) {
  return await response.json() as { success?: boolean; data?: Record<string, unknown>; error?: { code?: string } };
}

Deno.test("keeps the original single-review payload and rejects without a reason", async () => {
  const { handler, calls } = fakeDependencies();
  const approved = await post(handler, { timesheet_id: QA_TIMESHEET_ID, approve: true });
  const approvedBody = await responseBody(approved);
  const rejected = await post(handler, { timesheet_id: QA_TIMESHEET_ID, approve: false });
  const rejectedBody = await responseBody(rejected);

  if (approved.status !== 200 || approvedBody.data?.status !== "APPROVED") throw new Error("legacy approval payload should remain supported");
  if (rejected.status !== 400 || rejectedBody.error?.code !== "REJECTION_REASON_REQUIRED") throw new Error("rejection should require a reason");
  if (calls.review.length !== 1 || calls.review[0][0] !== QA_TIMESHEET_ID) throw new Error("only the valid review should reach the store");
});

Deno.test("bulk approval and schedule sync require a valid month key", async () => {
  const { handler, calls } = fakeDependencies();
  const bulk = await post(handler, { operation: "bulk_approve_month", month_key: "2026-11" });
  const sync = await post(handler, { operation: "sync_month", month_key: "2026-11" });
  const invalid = await post(handler, { operation: "sync_month", month_key: "2026-13" });
  const bulkBody = await responseBody(bulk);
  const syncBody = await responseBody(sync);
  const invalidBody = await responseBody(invalid);

  if (bulk.status !== 200 || bulkBody.data?.timesheets_approved !== 2) throw new Error("bulk approve should return the processed count");
  if (sync.status !== 200 || syncBody.data?.timesheets_created_approved !== 1) throw new Error("month sync should return its reconciliation counts");
  if (invalid.status !== 400 || invalidBody.error?.code !== "INVALID_INPUT") throw new Error("invalid month should be rejected");
  if (calls.bulk.length !== 1 || calls.sync.length !== 1) throw new Error("only valid month operations should reach the store");
});

Deno.test("status correction accepts editable states and requires a reason", async () => {
  const { handler, calls } = fakeDependencies();
  const updated = await post(handler, {
    operation: "set_status", timesheet_id: QA_TIMESHEET_ID, status: "PENDING", reason: "QA sửa nhầm duyệt",
  });
  const missingReason = await post(handler, {
    operation: "set_status", timesheet_id: QA_TIMESHEET_ID, status: "APPROVED", reason: " ",
  });
  const revoked = await post(handler, {
    operation: "set_status", timesheet_id: QA_TIMESHEET_ID, status: "REVOKED", reason: "QA reason",
  });
  const updatedBody = await responseBody(updated);
  const missingReasonBody = await responseBody(missingReason);
  const revokedBody = await responseBody(revoked);

  if (updated.status !== 200 || updatedBody.data?.status !== "PENDING") throw new Error("editable status should be saved");
  if (missingReason.status !== 400 || missingReasonBody.error?.code !== "TIMESHEET_STATUS_REASON_REQUIRED") throw new Error("status correction should require a reason");
  if (revoked.status !== 409 || revokedBody.error?.code !== "TIMESHEET_REVOKED_IMMUTABLE") throw new Error("REVOKED should not be manually selectable");
  if (calls.status.length !== 1 || calls.status[0][1] !== "PENDING") throw new Error("invalid status corrections should not reach the store");
});

Deno.test("only active Admin roles may invoke review operations", async () => {
  const { handler, calls } = fakeDependencies("TEACHER");
  const response = await post(handler, { operation: "bulk_approve_month", month_key: "2026-11" });
  const body = await responseBody(response);

  if (response.status !== 403 || body.error?.code !== "FORBIDDEN") throw new Error("teacher should be denied timesheet approval operations");
  if (calls.bulk.length) throw new Error("denied caller should not reach the store");
});

