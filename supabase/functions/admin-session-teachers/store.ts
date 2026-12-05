import postgres from "npm:postgres@3.4.7";
import type { Sql, TransactionSql } from "npm:postgres@3.4.7";
import type {
  AssignmentUpdateResult,
  EligibilityRow,
  TeacherDecisionInput,
  TimesheetDecisionUpdateResult,
  TimesheetUpdateResult,
} from "./types.ts";

interface CodedError extends Error {
  code?: string;
}

interface PermissionRow {
  is_admin: boolean;
  class_manage: boolean;
  academic_manage: boolean;
  timesheet_approve: boolean;
}

interface SessionRow {
  id: string;
  class_id: string;
  status: string;
  scheduled_start_at: string;
  scheduled_end_at: string;
}

interface SessionStaffRow {
  staff_id: string;
  timesheet_eligible: boolean | null;
}

interface TimesheetRow {
  id: string;
  status: string;
}

interface IdRow {
  id: string;
}

interface CountRow {
  count: number;
}

interface BooleanRow {
  found: boolean;
}

const NO_PAY_REASON = "Admin xác nhận buổi học không tính công.";
const ASSIGNMENT_REMOVED_REASON = "Admin đã cập nhật phân công; giáo viên không còn được phân công cho buổi học này.";
const ASSIGNMENT_CORRECTION_SETTING =
  "hvc.admin_session_teacher_correction_session_id";

function codedError(code: string): CodedError {
  const error = new Error(code) as CodedError;
  error.code = code;
  return error;
}

function databaseUrl(): string {
  const value = Deno.env.get("SUPABASE_DB_URL");
  if (!value) throw codedError("SUPABASE_DB_URL_MISSING");
  return value;
}

function createDatabase(): Sql {
  return postgres(databaseUrl(), {
    max: 1,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
  });
}

async function setActorContext(tx: TransactionSql, actorUserId: string) {
  await tx`
    select
      set_config('request.jwt.claim.sub', ${actorUserId}, true),
      set_config('request.jwt.claim.role', 'authenticated', true)
  `;
}

async function assertPermissions(
  tx: TransactionSql,
  actorUserId: string,
  required: Array<"CLASS_MANAGE" | "ACADEMIC_MANAGE" | "TIMESHEET_APPROVE">,
): Promise<void> {
  await setActorContext(tx, actorUserId);
  const rows = await tx<PermissionRow[]>`
    select
      exists (
        select 1 from public.profiles p
        where p.user_id = ${actorUserId}::uuid
          and p.status = 'ACTIVE'
          and p.role in ('ADMIN', 'ROOT_ADMIN')
      ) as is_admin,
      public.actor_has_permission(${actorUserId}::uuid, 'CLASS_MANAGE') as class_manage,
      public.actor_has_permission(${actorUserId}::uuid, 'ACADEMIC_MANAGE') as academic_manage,
      public.actor_has_permission(${actorUserId}::uuid, 'TIMESHEET_APPROVE') as timesheet_approve
  `;
  const permissions = rows[0];
  if (!permissions?.is_admin || required.some((permission) => !permissions[permission.toLowerCase() as keyof PermissionRow])) {
    throw codedError("FORBIDDEN");
  }
}

async function lockScheduling(tx: TransactionSql) {
  await tx`select pg_advisory_xact_lock(hashtext('continuous-class-session-generator'))`;
  await tx`lock table public.class_schedule_staff in share mode`;
}

function jsonValue(tx: TransactionSql, value: unknown) {
  return tx.json(value as Parameters<typeof tx.json>[0]);
}

async function writeAudit(
  tx: TransactionSql,
  actorUserId: string,
  action: string,
  entityType: string,
  entityId: string,
  oldData: unknown,
  newData: unknown,
  reason?: string,
) {
  await tx`
    select public.write_audit(
      ${actorUserId}::uuid,
      ${action},
      ${entityType},
      ${entityId}::uuid,
      ${jsonValue(tx, oldData)}::jsonb,
      ${jsonValue(tx, newData)}::jsonb,
      ${reason ?? null}
    )
  `;
}

