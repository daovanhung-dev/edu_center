import type { Sql, TransactionSql } from "npm:postgres@3.4.7";
import { createTimesheetReviewStore } from "./store.ts";

const QA_ADMIN = "f0750000-0000-0000-0000-000000000001";
const QA_TIMESHEET = "f0750000-0000-0000-0000-000000000101";
const QA_SESSION_SYNC = "f0750000-0000-0000-0000-000000000201";
const QA_SESSION_INCOMPLETE = "f0750000-0000-0000-0000-000000000202";
const QA_SESSION_NO_TEACHER = "f0750000-0000-0000-0000-000000000203";
const QA_TEACHER_PENDING = "f0750000-0000-0000-0000-000000000301";
const QA_TEACHER_NEW = "f0750000-0000-0000-0000-000000000302";
const QA_TEACHER_REJECTED = "f0750000-0000-0000-0000-000000000303";
const QA_TEACHER_REMOVED = "f0750000-0000-0000-0000-000000000304";

interface FakeTimesheet {
  id: string;
  session_id: string;
  staff_id: string;
  status: string;
  submitted_at?: string | null;
  approved_at: string | null;
  approved_by: string | null;
  rejection_reason: string | null;
  revoked_at: string | null;
  revoked_by: string | null;
  revoked_reason: string | null;
}

