import { handleOptions } from "../_shared/cors.ts";
import { fail, fromError, ok } from "../_shared/response.ts";
import type {
  SessionRosterCaller,
  SessionRosterInput,
  SessionRosterMutationResult,
  SessionRosterProtectionResult,
} from "./types.ts";

export interface SessionRosterStore {
  updateSessionRoster(
    sessionId: string,
    studentIds: string[],
    actorUserId: string,
  ): Promise<SessionRosterMutationResult>;
  syncSessionRoster(
    sessionId: string,
    actorUserId: string,
  ): Promise<SessionRosterMutationResult>;
  readSessionRosterProtection(
    sessionId: string,
    studentIds: string[],
    actorUserId: string,
  ): Promise<SessionRosterProtectionResult>;
}

export interface SessionRosterDependencies {
  getCaller(req: Request): Promise<SessionRosterCaller>;
  getStore(): SessionRosterStore;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseStudentIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 1000) return null;
  if (
    value.some((item) => typeof item !== "string" || !UUID_PATTERN.test(item))
  ) {
    return null;
  }
  const ids = value as string[];
  return new Set(ids).size === ids.length ? ids : null;
}

function parseInput(value: unknown): SessionRosterInput | null {
  if (
    !isObject(value) || typeof value.session_id !== "string" ||
    !UUID_PATTERN.test(value.session_id)
  ) return null;

  if (value.operation === "sync") {
    return { operation: "sync", session_id: value.session_id };
  }
  if (value.operation === "read_protection") {
    const studentIds = parseStudentIds(value.student_ids);
    return studentIds
      ? {
        operation: "read_protection",
        session_id: value.session_id,
        student_ids: studentIds,
      }
      : null;
  }
  if (value.operation === "update") {
    const studentIds = parseStudentIds(value.student_ids);
    return studentIds
      ? {
        operation: "update",
        session_id: value.session_id,
        student_ids: studentIds,
      }
      : null;
  }
  return null;
}

function isAdmin(caller: SessionRosterCaller): boolean {
  return caller.profile.status === "ACTIVE" &&
    ["ADMIN", "ROOT_ADMIN"].includes(caller.profile.role);
}

export function createSessionRosterHandler(
  dependencies: SessionRosterDependencies,
) {
  return async (req: Request): Promise<Response> => {
    const options = handleOptions(req);
    if (options) return options;
    if (req.method !== "POST") {
      return fail("METHOD_NOT_ALLOWED", "Chỉ hỗ trợ POST.", 405);
    }

    let caller: SessionRosterCaller;
    try {
      caller = await dependencies.getCaller(req);
    } catch (error) {
      return fromError(error, undefined, { stage: "auth" });
    }
    if (!isAdmin(caller)) {
      return fail(
        "FORBIDDEN",
        "Chỉ Admin mới được thay đổi danh sách học sinh.",
        403,
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return fail("INVALID_INPUT", "Dữ liệu yêu cầu không hợp lệ.", 400);
    }
    const input = parseInput(body);
    if (!input) {
      return fail("INVALID_INPUT", "Dữ liệu yêu cầu không hợp lệ.", 400);
    }

    try {
      const store = dependencies.getStore();
      const result = input.operation === "read_protection"
        ? await store.readSessionRosterProtection(
          input.session_id,
          input.student_ids,
          caller.user.id,
        )
        : input.operation === "sync"
        ? await store.syncSessionRoster(input.session_id, caller.user.id)
        : await store.updateSessionRoster(
          input.session_id,
          input.student_ids,
          caller.user.id,
        );
      return ok(result);
    } catch (error) {
      return fromError(error, undefined, {
        stage: input.operation === "read_protection"
          ? "session_roster_protection_read"
          : input.operation === "sync"
          ? "session_roster_sync"
          : "session_roster_update",
        role: caller.profile.role,
      });
    }
  };
}