async function readSession(
  tx: TransactionSql,
  sessionId: string,
): Promise<SessionRow> {
  const rows = await tx<SessionRow[]>`
    select id, class_id, status, scheduled_start_at, scheduled_end_at
    from public.sessions
    where id = ${sessionId}::uuid
    for update
  `;
  const session = rows[0];
  if (!session) throw codedError("SESSION_NOT_FOUND");
  return session;
}

async function readSessionTeachers(
  tx: TransactionSql,
  sessionId: string,
): Promise<SessionStaffRow[]> {
  return await tx<SessionStaffRow[]>`
    select staff_id, timesheet_eligible
    from public.session_staff
    where session_id = ${sessionId}::uuid and assignment_role = 'TEACHER'
    order by staff_id
    for update
  `;
}

async function applyNotEligible(
  tx: TransactionSql,
  sessionId: string,
  staffId: string,
  oldEligible: boolean | null,
  actorUserId: string,
  reason = NO_PAY_REASON,
): Promise<"REVOKED" | "REJECTED" | null> {
  const rows = await tx<TimesheetRow[]>`
    select id, status
    from public.timesheets
    where session_id = ${sessionId}::uuid and staff_id = ${staffId}::uuid
    for update
  `;
  const timesheet = rows[0];
  if (!timesheet) return null;

  if (timesheet.status === "APPROVED") {
    await tx`
      update public.timesheets
      set status = 'REVOKED', revoked_at = now(), revoked_by = ${actorUserId}::uuid,
        revoked_reason = ${reason}, rejection_reason = null
      where id = ${timesheet.id}::uuid
    `;
    await writeAudit(
      tx,
      actorUserId,
      "TIMESHEET_ADMIN_REVOKE",
      "timesheets",
      timesheet.id,
      { status: timesheet.status, timesheet_eligible: oldEligible },
      { status: "REVOKED", timesheet_eligible: false, session_id: sessionId, staff_id: staffId },
      reason,
    );
    return "REVOKED";
  }

  if (timesheet.status === "PENDING" || (timesheet.status === "REJECTED" && oldEligible !== false)) {
    await tx`
      update public.timesheets
      set status = 'REJECTED', approved_at = null, approved_by = null,
        rejection_reason = ${reason}, revoked_at = null, revoked_by = null,
        revoked_reason = null
      where id = ${timesheet.id}::uuid
    `;
    await writeAudit(
      tx,
      actorUserId,
      "TIMESHEET_ADMIN_NOT_ELIGIBLE",
      "timesheets",
      timesheet.id,
      { status: timesheet.status, timesheet_eligible: oldEligible },
      { status: "REJECTED", timesheet_eligible: false, session_id: sessionId, staff_id: staffId },
      reason,
    );
    return "REJECTED";
  }

  return null;
}

async function applyEligible(
  tx: TransactionSql,
  sessionId: string,
  staffId: string,
  oldEligible: boolean | null,
  actorUserId: string,
): Promise<void> {
  const rows = await tx<TimesheetRow[]>`
    select id, status
    from public.timesheets
    where session_id = ${sessionId}::uuid and staff_id = ${staffId}::uuid
    for update
  `;
  const timesheet = rows[0];
  if (!timesheet) {
    const inserted = await tx<IdRow[]>`
      insert into public.timesheets(session_id, staff_id, status, approved_at, approved_by)
      values (${sessionId}::uuid, ${staffId}::uuid, 'APPROVED', now(), ${actorUserId}::uuid)
      returning id
    `;
    const timesheetId = inserted[0]?.id;
    if (!timesheetId) throw codedError("TIMESHEET_WRITE_FAILED");
    await writeAudit(
      tx,
      actorUserId,
      "TIMESHEET_ADMIN_APPROVE",
      "timesheets",
      timesheetId,
      null,
      { status: "APPROVED", session_id: sessionId, staff_id: staffId },
    );
    return;
  }

  if (timesheet.status !== "APPROVED" || oldEligible !== true) {
    await tx`
      update public.timesheets
      set status = 'APPROVED', approved_at = now(), approved_by = ${actorUserId}::uuid,
        rejection_reason = null, revoked_at = null, revoked_by = null, revoked_reason = null
      where id = ${timesheet.id}::uuid
    `;
    await writeAudit(
      tx,
      actorUserId,
      "TIMESHEET_ADMIN_APPROVE",
      "timesheets",
      timesheet.id,
      { status: timesheet.status, timesheet_eligible: oldEligible },
      { status: "APPROVED", timesheet_eligible: true, session_id: sessionId, staff_id: staffId },
    );
  }
}

