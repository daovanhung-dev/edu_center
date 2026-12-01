import type { Sql, TransactionSql } from "npm:postgres@3.4.7";
import {
  assertTimesheetApprovalPermission,
  createTimesheetDatabase,
  monthRange,
  timesheetError,
  writeAudit,
  writeTimesheetAudit,
} from "../_shared/timesheet-database.ts";

export type EditableTimesheetStatus = "PENDING" | "APPROVED" | "REJECTED";

interface TimesheetRow {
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

interface IdRow {
  id: string;
}

interface SyncSessionRow {
  id: string;
  roster_count: number;
  attendance_count: number;
}

interface AssignmentRow {
  staff_id: string;
  timesheet_eligible: boolean | null;
}

interface SessionDecisionRow extends AssignmentRow {}

export interface TimesheetReviewResult {
  timesheet_id: string;
  status: "APPROVED" | "REJECTED";
}

export interface TimesheetStatusUpdateResult {
  timesheet_id: string;
  status: EditableTimesheetStatus;
  changed: boolean;
}

export interface TimesheetBulkApproveResult {
  month_key: string;
  timesheets_approved: number;
}

export interface TimesheetSyncMonthResult {
  month_key: string;
  sessions_completed: number;
  sessions_synced: number;
  sessions_skipped_incomplete: number;
  sessions_skipped_without_teacher: number;
  timesheets_created_approved: number;
  timesheets_approved: number;
  timesheets_revoked: number;
  timesheets_rejected: number;
  timesheets_preserved: number;
  teacher_eligibility_updated: number;
}

export interface TimesheetReviewStore {
  review(timesheetId: string, approve: boolean, reason: string | null, actorUserId: string): Promise<TimesheetReviewResult>;
  setStatus(timesheetId: string, status: EditableTimesheetStatus, reason: string, actorUserId: string): Promise<TimesheetStatusUpdateResult>;
  bulkApproveMonth(monthKey: string, actorUserId: string): Promise<TimesheetBulkApproveResult>;
  syncMonth(monthKey: string, actorUserId: string): Promise<TimesheetSyncMonthResult>;
}

const ASSIGNMENT_REMOVED_REASON = "Admin đồng bộ theo phân công; giáo viên không còn được phân công cho buổi học này.";
const BULK_APPROVE_REASON = "Admin duyệt hàng loạt yêu cầu chấm công trong tháng.";

function timesheetSnapshot(row: TimesheetRow) {
  return {
    status: row.status,
    submitted_at: row.submitted_at ?? null,
    approved_at: row.approved_at,
    approved_by: row.approved_by,
    rejection_reason: row.rejection_reason,
    revoked_at: row.revoked_at,
    revoked_by: row.revoked_by,
    revoked_reason: row.revoked_reason,
    session_id: row.session_id,
    staff_id: row.staff_id,
  };
}

async function readTimesheetForUpdate(tx: TransactionSql, timesheetId: string): Promise<TimesheetRow> {
  const rows = await tx<TimesheetRow[]>`
    select id, session_id, staff_id, status, submitted_at, approved_at, approved_by,
      rejection_reason, revoked_at, revoked_by, revoked_reason
    from public.timesheets
    where id = ${timesheetId}::uuid
    for update
  `;
  const row = rows[0];
  if (!row) throw timesheetError("TIMESHEET_NOT_FOUND");
  return row;
}

async function updateTimesheetStatus(
  tx: TransactionSql,
  row: TimesheetRow,
  status: "APPROVED" | "REJECTED",
  actorUserId: string,
  reason: string | null,
  action: string,
) {
  const updatedRows = await tx<TimesheetRow[]>`
    update public.timesheets
    set status = ${status}::public.timesheet_status,
      approved_at = case when ${status} = 'APPROVED' then now() else null end,
      approved_by = case when ${status} = 'APPROVED' then ${actorUserId}::uuid else null end,
      rejection_reason = case when ${status} = 'REJECTED' then ${reason} else null end,
      revoked_at = null,
      revoked_by = null,
      revoked_reason = null
    where id = ${row.id}::uuid
    returning id, session_id, staff_id, status, submitted_at, approved_at, approved_by,
      rejection_reason, revoked_at, revoked_by, revoked_reason
  `;
  const updated = updatedRows[0];
  if (!updated) throw timesheetError("TIMESHEET_WRITE_FAILED");
  await writeTimesheetAudit(
    tx,
    actorUserId,
    action,
    row.id,
    timesheetSnapshot(row),
    timesheetSnapshot(updated),
    reason,
  );
}

async function readAssignments(tx: TransactionSql, sessionId: string): Promise<AssignmentRow[]> {
  return await tx<AssignmentRow[]>`
    select staff_id, timesheet_eligible
    from public.session_staff
    where session_id = ${sessionId}::uuid and assignment_role = 'TEACHER'
    order by staff_id
    for update
  `;
}

async function writeSessionDecisionAudit(
  tx: TransactionSql,
  actorUserId: string,
  sessionId: string,
  before: SessionDecisionRow[],
  after: SessionDecisionRow[],
  counts: Record<string, number>,
) {
  if (JSON.stringify(before) === JSON.stringify(after)) return;
  await writeAudit(
    tx,
    actorUserId,
    "SESSION_TIMESHEETS_MONTH_SYNC",
    "sessions",
    sessionId,
    { teacher_decisions: before },
    { teacher_decisions: after, ...counts },
  );
}

export function createTimesheetReviewStore(database: Sql = createTimesheetDatabase()): TimesheetReviewStore {
  return {
    async review(timesheetId, approve, reason, actorUserId) {
      if (!timesheetId || !actorUserId || typeof approve !== "boolean" || (reason != null && reason.length > 500)) {
        throw timesheetError("INVALID_INPUT");
      }
      if (!approve && !reason?.trim()) throw timesheetError("REJECTION_REASON_REQUIRED");

      return await database.begin(async (tx: TransactionSql) => {
        await assertTimesheetApprovalPermission(tx, actorUserId);
        const row = await readTimesheetForUpdate(tx, timesheetId);
        if (row.status !== "PENDING") throw timesheetError("TIMESHEET_NOT_PENDING");
        const status = approve ? "APPROVED" : "REJECTED";
        const normalizedReason = approve ? null : reason?.trim() || null;
        await updateTimesheetStatus(
          tx,
          row,
          status,
          actorUserId,
          normalizedReason,
          approve ? "TIMESHEET_APPROVE" : "TIMESHEET_REJECT",
        );
        return { timesheet_id: timesheetId, status };
      });
    },

    async setStatus(timesheetId, status, reason, actorUserId) {
      if (!timesheetId || !actorUserId || !["PENDING", "APPROVED", "REJECTED"].includes(status)) {
        throw timesheetError("INVALID_INPUT");
      }
      const normalizedReason = reason.trim();
      if (!normalizedReason || normalizedReason.length > 500) {
        throw timesheetError("TIMESHEET_STATUS_REASON_REQUIRED");
      }

      return await database.begin(async (tx: TransactionSql) => {
        await assertTimesheetApprovalPermission(tx, actorUserId);
        const row = await readTimesheetForUpdate(tx, timesheetId);
        if (row.status === "REVOKED") throw timesheetError("TIMESHEET_REVOKED_IMMUTABLE");
        if (row.status === status) return { timesheet_id: timesheetId, status, changed: false };

        const updatedRows = await tx<TimesheetRow[]>`
          update public.timesheets
          set status = ${status}::public.timesheet_status,
            submitted_at = case when ${status} = 'PENDING' then now() else submitted_at end,
            approved_at = case when ${status} = 'APPROVED' then now() else null end,
            approved_by = case when ${status} = 'APPROVED' then ${actorUserId}::uuid else null end,
            rejection_reason = case when ${status} = 'REJECTED' then ${normalizedReason} else null end,
            revoked_at = null,
            revoked_by = null,
            revoked_reason = null
          where id = ${row.id}::uuid
          returning id, session_id, staff_id, status, submitted_at, approved_at, approved_by,
            rejection_reason, revoked_at, revoked_by, revoked_reason
        `;
        const updated = updatedRows[0];
        if (!updated) throw timesheetError("TIMESHEET_WRITE_FAILED");
        await writeTimesheetAudit(
          tx,
          actorUserId,
          "TIMESHEET_STATUS_CORRECTION",
          row.id,
          timesheetSnapshot(row),
          timesheetSnapshot(updated),
          normalizedReason,
        );
        return { timesheet_id: timesheetId, status, changed: true };
      });
    },

    async bulkApproveMonth(monthKey, actorUserId) {
      if (!monthKey || !actorUserId) throw timesheetError("INVALID_INPUT");
      const range = monthRange(monthKey);
      return await database.begin(async (tx: TransactionSql) => {
        await assertTimesheetApprovalPermission(tx, actorUserId);
        const pendingRows = await tx<TimesheetRow[]>`
          select t.id, t.session_id, t.staff_id, t.status, t.submitted_at, t.approved_at, t.approved_by,
            t.rejection_reason, t.revoked_at, t.revoked_by, t.revoked_reason
          from public.timesheets t
          join public.sessions s on s.id = t.session_id
          where t.status = 'PENDING'
            and s.scheduled_start_at >= ${range.start}::timestamptz
            and s.scheduled_start_at < ${range.end}::timestamptz
          order by s.scheduled_start_at, t.id
          for update of t
        `;
        for (const row of pendingRows) {
          await updateTimesheetStatus(
            tx,
            row,
            "APPROVED",
            actorUserId,
            BULK_APPROVE_REASON,
            "TIMESHEET_BULK_APPROVE",
          );
        }
        return { month_key: monthKey, timesheets_approved: pendingRows.length };
      });
    },

    async syncMonth(monthKey, actorUserId) {
      if (!monthKey || !actorUserId) throw timesheetError("INVALID_INPUT");
      const range = monthRange(monthKey);
      return await database.begin(async (tx: TransactionSql) => {
        await assertTimesheetApprovalPermission(tx, actorUserId);
        await tx`select pg_advisory_xact_lock(hashtextextended(${`timesheet-month-sync:${monthKey}`}, 0))`;

        const sessions = await tx<SyncSessionRow[]>`
          select s.id,
            count(distinct ss.student_id)::integer as roster_count,
            count(distinct sa.student_id)::integer as attendance_count
          from public.sessions s
          left join public.session_students ss on ss.session_id = s.id
          left join public.student_attendances sa
            on sa.session_id = s.id and sa.student_id = ss.student_id
          where s.status = 'COMPLETED'
            and s.scheduled_start_at >= ${range.start}::timestamptz
            and s.scheduled_start_at < ${range.end}::timestamptz
          group by s.id
          order by s.id
        `;

        const result: TimesheetSyncMonthResult = {
          month_key: monthKey,
          sessions_completed: sessions.length,
          sessions_synced: 0,
          sessions_skipped_incomplete: 0,
          sessions_skipped_without_teacher: 0,
          timesheets_created_approved: 0,
          timesheets_approved: 0,
          timesheets_revoked: 0,
          timesheets_rejected: 0,
          timesheets_preserved: 0,
          teacher_eligibility_updated: 0,
        };

        for (const session of sessions) {
          if (session.roster_count === 0 || session.roster_count !== session.attendance_count) {
            result.sessions_skipped_incomplete += 1;
            continue;
          }

          const lockedSession = await tx<Array<{ id: string; status: string; scheduled_start_at: string }>>`
            select id, status, scheduled_start_at
            from public.sessions
            where id = ${session.id}::uuid
            for update
          `;
          const locked = lockedSession[0];
          if (!locked || locked.status !== "COMPLETED"
            || locked.scheduled_start_at < range.start || locked.scheduled_start_at >= range.end) {
            result.sessions_skipped_incomplete += 1;
            continue;
          }
          const assignmentsBefore = await readAssignments(tx, session.id);
          if (!assignmentsBefore.length) {
            result.sessions_skipped_without_teacher += 1;
            continue;
          }
          const assignedStaffIds = new Set(assignmentsBefore.map((row) => row.staff_id));
          const oldTimesheets = await tx<TimesheetRow[]>`
            select id, session_id, staff_id, status, submitted_at, approved_at, approved_by,
              rejection_reason, revoked_at, revoked_by, revoked_reason
            from public.timesheets
            where session_id = ${session.id}::uuid
            order by staff_id
            for update
          `;
          const rowsByStaffId = new Map(oldTimesheets.map((row) => [row.staff_id, row]));
          const sessionCounts = {
            timesheets_created_approved: 0,
            timesheets_approved: 0,
            timesheets_revoked: 0,
            timesheets_rejected: 0,
          };

          for (const row of oldTimesheets) {
            if (assignedStaffIds.has(row.staff_id)) continue;
            if (row.status === "APPROVED") {
              const updatedRows = await tx<TimesheetRow[]>`
                update public.timesheets
                set status = 'REVOKED', revoked_at = now(), revoked_by = ${actorUserId}::uuid,
                  revoked_reason = ${ASSIGNMENT_REMOVED_REASON}, rejection_reason = null
                where id = ${row.id}::uuid
                returning id, session_id, staff_id, status, submitted_at, approved_at, approved_by,
                  rejection_reason, revoked_at, revoked_by, revoked_reason
              `;
              const updated = updatedRows[0];
              if (!updated) throw timesheetError("TIMESHEET_WRITE_FAILED");
              await writeTimesheetAudit(
                tx,
                actorUserId,
                "TIMESHEET_ADMIN_REVOKE",
                row.id,
                timesheetSnapshot(row),
                timesheetSnapshot(updated),
                ASSIGNMENT_REMOVED_REASON,
              );
              result.timesheets_revoked += 1;
              sessionCounts.timesheets_revoked += 1;
            } else if (row.status === "PENDING") {
              const updatedRows = await tx<TimesheetRow[]>`
                update public.timesheets
                set status = 'REJECTED', approved_at = null, approved_by = null,
                  rejection_reason = ${ASSIGNMENT_REMOVED_REASON}, revoked_at = null,
                  revoked_by = null, revoked_reason = null
                where id = ${row.id}::uuid
                returning id, session_id, staff_id, status, submitted_at, approved_at, approved_by,
                  rejection_reason, revoked_at, revoked_by, revoked_reason
              `;
              const updated = updatedRows[0];
              if (!updated) throw timesheetError("TIMESHEET_WRITE_FAILED");
              await writeTimesheetAudit(
                tx,
                actorUserId,
                "TIMESHEET_ADMIN_NOT_ELIGIBLE",
                row.id,
                timesheetSnapshot(row),
                timesheetSnapshot(updated),
                ASSIGNMENT_REMOVED_REASON,
              );
              result.timesheets_rejected += 1;
              sessionCounts.timesheets_rejected += 1;
            } else {
              result.timesheets_preserved += 1;
            }
          }

          for (const assignment of assignmentsBefore) {
            const existing = rowsByStaffId.get(assignment.staff_id);
            if (!existing) {
              const inserted = await tx<TimesheetRow[]>`
                insert into public.timesheets(session_id, staff_id, status, approved_at, approved_by)
                values (${session.id}::uuid, ${assignment.staff_id}::uuid, 'APPROVED', now(), ${actorUserId}::uuid)
                returning id, session_id, staff_id, status, submitted_at, approved_at, approved_by,
                  rejection_reason, revoked_at, revoked_by, revoked_reason
              `;
              const created = inserted[0];
              if (!created) throw timesheetError("TIMESHEET_WRITE_FAILED");
              await writeTimesheetAudit(
                tx,
                actorUserId,
                "TIMESHEET_ADMIN_SYNC_APPROVE",
                created.id,
                null,
                timesheetSnapshot(created),
              );
              result.timesheets_created_approved += 1;
              sessionCounts.timesheets_created_approved += 1;
              rowsByStaffId.set(assignment.staff_id, {
                id: created.id,
                session_id: session.id,
                staff_id: assignment.staff_id,
                status: "APPROVED",
                submitted_at: null,
                approved_at: null,
                approved_by: actorUserId,
                rejection_reason: null,
                revoked_at: null,
                revoked_by: null,
                revoked_reason: null,
              });
            } else if (existing.status === "PENDING") {
              await updateTimesheetStatus(
                tx,
                existing,
                "APPROVED",
                actorUserId,
                null,
                "TIMESHEET_ADMIN_SYNC_APPROVE",
              );
              existing.status = "APPROVED";
              result.timesheets_approved += 1;
              sessionCounts.timesheets_approved += 1;
            } else {
              result.timesheets_preserved += 1;
            }

            const resultingStatus = rowsByStaffId.get(assignment.staff_id)?.status;
            if (resultingStatus === "APPROVED") {
              const eligibility = await tx<IdRow[]>`
                update public.session_staff
                set timesheet_eligible = true
                where session_id = ${session.id}::uuid
                  and staff_id = ${assignment.staff_id}::uuid
                  and assignment_role = 'TEACHER'
                  and timesheet_eligible is distinct from true
                returning staff_id as id
              `;
              result.teacher_eligibility_updated += eligibility.length;
            }
          }

          const assignmentsAfter = await readAssignments(tx, session.id);
          await writeSessionDecisionAudit(
            tx,
            actorUserId,
            session.id,
            assignmentsBefore,
            assignmentsAfter,
            sessionCounts,
          );
          result.sessions_synced += 1;
        }

        return result;
      });
    },
  };
}

