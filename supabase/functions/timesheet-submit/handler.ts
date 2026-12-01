import { handleOptions } from "../_shared/cors.ts";
import { fail, fromError, ok } from "../_shared/response.ts";
import type { Caller } from "../_shared/auth.ts";
import type { TimesheetSubmitStore } from "./store.ts";

export interface TimesheetSubmitDependencies {
  getCaller(req: Request): Promise<Caller>;
  getStore(): TimesheetSubmitStore;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createTimesheetSubmitHandler(dependencies: TimesheetSubmitDependencies) {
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
    if (caller.profile.role !== "TEACHER" || caller.profile.status !== "ACTIVE") {
      return fail("FORBIDDEN", "Chỉ giáo viên đang hoạt động mới có thể gửi chấm công.", 403);
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return fail("INVALID_INPUT", "Thông tin chấm công không hợp lệ.", 400);
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return fail("INVALID_INPUT", "Thông tin chấm công không hợp lệ.", 400);
    }
    const input = body as { session_id?: unknown; notes?: unknown };
    if (typeof input.session_id !== "string" || !UUID_PATTERN.test(input.session_id)
      || (input.notes != null && (typeof input.notes !== "string" || input.notes.length > 2000))) {
      return fail("INVALID_INPUT", "Thông tin chấm công không hợp lệ.", 400);
    }

    try {
      const result = await dependencies.getStore().submit(
        input.session_id,
        caller.user.id,
        typeof input.notes === "string" ? input.notes.trim() || null : null,
      );
      return ok(result);
    } catch (error) {
      return fromError(error, undefined, { stage: "timesheet_submit", role: caller.profile.role });
    }
  };
}

