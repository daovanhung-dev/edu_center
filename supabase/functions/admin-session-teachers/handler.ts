import { handleOptions } from "../_shared/cors.ts";
import { fail, fromError, ok } from "../_shared/response.ts";
import type {
  AssignmentUpdateResult,
  EligibilityRow,
  ReadEligibilityInput,
  SessionTeachersCaller,
  SessionTeachersInput,
  TimesheetDecisionUpdateResult,
  TimesheetUpdateResult,
  UpdateAssignmentInput,
  UpdateTimesheetDecisionInput,
  UpdateTimesheetsInput,
} from "./types.ts";

export interface SessionTeachersStore {
  readEligibility(sessionIds: string[], actorUserId: string): Promise<EligibilityRow[]>;
  updateAssignment(
    sessionId: string,
    staffIds: string[],
    actorUserId: string,
  ): Promise<AssignmentUpdateResult>;
  updateTimesheets(
    sessionId: string,
    decisions: UpdateTimesheetsInput["teacher_decisions"],
    actorUserId: string,
  ): Promise<TimesheetUpdateResult>;
  updateTimesheetDecision(
    sessionId: string,
    staffId: string,
    eligible: boolean,
    actorUserId: string,
  ): Promise<TimesheetDecisionUpdateResult>;
}

export interface SessionTeachersDependencies {
  getCaller(req: Request): Promise<SessionTeachersCaller>;
  getStore(): SessionTeachersStore;
}

interface CodedError extends Error {
  code?: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function codedError(code: string): CodedError {
  const error = new Error(code) as CodedError;
  error.code = code;
  return error;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseUuidArray(value: unknown, min: number, max: number): string[] | null {
  if (!Array.isArray(value) || value.length < min || value.length > max) return null;
  if (value.some((item) => typeof item !== "string" || !UUID_PATTERN.test(item))) {
    return null;
  }
  const ids = value as string[];
  if (new Set(ids).size !== ids.length) return null;
  return ids;
}

function parseInput(value: unknown): SessionTeachersInput | null {
  if (!isObject(value) || typeof value.operation !== "string") return null;

  switch (value.operation) {
    case "read_eligibility": {
      const sessionIds = parseUuidArray(value.session_ids, 0, 1000);
      return sessionIds ? {
        operation: "read_eligibility",
        session_ids: sessionIds,
      } satisfies ReadEligibilityInput : null;
    }
    case "update_assignment": {
      const sessionId = value.session_id;
      const staffIds = parseUuidArray(value.staff_ids, 1, 5);
      return typeof sessionId === "string" && UUID_PATTERN.test(sessionId) && staffIds
        ? { operation: "update_assignment", session_id: sessionId, staff_ids: staffIds } satisfies UpdateAssignmentInput
        : null;
    }
    case "update_timesheets": {
      const sessionId = value.session_id;
      const decisions = value.teacher_decisions;
      if (typeof sessionId !== "string" || !UUID_PATTERN.test(sessionId)
        || !Array.isArray(decisions) || decisions.length < 1 || decisions.length > 5) return null;
      const parsed: UpdateTimesheetsInput["teacher_decisions"] = [];
      for (const decision of decisions) {
        if (!isObject(decision) || typeof decision.staff_id !== "string"
          || !UUID_PATTERN.test(decision.staff_id) || typeof decision.eligible !== "boolean") return null;
        parsed.push({ staff_id: decision.staff_id, eligible: decision.eligible });
      }
      if (new Set(parsed.map((decision) => decision.staff_id)).size !== parsed.length) return null;
      return { operation: "update_timesheets", session_id: sessionId, teacher_decisions: parsed } satisfies UpdateTimesheetsInput;
    }
    case "update_timesheet_decision": {
      const sessionId = value.session_id;
      const staffId = value.staff_id;
      return typeof sessionId === "string" && UUID_PATTERN.test(sessionId)
        && typeof staffId === "string" && UUID_PATTERN.test(staffId)
        && typeof value.eligible === "boolean"
        ? {
          operation: "update_timesheet_decision",
          session_id: sessionId,
          staff_id: staffId,
          eligible: value.eligible,
        } satisfies UpdateTimesheetDecisionInput
        : null;
    }
    default:
      return null;
  }
}

function isAdmin(caller: SessionTeachersCaller): boolean {
  return caller.profile.status === "ACTIVE" &&
    ["ADMIN", "ROOT_ADMIN"].includes(caller.profile.role);
}

function canReadEligibility(caller: SessionTeachersCaller): boolean {
  return caller.profile.status === "ACTIVE" &&
    ["ADMIN", "ROOT_ADMIN", "TEACHER", "STUDENT"].includes(caller.profile.role);
}

export function createSessionTeachersHandler(dependencies: SessionTeachersDependencies) {
  return async (req: Request): Promise<Response> => {
    const options = handleOptions(req);
    if (options) return options;
    if (req.method !== "POST") return fail("METHOD_NOT_ALLOWED", "Chỉ hỗ trợ POST.", 405);

    let caller: SessionTeachersCaller;
    try {
      caller = await dependencies.getCaller(req);
    } catch (error) {
      return fromError(error, undefined, { stage: "auth" });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return fail("INVALID_INPUT", "Dữ liệu yêu cầu không hợp lệ.", 400);
    }
    const input = parseInput(body);
    if (!input) return fail("INVALID_INPUT", "Dữ liệu yêu cầu không hợp lệ.", 400);

    if (input.operation === "read_eligibility") {
      if (!canReadEligibility(caller)) {
        return fail("FORBIDDEN", "Bạn không có quyền đọc quyết định chấm công.", 403);
      }
      if (!input.session_ids.length) return ok([]);
      try {
        return ok(await dependencies.getStore().readEligibility(input.session_ids, caller.user.id));
      } catch (error) {
        return fromError(error, undefined, { stage: "session_teacher_eligibility_read", role: caller.profile.role });
      }
    }

    if (!isAdmin(caller)) {
      return fail("FORBIDDEN", "Chỉ Admin mới được thay đổi phân công và chấm công.", 403);
    }

    try {
      const store = dependencies.getStore();
      if (input.operation === "update_assignment") {
        return ok(await store.updateAssignment(input.session_id, input.staff_ids, caller.user.id));
      }
      if (input.operation === "update_timesheet_decision") {
        return ok(await store.updateTimesheetDecision(
          input.session_id,
          input.staff_id,
          input.eligible,
          caller.user.id,
        ));
      }
      return ok(await store.updateTimesheets(input.session_id, input.teacher_decisions, caller.user.id));
    } catch (error) {
      return fromError(error, undefined, { stage: "session_teachers_write", role: caller.profile.role });
    }
  };
}
