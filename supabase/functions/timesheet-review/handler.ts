import { handleOptions } from "../_shared/cors.ts";
import type { Caller } from "../_shared/auth.ts";
import { fail, fromError, ok } from "../_shared/response.ts";
import type { EditableTimesheetStatus, TimesheetReviewStore } from "./store.ts";

export interface TimesheetReviewDependencies {
  getCaller(req: Request): Promise<Caller>;
  getStore(): TimesheetReviewStore;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const EDITABLE_STATUSES = new Set<EditableTimesheetStatus>(["PENDING", "APPROVED", "REJECTED"]);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validMonth(value: unknown): value is string {
  return typeof value === "string" && MONTH_PATTERN.test(value);
}

export function createTimesheetReviewHandler(dependencies: TimesheetReviewDependencies) {
  return async (req: Request): Promise<Response> => {
    const options = handleOptions(req);
    if (options) return options;
    if (req.method !== "POST") return fail("METHOD_NOT_ALLOWED", "Chỉ hỗ trợ POST.", 405);

    let caller: Caller;
    try {
      caller = await dependencies.getCaller(req);
    } catch (error) {
      return fromError(error, undefined, { stage: "auth" });
    }
    if (caller.profile.status !== "ACTIVE" || !["ADMIN", "ROOT_ADMIN"].includes(caller.profile.role)) {
      return fail("FORBIDDEN", "Chỉ Admin mới được xử lý yêu cầu chấm công.", 403);
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return fail("INVALID_INPUT", "Thông tin duyệt chấm công không hợp lệ.", 400);
    }
    if (!isObject(body)) return fail("INVALID_INPUT", "Thông tin duyệt chấm công không hợp lệ.", 400);

    const operation = body.operation;
    if (operation === "bulk_approve_month" || operation === "sync_month") {
      if (!validMonth(body.month_key)) return fail("INVALID_INPUT", "Tháng chấm công không hợp lệ.", 400);
      try {
        const store = dependencies.getStore();
        const result = operation === "bulk_approve_month"
          ? await store.bulkApproveMonth(body.month_key, caller.user.id)
          : await store.syncMonth(body.month_key, caller.user.id);
        return ok(result);
      } catch (error) {
        return fromError(error, undefined, { stage: operation, role: caller.profile.role });
      }
    }

    if (operation === "set_status") {
      if (body.status === "REVOKED") {
        return fail("TIMESHEET_REVOKED_IMMUTABLE", "Yêu cầu đã thu hồi theo phân công và không thể sửa trạng thái trực tiếp.", 409);
      }
      if (typeof body.timesheet_id !== "string" || !UUID_PATTERN.test(body.timesheet_id)
        || typeof body.status !== "string" || !EDITABLE_STATUSES.has(body.status as EditableTimesheetStatus)) {
        return fail("INVALID_INPUT", "Trạng thái chấm công không hợp lệ.", 400);
      }
      if (typeof body.reason !== "string" || !body.reason.trim()) {
        return fail("TIMESHEET_STATUS_REASON_REQUIRED", "Chọn trạng thái và nhập lý do chỉnh sửa.", 400);
      }
      if (body.reason.trim().length > 500) {
        return fail("INVALID_INPUT", "Lý do chỉnh sửa tối đa 500 ký tự.", 400);
      }
      try {
        const result = await dependencies.getStore().setStatus(
          body.timesheet_id,
          body.status as EditableTimesheetStatus,
          body.reason.trim(),
          caller.user.id,
        );
        return ok(result);
      } catch (error) {
        return fromError(error, undefined, { stage: "timesheet_status_update", role: caller.profile.role });
      }
    }

    // Keep the original single-review payload compatible with already deployed clients.
    if ((operation === undefined || operation === "review")
      && typeof body.timesheet_id === "string" && UUID_PATTERN.test(body.timesheet_id)
      && typeof body.approve === "boolean"
      && (body.reason == null || typeof body.reason === "string")) {
      const reason = typeof body.reason === "string" ? body.reason.trim() || null : null;
      if (!body.approve && !reason) {
        return fail("REJECTION_REASON_REQUIRED", "Nhập lý do trước khi từ chối chấm công.", 400);
      }
      if (reason && reason.length > 500) {
        return fail("INVALID_INPUT", "Lý do từ chối tối đa 500 ký tự.", 400);
      }
      try {
        return ok(await dependencies.getStore().review(
          body.timesheet_id,
          body.approve,
          reason,
          caller.user.id,
        ));
      } catch (error) {
        return fromError(error, undefined, { stage: "timesheet_review", role: caller.profile.role });
      }
    }

    return fail("INVALID_INPUT", "Thông tin duyệt chấm công không hợp lệ.", 400);
  };
}

