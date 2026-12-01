import type { Sql, TransactionSql } from "npm:postgres@3.4.7";
import {
  createTimesheetDatabase,
  setActorContext,
  timesheetError,
  writeTimesheetAudit,
} from "../_shared/timesheet-database.ts";

interface StaffRow {
  id: string;
}

interface SessionRow {
  id: string;
  status: string;
}

interface AssignmentRow {
  timesheet_eligible: boolean | null;
}

interface TimesheetRow {
  id: string;
  status: string;
}

interface SubmitResult {
  timesheet_id: string;
  status: "PENDING";
}

export interface TimesheetSubmitStore {
  submit(sessionId: string, actorUserId: string, notes: string | null): Promise<SubmitResult>;
}

export function createTimesheetSubmitStore(database: Sql = createTimesheetDatabase()): TimesheetSubmitStore {
  return {
    async submit(sessionId, actorUserId, notes) {
      if (!sessionId || !actorUserId || (notes != null && notes.length > 2000)) {
        throw timesheetError("INVALID_INPUT");
      }

      return await database.begin(async (tx: TransactionSql) => {
        await setActorContext(tx, actorUserId);
        const staffRows = await tx<StaffRow[]>`
          select id
          from public.staff
          where user_id = ${actorUserId}::uuid
            and staff_type = 'TEACHER'
            and status = 'ACTIVE'
          for key share
        `;
        const staffId = staffRows[0]?.id;
        if (!staffId) throw timesheetError("STAFF_NOT_FOUND");

        const sessionRows = await tx<SessionRow[]>`
          select id, status
          from public.sessions
          where id = ${sessionId}::uuid
          for update
        `;
        const session = sessionRows[0];
        if (!session) throw timesheetError("SESSION_NOT_FOUND");
        if (session.status !== "COMPLETED") throw timesheetError("SESSION_NOT_COMPLETED");

        const assignments = await tx<AssignmentRow[]>`
          select timesheet_eligible
          from public.session_staff
          where session_id = ${sessionId}::uuid
            and staff_id = ${staffId}::uuid
            and assignment_role = 'TEACHER'
          for key share
        `;
        if (!assignments.length) throw timesheetError("SESSION_STAFF_REQUIRED");
        if (assignments[0].timesheet_eligible === false) throw timesheetError("TIMESHEET_NOT_ELIGIBLE");

        const existingRows = await tx<TimesheetRow[]>`
          select id, status
          from public.timesheets
          where session_id = ${sessionId}::uuid and staff_id = ${staffId}::uuid
          for update
        `;
        const existing = existingRows[0];
        if (existing && existing.status !== "REJECTED") {
          throw timesheetError("TIMESHEET_ALREADY_SUBMITTED");
        }

        let timesheetId = existing?.id;
        if (existing) {
          await tx`
            update public.timesheets
            set status = 'PENDING', submitted_at = now(), approved_at = null,
              approved_by = null, rejection_reason = null, revoked_at = null,
              revoked_by = null, revoked_reason = null, notes = ${notes?.trim() || null}
            where id = ${existing.id}::uuid
          `;
        } else {
          const inserted = await tx<Array<{ id: string }>>`
            insert into public.timesheets(session_id, staff_id, notes)
            values (${sessionId}::uuid, ${staffId}::uuid, ${notes?.trim() || null})
            returning id
          `;
          timesheetId = inserted[0]?.id;
        }
        if (!timesheetId) throw timesheetError("TIMESHEET_WRITE_FAILED");

        await writeTimesheetAudit(
          tx,
          actorUserId,
          "TIMESHEET_SUBMIT",
          timesheetId,
          existing ? { status: existing.status, session_id: sessionId, staff_id: staffId } : null,
          { status: "PENDING", session_id: sessionId, staff_id: staffId },
        );
        return { timesheet_id: timesheetId, status: "PENDING" };
      });
    },
  };
}