interface FakeAssignment {
  staff_id: string;
  timesheet_eligible: boolean | null;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function fakeDatabase(options: { canApprove?: boolean } = {}) {
  const initial = {
    timesheets: [{
      id: QA_TIMESHEET, session_id: QA_SESSION_SYNC, staff_id: QA_TEACHER_PENDING,
      status: "PENDING", approved_at: null, approved_by: null,
      rejection_reason: null, revoked_at: null, revoked_by: null, revoked_reason: null,
    }] as FakeTimesheet[],
    sessions: [] as Array<{ id: string; status: string; scheduled_start_at: string; roster_count: number; attendance_count: number }>,
    assignments: {} as Record<string, FakeAssignment[]>,
    audits: [] as Array<{ action: string; entity_type: string; entity_id: string; oldData: unknown; newData: unknown; reason: unknown }>,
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
          if (query.startsWith("select set_config(")) return [];
          if (query.includes("as is_admin") && query.includes("as can_approve")) {
            const canApprove = options.canApprove !== false;
            return [{ is_admin: canApprove, can_approve: canApprove }];
          }
          if (query.startsWith("select pg_advisory_xact_lock")) return [];
          if (query.startsWith("select t.id, t.session_id, t.staff_id, t.status")) {
            return structuredClone(working.timesheets.filter((row) => row.status === "PENDING"));
          }
          if (query.startsWith("select id, session_id, staff_id, status, submitted_at, approved_at")) {
            if (query.includes("where id =")) {
              const row = working.timesheets.find((item) => item.id === String(values[0]));
              return row ? [structuredClone(row)] : [];
            }
            if (query.includes("where session_id =")) {
              return structuredClone(working.timesheets.filter((row) => row.session_id === String(values[0])));
            }
          }
          if (query.startsWith("select s.id, count(distinct ss.student_id)")) {
            return working.sessions.map((session) => ({
              id: session.id,
              roster_count: session.roster_count,
              attendance_count: session.attendance_count,
            }));
          }
          if (query.startsWith("select id, status, scheduled_start_at from public.sessions")) {
            const session = working.sessions.find((item) => item.id === String(values[0]));
            return session ? [{ id: session.id, status: session.status, scheduled_start_at: session.scheduled_start_at }] : [];
          }
          if (query.startsWith("select staff_id, timesheet_eligible from public.session_staff")) {
            return structuredClone(working.assignments[String(values[0])] || []);
          }
          if (query.startsWith("update public.timesheets") && query.includes("set status = 'revoked'")) {
            const row = working.timesheets.find((item) => item.id === String(values.at(-1)));
            if (row) {
              row.status = "REVOKED";
              row.revoked_at = "QA revoked";
              row.revoked_by = String(values[0]);
              row.revoked_reason = String(values[1]);
              row.rejection_reason = null;
              return [structuredClone(row)];
            }
            return [];
          }
          if (query.startsWith("update public.timesheets") && query.includes("set status = 'rejected'")) {
            const row = working.timesheets.find((item) => item.id === String(values.at(-1)));
            if (row) {
              row.status = "REJECTED";
              row.approved_at = null;
              row.approved_by = null;
              row.rejection_reason = String(values[0]);
              row.revoked_at = null;
              row.revoked_by = null;
              row.revoked_reason = null;
              return [structuredClone(row)];
            }
            return [];
          }
          if (query.startsWith("update public.timesheets")) {
            const row = working.timesheets.find((item) => item.id === String(values.at(-1)));
            if (row) {
              const status = String(values[0]);
              row.status = status;
              if (query.includes("submitted_at = case")) row.submitted_at = status === "PENDING" ? "QA submitted" : row.submitted_at;
              row.approved_at = status === "APPROVED" ? "QA approved" : null;
              row.approved_by = status === "APPROVED" ? String(values[3] ?? QA_ADMIN) : null;
              row.rejection_reason = status === "REJECTED" ? String(values[5] ?? values[1] ?? "QA reason") : null;
              row.revoked_at = null;
              row.revoked_by = null;
              row.revoked_reason = null;
              return [structuredClone(row)];
            }
            return [];
          }
          if (query.startsWith("insert into public.timesheets(session_id, staff_id, status, approved_at, approved_by)")) {
            const row = {
              id: `f0750000-0000-0000-0000-${String(900 + working.timesheets.length).padStart(12, "0")}`,
              session_id: String(values[0]),
              staff_id: String(values[1]),
              status: "APPROVED",
              approved_at: "QA approved",
              approved_by: String(values[2]),
              rejection_reason: null,
              revoked_at: null,
              revoked_by: null,
              revoked_reason: null,
            };
            working.timesheets.push(row);
            return [structuredClone(row)];
          }
          if (query.startsWith("update public.session_staff")) {
            const assignments = working.assignments[String(values[0])] || [];
            const assignment = assignments.find((row) => row.staff_id === String(values[1]));
            if (!assignment || assignment.timesheet_eligible === true) return [];
            assignment.timesheet_eligible = true;
            return [{ id: assignment.staff_id }];
          }
          if (query.startsWith("select public.write_audit(")) {
            working.audits.push({
              action: String(values[1]),
              entity_type: String(values[2]),
              entity_id: String(values[3]),
              oldData: values[4],
              newData: values[5],
              reason: values[6],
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
  };
  return { state, database: database as unknown as Sql };
}

Deno.test("corrects a reviewed status and preserves the reason in the audit", async () => {
  const fake = fakeDatabase();
  const row = fake.state.timesheets[0];
  row.status = "APPROVED";
  row.approved_at = "QA approved";
  row.approved_by = QA_ADMIN;
  const store = createTimesheetReviewStore(fake.database);
  const result = await store.setStatus(QA_TIMESHEET, "PENDING", "QA sửa nhầm", QA_ADMIN);

  assert(result.changed && result.status === "PENDING", "status correction should reopen the request");
  assert(fake.state.timesheets[0].approved_at === null && fake.state.timesheets[0].approved_by === null, "approval metadata should be cleared");
  assert(fake.state.audits.some((audit) => audit.action === "TIMESHEET_STATUS_CORRECTION" && audit.reason === "QA sửa nhầm"), "correction reason should be audited");
  assert(fake.state.committed === 1 && fake.state.rolledBack === 0, "correction should commit atomically");
});

Deno.test("bulk approval updates pending rows in its transaction", async () => {
  const fake = fakeDatabase();
  const store = createTimesheetReviewStore(fake.database);
  const result = await store.bulkApproveMonth("2026-11", QA_ADMIN);

  assert(result.timesheets_approved === 1, "only pending rows returned for the selected month should be approved");
  assert(fake.state.timesheets[0].status === "APPROVED", "pending status should be approved");
  assert(fake.state.audits.some((audit) => audit.action === "TIMESHEET_BULK_APPROVE"), "bulk change should be audited per row");
});

Deno.test("monthly sync approves only assigned eligible rows, preserves negative decisions, and reconciles removed staff", async () => {
  const fake = fakeDatabase();
  fake.state.timesheets = [
    {
      id: QA_TIMESHEET, session_id: QA_SESSION_SYNC, staff_id: QA_TEACHER_PENDING,
      status: "PENDING", approved_at: null, approved_by: null,
      rejection_reason: null, revoked_at: null, revoked_by: null, revoked_reason: null,
    },
    {
      id: "f0750000-0000-0000-0000-000000000102", session_id: QA_SESSION_SYNC, staff_id: QA_TEACHER_REMOVED,
      status: "APPROVED", approved_at: "QA approved", approved_by: QA_ADMIN,
      rejection_reason: null, revoked_at: null, revoked_by: null, revoked_reason: null,
    },
    {
      id: "f0750000-0000-0000-0000-000000000103", session_id: QA_SESSION_SYNC, staff_id: QA_TEACHER_REJECTED,
      status: "REJECTED", approved_at: null, approved_by: null,
      rejection_reason: "QA declined", revoked_at: null, revoked_by: null, revoked_reason: null,
    },
  ];
  fake.state.sessions = [
    { id: QA_SESSION_SYNC, status: "COMPLETED", scheduled_start_at: "2026-11-08T10:00:00+07:00", roster_count: 2, attendance_count: 2 },
    { id: QA_SESSION_INCOMPLETE, status: "COMPLETED", scheduled_start_at: "2026-11-09T10:00:00+07:00", roster_count: 2, attendance_count: 1 },
    { id: QA_SESSION_NO_TEACHER, status: "COMPLETED", scheduled_start_at: "2026-11-10T10:00:00+07:00", roster_count: 1, attendance_count: 1 },
  ];
  fake.state.assignments = {
    [QA_SESSION_SYNC]: [
      { staff_id: QA_TEACHER_PENDING, timesheet_eligible: false },
      { staff_id: QA_TEACHER_NEW, timesheet_eligible: null },
      { staff_id: QA_TEACHER_REJECTED, timesheet_eligible: false },
    ],
    [QA_SESSION_NO_TEACHER]: [],
  };
  const store = createTimesheetReviewStore(fake.database);
  const result = await store.syncMonth("2026-11", QA_ADMIN);

  assert(result.sessions_completed === 3 && result.sessions_synced === 1, "only the complete assigned session should be synchronized");
  assert(result.sessions_skipped_incomplete === 1 && result.sessions_skipped_without_teacher === 1, "incomplete and unassigned sessions should be skipped");
  assert(result.timesheets_created_approved === 1 && result.timesheets_approved === 1, "missing and pending assigned timesheets should be approved");
  assert(result.timesheets_revoked === 1 && result.timesheets_preserved === 1, "removed approved staff should be revoked and rejected history preserved");
  assert(fake.state.timesheets.find((row) => row.staff_id === QA_TEACHER_PENDING)?.status === "APPROVED", "pending assigned timesheet should be approved");
  assert(fake.state.timesheets.find((row) => row.staff_id === QA_TEACHER_NEW)?.status === "APPROVED", "missing assigned timesheet should be created approved");
  assert(fake.state.timesheets.find((row) => row.staff_id === QA_TEACHER_REMOVED)?.status === "REVOKED", "removed approved timesheet should be revoked");
  assert(fake.state.timesheets.find((row) => row.staff_id === QA_TEACHER_REJECTED)?.status === "REJECTED", "rejected assignment should remain rejected");
  assert(fake.state.assignments[QA_SESSION_SYNC][0].timesheet_eligible === true, "approved teacher eligibility should be synchronized");
  assert(fake.state.assignments[QA_SESSION_SYNC][2].timesheet_eligible === false, "negative decision should remain unchanged");
  assert(fake.state.committed === 1 && fake.state.rolledBack === 0, "month synchronization should commit as one transaction");
});

Deno.test("denies approval when the caller lacks TIMESHEET_APPROVE", async () => {
  const fake = fakeDatabase({ canApprove: false });
  const store = createTimesheetReviewStore(fake.database);
  let code = "";
  try {
    await store.bulkApproveMonth("2026-11", QA_ADMIN);
  } catch (error) {
    code = (error as { code?: string }).code ?? "";
  }

  assert(code === "FORBIDDEN", "permission must be checked inside the transaction");
  assert(fake.state.committed === 0 && fake.state.rolledBack === 1, "denied writes should roll back");
});