async function ensurePendingTimesheetForAssignedTeacher(
  tx: TransactionSql,
  sessionId: string,
  staffId: string,
  actorUserId: string,
): Promise<boolean> {
  const existing = await tx<IdRow[]>`
    select id
    from public.timesheets
    where session_id = ${sessionId}::uuid and staff_id = ${staffId}::uuid
    for update
  `;
  if (existing.length) return false;

  const inserted = await tx<IdRow[]>`
    insert into public.timesheets(session_id, staff_id, status)
    values (${sessionId}::uuid, ${staffId}::uuid, 'PENDING')
    returning id
  `;
  const timesheetId = inserted[0]?.id;
  if (!timesheetId) throw codedError("TIMESHEET_WRITE_FAILED");
  await writeAudit(
    tx,
    actorUserId,
    "TIMESHEET_ASSIGNMENT_SYNC_PENDING",
    "timesheets",
    timesheetId,
    null,
    { status: "PENDING", session_id: sessionId, staff_id: staffId },
  );
  return true;
}

function assignmentSnapshot(rows: SessionStaffRow[]) {
  return rows.map((row) => ({
    staff_id: row.staff_id,
    timesheet_eligible: row.timesheet_eligible,
  }));
}

async function assertActiveTeachers(tx: TransactionSql, staffIds: string[]) {
  const rows = await tx<IdRow[]>`
    select id from public.staff
    where id = any(${staffIds}::uuid[])
      and staff_type = 'TEACHER'
      and status = 'ACTIVE'
    order by id
    for key share
  `;
  if (rows.length !== staffIds.length) throw codedError("TEACHER_NOT_ACTIVE");
}

async function assertNoScheduleConflict(
  tx: TransactionSql,
  session: SessionRow,
  staffIds: string[],
) {
  const rows = await tx<BooleanRow[]>`
    select exists (
      select 1
      from public.sessions other
      join public.session_staff assigned
        on assigned.session_id = other.id and assigned.assignment_role = 'TEACHER'
      where other.id <> ${session.id}::uuid
        and other.status in ('SCHEDULED', 'IN_PROGRESS')
        and other.scheduled_start_at < ${session.scheduled_end_at}::timestamptz
        and other.scheduled_end_at > ${session.scheduled_start_at}::timestamptz
        and assigned.staff_id = any(${staffIds}::uuid[])
    ) as found
  `;
  if (rows[0]?.found) throw codedError("SCHEDULE_CONFLICT");
}

async function assertClassTeacherLimit(
  tx: TransactionSql,
  classId: string,
  sessionId: string,
  staffIds: string[],
) {
  const rows = await tx<CountRow[]>`
    select count(distinct assignments.staff_id)::integer as count
    from (
      select css.staff_id
      from public.class_schedules cs
      join public.class_schedule_staff css on css.schedule_id = cs.id
      where cs.class_id = ${classId}::uuid and cs.status <> 'ARCHIVED'
      union
      select other_staff.staff_id
      from public.sessions other
      join public.session_staff other_staff
        on other_staff.session_id = other.id and other_staff.assignment_role = 'TEACHER'
      where other.class_id = ${classId}::uuid
        and other.id <> ${sessionId}::uuid
        and other.status in ('SCHEDULED', 'IN_PROGRESS')
      union
      select requested.staff_id
      from unnest(${staffIds}::uuid[]) as requested(staff_id)
    ) assignments
  `;
  if ((rows[0]?.count ?? 0) > 5) throw codedError("CLASS_TEACHER_LIMIT");
}

