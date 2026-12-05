import type { Sql, TransactionSql } from "npm:postgres@3.4.7";
import { createSessionTeachersStore } from "./store.ts";

const QA_ADMIN = "f0640000-0000-0000-0000-000000000001";
const QA_SESSION = "f0640000-0000-0000-0000-000000000201";
const QA_REMOVED = "f0640000-0000-0000-0000-000000000301";
const QA_RETAINED = "f0640000-0000-0000-0000-000000000302";
const QA_ADDED = "f0640000-0000-0000-0000-000000000303";

interface FakeTimesheet {
  id: string;
  staff_id: string;
  status: string;
  revoked_reason: string | null;
  rejection_reason: string | null;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function fakeDatabase(options: {
  classManage?: boolean;
  timesheetApprove?: boolean;
  legacyCompletedWithoutDecisions?: boolean;
  failAudit?: boolean;
  addedTimesheetStatus?: string;
} = {}) {
  const initial: {
    sessionStaff: Array<{ staff_id: string; timesheet_eligible: boolean | null }>;
    timesheets: FakeTimesheet[];
    audits: Array<{ action: string; oldData: unknown; newData: unknown }>;
    settings: Array<{ key: unknown; value: unknown }>;
    rosterCount: number;
    committed: number;
    rolledBack: number;
  } = {
    sessionStaff: [
      { staff_id: QA_REMOVED, timesheet_eligible: options.legacyCompletedWithoutDecisions ? null : true },
      { staff_id: QA_RETAINED, timesheet_eligible: options.legacyCompletedWithoutDecisions ? null : false },
    ],
    timesheets: [
      { id: "f0640000-0000-0000-0000-000000000401", staff_id: QA_REMOVED, status: "APPROVED", revoked_reason: null, rejection_reason: null },
      { id: "f0640000-0000-0000-0000-000000000402", staff_id: QA_ADDED, status: options.addedTimesheetStatus ?? "PENDING", revoked_reason: null, rejection_reason: null },
    ],
    audits: [] as Array<{ action: string; oldData: unknown; newData: unknown }>,
    settings: [] as Array<{ key: unknown; value: unknown }>,
    rosterCount: 2,
    committed: 0,
    rolledBack: 0,
  };
  const state = structuredClone(initial);

  const database = {
    begin: async <T>(callback: (tx: TransactionSql) => Promise<T>): Promise<T> => {
      const working = structuredClone(state);
      const tx = Object.assign(
        async (parts: TemplateStringsArray, ...values: unknown[]) => {
          const query = parts.join(" ").replace(/\s+/g, " ").trim().toLowerCase();
          if (query.includes("set_config('request.jwt.claim.sub'")) return [];
          if (query.startsWith("select set_config(") && String(values[0]).startsWith("hvc.")) {
            working.settings.push({ key: values[0], value: values[1] });
            return [];
          }
          if (query.includes("as is_admin")) {
            return [{
              is_admin: true,
              class_manage: options.classManage !== false,
              academic_manage: true,
              timesheet_approve: options.timesheetApprove !== false,
            }];
          }
          if (query.startsWith("select pg_advisory_xact_lock") || query.startsWith("lock table public.class_schedule_staff")) return [];
          if (query.startsWith("select id, class_id, status, scheduled_start_at")) {
            return [{
              id: QA_SESSION,
              class_id: "f0640000-0000-0000-0000-000000000101",
              status: "COMPLETED",
              scheduled_start_at: "2026-11-08T10:00:00+07:00",
              scheduled_end_at: "2026-11-08T12:00:00+07:00",
            }];
          }
          if (query.startsWith("select id from public.staff")) {
            const ids = values[0] as string[];
            return ids.map((id) => ({ id }));
          }
          if (query.includes("select exists (") && query.includes("from public.sessions other")) {
            return [{ found: false }];
          }
          if (query.includes("count(distinct assignments.staff_id)")) return [{ count: 3 }];
          if (query.startsWith("select staff_id, timesheet_eligible from public.session_staff")) {
            return structuredClone(working.sessionStaff);
          }
          if (query.startsWith("update public.session_staff") && query.includes("set timesheet_eligible")) {
            const staffId = String(values[2]);
            const assignment = working.sessionStaff.find((row) => row.staff_id === staffId);
            if (assignment) assignment.timesheet_eligible = Boolean(values[0]);
            return [];
          }
          if (query.startsWith("select id, status from public.timesheets")) {
            const sessionId = String(values[0]);
            const staffId = String(values[1]);
            return sessionId === QA_SESSION
              ? working.timesheets.filter((row) => row.staff_id === staffId).map((row) => ({ id: row.id, status: row.status }))
              : [];
          }
          if (query.startsWith("select id from public.timesheets")) {
            const sessionId = String(values[0]);
            const staffId = String(values[1]);
            return sessionId === QA_SESSION
              ? working.timesheets.filter((row) => row.staff_id === staffId).map((row) => ({ id: row.id }))
              : [];
          }
          if (query.startsWith("insert into public.timesheets(session_id, staff_id, status)")) {
            const sessionId = String(values[0]);
            const staffId = String(values[1]);
            if (working.timesheets.some((row) => row.staff_id === staffId)) return [];
            const id = `f0640000-0000-0000-0000-${String(499 + working.timesheets.length).padStart(12, "0")}`;
            working.timesheets.push({ id, staff_id: staffId, status: "PENDING", revoked_reason: null, rejection_reason: null });
            return [{ id }];
          }
          if (query.startsWith("insert into public.timesheets(session_id, staff_id, status, approved_at, approved_by)")) {
            const staffId = String(values[1]);
            if (working.timesheets.some((row) => row.staff_id === staffId)) return [];
            const id = `f0640000-0000-0000-0000-${String(599 + working.timesheets.length).padStart(12, "0")}`;
            working.timesheets.push({ id, staff_id: staffId, status: "APPROVED", revoked_reason: null, rejection_reason: null });
            return [{ id }];
          }
          if (query.startsWith("update public.timesheets") && query.includes("set status = 'revoked'")) {
            const id = String(values.at(-1));
            const row = working.timesheets.find((item) => item.id === id);
            if (row) {
              row.status = "REVOKED";
              row.revoked_reason = String(values[0]);
              row.rejection_reason = null;
            }
            return [];
          }
          if (query.startsWith("update public.timesheets") && query.includes("set status = 'rejected'")) {
            const id = String(values.at(-1));
            const row = working.timesheets.find((item) => item.id === id);
            if (row) {
              row.status = "REJECTED";
              row.rejection_reason = String(values[0]);
              row.revoked_reason = null;
            }
            return [];
          }
          if (query.startsWith("delete from public.session_staff")) {
            const removed = values.at(-1) as string[];
            working.sessionStaff = working.sessionStaff.filter((row) => !removed.includes(row.staff_id));
            return [];
          }
          if (query.startsWith("insert into public.session_staff")) {
            const added = values.at(-1) as string[];
            const eligible = values[1] as boolean | null;
            working.sessionStaff.push(...added.map((staff_id) => ({ staff_id, timesheet_eligible: eligible })));
            return [];
          }
          if (query.startsWith("update public.sessions")) return [];
          if (query.startsWith("select count(*)::integer as count from public.session_students")) {
            return [{ count: working.rosterCount }];
          }
          if (query.startsWith("select public.write_audit(")) {
            if (options.failAudit) throw new Error("QA audit write failure");
            working.audits.push({
              action: String(values[1]),
              oldData: values[4],
              newData: values[5],
            });
            return [];
          }
          return [];
        },
        { json: (value: unknown) => value },
      );

      try {
        const result = await callback(tx as unknown as TransactionSql);
        Object.assign(state, working);
        state.committed += 1;
        return result;
      } catch (error) {
        state.rolledBack += 1;
        throw error;
      }
    },
    end: async () => undefined,
  };

  return { state, database: database as unknown as Sql };
}

Deno.test("reassigns a finalized session, preserves retained decisions, and reconciles removed/new timesheets atomically", async () => {
  const fake = fakeDatabase();
  const store = createSessionTeachersStore(fake.database);
  const result = await store.updateAssignment(QA_SESSION, [QA_RETAINED, QA_ADDED], QA_ADMIN);

  assert(result.attendance_finalized, "the finalized session state should be reported");
  assert(result.timesheets_revoked === 1 && result.timesheets_rejected === 0, "removed approved work should be reconciled while existing requests are preserved");
  assert(result.timesheets_pending_created === 1, "a currently assigned teacher without a timesheet should receive one pending request");
  assert(fake.state.sessionStaff.length === 2, "only the requested teachers should remain assigned");
  assert(!fake.state.sessionStaff.some((row) => row.staff_id === QA_REMOVED), "the removed teacher should be unassigned");
  assert(fake.state.sessionStaff.find((row) => row.staff_id === QA_RETAINED)?.timesheet_eligible === false, "the retained decision should remain unchanged");
  assert(fake.state.sessionStaff.find((row) => row.staff_id === QA_ADDED)?.timesheet_eligible === false, "the added teacher should default to ineligible");
  assert(fake.state.timesheets.find((row) => row.staff_id === QA_REMOVED)?.status === "REVOKED", "approved work should be revoked");
  assert(fake.state.timesheets.find((row) => row.staff_id === QA_ADDED)?.status === "PENDING", "an existing request for a newly assigned teacher should keep its state");
  assert(fake.state.timesheets.some((row) => row.staff_id === QA_RETAINED && row.status === "PENDING"), "a retained assigned teacher without a timesheet should receive a pending request");
  assert(fake.state.audits.some((audit) => audit.action === "SESSION_TEACHERS_UPDATE"), "assignment changes should be audited");
  assert(fake.state.settings.some((setting) => setting.value === QA_SESSION), "trigger bypass should be scoped to the transaction session");
  assert(fake.state.rosterCount === 2, "the student roster should remain untouched");
  assert(fake.state.committed === 1 && fake.state.rolledBack === 0, "the changes should commit as one transaction");
});

Deno.test("preserves an existing revoked request when its teacher is assigned again", async () => {
  const fake = fakeDatabase({ addedTimesheetStatus: "REVOKED" });
  const store = createSessionTeachersStore(fake.database);
  const result = await store.updateAssignment(QA_SESSION, [QA_RETAINED, QA_ADDED], QA_ADMIN);

  assert(result.timesheets_pending_created === 1, "only the retained teacher without an existing row should receive a new request");
  assert(fake.state.timesheets.find((row) => row.staff_id === QA_ADDED)?.status === "REVOKED", "a previous revoked status should remain unchanged");
});

Deno.test("rolls back assignment and timesheet changes when audit writing fails", async () => {
  const fake = fakeDatabase({ failAudit: true });
  const store = createSessionTeachersStore(fake.database);
  let failed = false;

  try {
    await store.updateAssignment(QA_SESSION, [QA_RETAINED, QA_ADDED], QA_ADMIN);
  } catch {
    failed = true;
  }

  assert(failed, "audit failure should reject the transaction");
  assert(fake.state.sessionStaff.some((row) => row.staff_id === QA_REMOVED), "the removed assignment should roll back");
  assert(fake.state.timesheets.find((row) => row.staff_id === QA_REMOVED)?.status === "APPROVED", "the approved timesheet should roll back");
  assert(fake.state.committed === 0 && fake.state.rolledBack === 1, "no partial change should commit");
});

Deno.test("requires timesheet permission before correcting a finalized assignment", async () => {
  const fake = fakeDatabase({ timesheetApprove: false });
  const store = createSessionTeachersStore(fake.database);
  let errorCode = "";

  try {
    await store.updateAssignment(QA_SESSION, [QA_RETAINED, QA_ADDED], QA_ADMIN);
  } catch (error) {
    errorCode = (error as { code?: string }).code ?? "";
  }

  assert(errorCode === "FORBIDDEN", "missing timesheet approval permission should be denied");
  assert(fake.state.sessionStaff.some((row) => row.staff_id === QA_REMOVED), "denied correction should not write assignments");
  assert(fake.state.rolledBack === 1, "denied correction should roll back");
});

Deno.test("requires timesheet permission for legacy COMPLETED sessions without saved decisions", async () => {
  const fake = fakeDatabase({
    timesheetApprove: false,
    legacyCompletedWithoutDecisions: true,
  });
  const store = createSessionTeachersStore(fake.database);
  let errorCode = "";

  try {
    await store.updateAssignment(QA_SESSION, [QA_RETAINED, QA_ADDED], QA_ADMIN);
  } catch (error) {
    errorCode = (error as { code?: string }).code ?? "";
  }

  assert(errorCode === "FORBIDDEN", "legacy completed sessions should still require timesheet approval permission");
  assert(fake.state.sessionStaff.some((row) => row.staff_id === QA_REMOVED), "denied correction should not write assignments");
  assert(fake.state.rolledBack === 1, "denied legacy correction should roll back");
});

Deno.test("changes only the selected assigned teacher and revokes approved pay with audit", async () => {
  const fake = fakeDatabase();
  const store = createSessionTeachersStore(fake.database);
  const result = await store.updateTimesheetDecision(QA_SESSION, QA_REMOVED, false, QA_ADMIN);

  assert(result.timesheet_status === "REVOKED" && result.eligible === false, "approved work should be revoked");
  assert(fake.state.timesheets.find((row) => row.staff_id === QA_REMOVED)?.status === "REVOKED", "target timesheet should become revoked");
  assert(fake.state.sessionStaff.find((row) => row.staff_id === QA_REMOVED)?.timesheet_eligible === false, "target assignment should become ineligible");
  assert(fake.state.sessionStaff.find((row) => row.staff_id === QA_RETAINED)?.timesheet_eligible === false, "other teacher decision should remain unchanged");
  assert(fake.state.timesheets.find((row) => row.staff_id === QA_ADDED)?.status === "PENDING", "other timesheet should remain unchanged");
  assert(fake.state.audits.some((audit) => audit.action === "TIMESHEET_ADMIN_REVOKE"), "timesheet transition should be audited");
  assert(fake.state.audits.some((audit) => audit.action === "SESSION_ADMIN_TIMESHEET_DECISION_UPDATE"), "assignment decision should be audited");
  assert(fake.state.committed === 1 && fake.state.rolledBack === 0, "the decision should commit atomically");
});

Deno.test("creates an approved timesheet when adding a decision for a completed assigned teacher", async () => {
  const fake = fakeDatabase();
  const store = createSessionTeachersStore(fake.database);
  const result = await store.updateTimesheetDecision(QA_SESSION, QA_RETAINED, true, QA_ADMIN);

  assert(result.timesheet_status === "APPROVED", "eligible work without a timesheet should become approved");
  assert(fake.state.sessionStaff.find((row) => row.staff_id === QA_RETAINED)?.timesheet_eligible === true, "target assignment should be marked eligible");
  assert(fake.state.timesheets.some((row) => row.staff_id === QA_RETAINED && row.status === "APPROVED"), "approved timesheet should be created");
  assert(fake.state.timesheets.find((row) => row.staff_id === QA_REMOVED)?.status === "APPROVED", "other teacher timesheet should remain unchanged");
});

Deno.test("rejects a single-decision update for a teacher no longer assigned to the session", async () => {
  const fake = fakeDatabase();
  const store = createSessionTeachersStore(fake.database);
  let errorCode = "";

  try {
    await store.updateTimesheetDecision(QA_SESSION, QA_ADDED, true, QA_ADMIN);
  } catch (error) {
    errorCode = (error as { code?: string }).code ?? "";
  }

  assert(errorCode === "SESSION_TEACHER_NOT_ASSIGNED", "unassigned teacher should not receive timesheet edits");
  assert(fake.state.timesheets.find((row) => row.staff_id === QA_ADDED)?.status === "PENDING", "unassigned timesheet should remain unchanged");
  assert(fake.state.rolledBack === 1, "rejected changes should roll back");
});