async function readEligibilityInTransaction(
  tx: TransactionSql,
  sessionIds: string[],
  actorUserId: string,
): Promise<EligibilityRow[]> {
  await setActorContext(tx, actorUserId);
  return await tx<EligibilityRow[]>`
    select ss.session_id, ss.staff_id, ss.timesheet_eligible
    from public.session_staff ss
    where ss.session_id = any(${sessionIds}::uuid[])
      and ss.assignment_role = 'TEACHER'
      and (
        public.actor_has_permission(${actorUserId}::uuid, 'ACADEMIC_VIEW')
        or (
          public.is_active_teacher()
          and exists (
            select 1 from public.staff assigned_staff
            where assigned_staff.id = ss.staff_id
              and assigned_staff.user_id = ${actorUserId}::uuid
          )
        )
      )
    order by ss.session_id, ss.staff_id
  `;
}

export function createSessionTeachersStore(database: Sql = createDatabase()) {
  return {
    async readEligibility(sessionIds: string[], actorUserId: string): Promise<EligibilityRow[]> {
      return await database.begin((tx) => readEligibilityInTransaction(tx, sessionIds, actorUserId));
    },

    async updateAssignment(
      sessionId: string,
      staffIds: string[],
      actorUserId: string,
    ): Promise<AssignmentUpdateResult> {
      return await database.begin(async (tx) => {
        await assertPermissions(tx, actorUserId, ["CLASS_MANAGE"]);
        await lockScheduling(tx);
        const session = await readSession(tx, sessionId);
        if (session.status === "CANCELLED") throw codedError("SESSION_CANCELLED");

        const sortedStaffIds = [...staffIds].sort();
        if (new Set(sortedStaffIds).size !== sortedStaffIds.length) throw codedError("DUPLICATE_TEACHER");
        await assertActiveTeachers(tx, sortedStaffIds);
        await assertNoScheduleConflict(tx, session, sortedStaffIds);
        await assertClassTeacherLimit(tx, session.class_id, session.id, sortedStaffIds);

        const previous = await readSessionTeachers(tx, sessionId);
        const previousIds = previous.map((row) => row.staff_id).sort();
        const previousSet = new Set(previousIds);
        const nextSet = new Set(sortedStaffIds);
        const removed = previous.filter((row) => !nextSet.has(row.staff_id));
        const added = sortedStaffIds.filter((staffId) => !previousSet.has(staffId));
        const attendanceFinalized = session.status === "COMPLETED";
        const hasLockedAssignments = previous.some((row) => row.timesheet_eligible !== null);

        if (hasLockedAssignments && !attendanceFinalized) {
          throw codedError("ADMIN_ATTENDANCE_ASSIGNMENTS_LOCKED");
        }
        if (!removed.length && !added.length) {
          return {
            session_id: sessionId,
            staff_ids: previousIds,
            attendance_finalized: attendanceFinalized,
            timesheets_revoked: 0,
            timesheets_rejected: 0,
            timesheets_pending_created: 0,
          };
        }
        if (attendanceFinalized) {
          await assertPermissions(tx, actorUserId, ["CLASS_MANAGE", "TIMESHEET_APPROVE"]);
          await tx`select set_config(${ASSIGNMENT_CORRECTION_SETTING}, ${sessionId}, true)`;
        }

        let timesheetsRevoked = 0;
        let timesheetsRejected = 0;
        let timesheetsPendingCreated = 0;
        if (attendanceFinalized) {
          for (const teacher of removed) {
            const result = await applyNotEligible(
              tx,
              sessionId,
              teacher.staff_id,
              teacher.timesheet_eligible,
              actorUserId,
              ASSIGNMENT_REMOVED_REASON,
            );
            if (result === "REVOKED") timesheetsRevoked += 1;
            if (result === "REJECTED") timesheetsRejected += 1;
          }
        }

        if (removed.length) {
          await tx`
            delete from public.session_staff
            where session_id = ${sessionId}::uuid
              and assignment_role = 'TEACHER'
              and staff_id = any(${removed.map((row) => row.staff_id)}::uuid[])
          `;
        }
        if (added.length) {
          await tx`
            insert into public.session_staff(session_id, staff_id, assignment_role, timesheet_eligible)
            select ${sessionId}::uuid, requested.staff_id, 'TEACHER', ${attendanceFinalized ? false : null}
            from unnest(${added}::uuid[]) as requested(staff_id)
          `;
        }
        if (attendanceFinalized) {
          for (const staffId of sortedStaffIds) {
            if (await ensurePendingTimesheetForAssignedTeacher(tx, sessionId, staffId, actorUserId)) {
              timesheetsPendingCreated += 1;
            }
          }
        }
        await tx`
          update public.sessions
          set staff_assignment_override = true
          where id = ${sessionId}::uuid
        `;

        await writeAudit(
          tx,
          actorUserId,
          "SESSION_TEACHERS_UPDATE",
          "sessions",
          sessionId,
          { staff_ids: previousIds },
          {
            staff_ids: sortedStaffIds,
            attendance_finalized: attendanceFinalized,
            roster_count: (await tx<CountRow[]>`
              select count(*)::integer as count
              from public.session_students
              where session_id = ${sessionId}::uuid
            `)[0]?.count ?? 0,
            timesheets_revoked: timesheetsRevoked,
            timesheets_rejected: timesheetsRejected,
            timesheets_pending_created: timesheetsPendingCreated,
          },
        );

        return {
          session_id: sessionId,
          staff_ids: sortedStaffIds,
          attendance_finalized: attendanceFinalized,
          timesheets_revoked: timesheetsRevoked,
          timesheets_rejected: timesheetsRejected,
          timesheets_pending_created: timesheetsPendingCreated,
        };
      });
    },

    async updateTimesheets(
      sessionId: string,
      decisions: TeacherDecisionInput[],
      actorUserId: string,
    ): Promise<TimesheetUpdateResult> {
      return await database.begin(async (tx) => {
        await assertPermissions(tx, actorUserId, ["ACADEMIC_MANAGE", "TIMESHEET_APPROVE"]);
        const session = await readSession(tx, sessionId);
        if (session.status !== "COMPLETED") throw codedError("SESSION_NOT_COMPLETED");

        const currentTeachers = await readSessionTeachers(tx, sessionId);
        if (!currentTeachers.length) throw codedError("ADMIN_SESSION_TEACHER_REQUIRED");
        if (new Set(decisions.map((decision) => decision.staff_id)).size !== decisions.length) {
          throw codedError("DUPLICATE_TEACHER_DECISION");
        }
        const currentIds = new Set(currentTeachers.map((teacher) => teacher.staff_id));
        const decisionIds = new Set(decisions.map((decision) => decision.staff_id));
        if (decisions.length !== currentTeachers.length || decisions.some((decision) => !currentIds.has(decision.staff_id))) {
          throw codedError("SESSION_TEACHER_DECISION_REQUIRED");
        }
        if (currentTeachers.some((teacher) => !decisionIds.has(teacher.staff_id))) {
          throw codedError("SESSION_TEACHER_DECISION_REQUIRED");
        }

        const oldDecisions = assignmentSnapshot(currentTeachers);
        let approved = 0;
        let notEligible = 0;
        for (const decision of [...decisions].sort((a, b) => a.staff_id.localeCompare(b.staff_id))) {
          const current = currentTeachers.find((teacher) => teacher.staff_id === decision.staff_id);
          if (!current) throw codedError("SESSION_TEACHER_DECISION_REQUIRED");
          await tx`
            update public.session_staff
            set timesheet_eligible = ${decision.eligible}
            where session_id = ${sessionId}::uuid
              and staff_id = ${decision.staff_id}::uuid
              and assignment_role = 'TEACHER'
          `;
          if (decision.eligible) {
            approved += 1;
            await applyEligible(tx, sessionId, decision.staff_id, current.timesheet_eligible, actorUserId);
          } else {
            notEligible += 1;
            await applyNotEligible(tx, sessionId, decision.staff_id, current.timesheet_eligible, actorUserId);
          }
        }

        const refreshed = await readSessionTeachers(tx, sessionId);
        await writeAudit(
          tx,
          actorUserId,
          "SESSION_ADMIN_TIMESHEETS_UPDATE",
          "sessions",
          sessionId,
          { teacher_decisions: oldDecisions },
          {
            teacher_decisions: assignmentSnapshot(refreshed),
            timesheets_approved: approved,
            teachers_not_eligible: notEligible,
          },
        );

        return {
          session_id: sessionId,
          status: "COMPLETED",
          timesheets_approved: approved,
          teachers_not_eligible: notEligible,
        };
      });
    },

    async updateTimesheetDecision(
      sessionId: string,
      staffId: string,
      eligible: boolean,
      actorUserId: string,
    ): Promise<TimesheetDecisionUpdateResult> {
      return await database.begin(async (tx) => {
        await assertPermissions(tx, actorUserId, ["ACADEMIC_MANAGE", "TIMESHEET_APPROVE"]);
        const session = await readSession(tx, sessionId);
        if (session.status !== "COMPLETED") throw codedError("SESSION_NOT_COMPLETED");

        const currentTeachers = await readSessionTeachers(tx, sessionId);
        const current = currentTeachers.find((teacher) => teacher.staff_id === staffId);
        if (!current) throw codedError("SESSION_TEACHER_NOT_ASSIGNED");

        const previousTimesheets = await tx<TimesheetRow[]>`
          select id, status
          from public.timesheets
          where session_id = ${sessionId}::uuid and staff_id = ${staffId}::uuid
          for update
        `;
        const previousStatus = previousTimesheets[0]?.status ?? null;

        await tx`
          update public.session_staff
          set timesheet_eligible = ${eligible}
          where session_id = ${sessionId}::uuid
            and staff_id = ${staffId}::uuid
            and assignment_role = 'TEACHER'
        `;
        if (eligible) {
          await applyEligible(tx, sessionId, staffId, current.timesheet_eligible, actorUserId);
        } else {
          await applyNotEligible(tx, sessionId, staffId, current.timesheet_eligible, actorUserId);
        }

        const nextTimesheets = await tx<TimesheetRow[]>`
          select id, status
          from public.timesheets
          where session_id = ${sessionId}::uuid and staff_id = ${staffId}::uuid
          for update
        `;
        const timesheetStatus = (nextTimesheets[0]?.status ?? null) as TimesheetDecisionUpdateResult["timesheet_status"];
        if (current.timesheet_eligible !== eligible || previousStatus !== timesheetStatus) {
          await writeAudit(
            tx,
            actorUserId,
            "SESSION_ADMIN_TIMESHEET_DECISION_UPDATE",
            "sessions",
            sessionId,
            {
              staff_id: staffId,
              timesheet_eligible: current.timesheet_eligible,
              timesheet_status: previousStatus,
            },
            {
              staff_id: staffId,
              timesheet_eligible: eligible,
              timesheet_status: timesheetStatus,
            },
          );
        }

        return {
          session_id: sessionId,
          staff_id: staffId,
          status: "COMPLETED",
          eligible,
          timesheet_status: timesheetStatus,
        };
      });
    },
  };
}
