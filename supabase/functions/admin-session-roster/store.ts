import postgres from "npm:postgres@3.4.7";
import type { Sql, TransactionSql } from "npm:postgres@3.4.7";
import type {
  SessionRosterMutationResult,
  SessionRosterProtectionResult,
} from "./types.ts";

interface CodedError extends Error {
  code?: string;
}

interface PermissionRow {
  is_admin: boolean;
  class_manage: boolean;
}

interface SessionRow {
  id: string;
  class_id: string;
  status: string;
  scheduled_start_at: string;
  scheduled_end_at: string;
  room: string | null;
}

interface FutureRow {
  can_change_roster: boolean;
}

interface ProtectionSessionRow {
  id: string;
  status: string;
  is_future: boolean;
}

interface StudentIdRow {
  student_id: string;
}

interface RosterProtectionRow {
  student_id: string;
  has_financial_snapshot: boolean;
}

interface ExistingRosterRow {
  student_id: string;
  assessment_snapshot: Record<string, unknown> | null;
  monthly_fee_snapshot: number | null;
  session_unit_value: number | null;
  has_attendance: boolean;
}

interface ConflictRow {
  reason: string | null;
}

interface DeletedAttendanceRow {
  id: string;
  student_id: string;
}

interface DeletedRosterRow {
  student_id: string;
}

function codedError(code: string): CodedError {
  return Object.assign(new Error(code), { code });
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

async function assertClassManage(tx: TransactionSql, actorUserId: string) {
  await setActorContext(tx, actorUserId);
  const rows = await tx<PermissionRow[]>`
    select
      exists (
        select 1 from public.profiles p
        where p.user_id = ${actorUserId}::uuid
          and p.status = 'ACTIVE'
          and p.role in ('ADMIN', 'ROOT_ADMIN')
      ) as is_admin,
      public.actor_has_permission(${actorUserId}::uuid, 'CLASS_MANAGE') as class_manage
  `;
  if (!rows[0]?.is_admin || !rows[0]?.class_manage) {
    throw codedError("FORBIDDEN");
  }
}

async function lockScheduling(tx: TransactionSql) {
  await tx`select pg_advisory_xact_lock(hashtext('continuous-class-session-generator'))`;
  await tx`lock table public.class_memberships in share mode`;
}

function jsonValue(tx: TransactionSql, value: unknown) {
  return tx.json(value as Parameters<typeof tx.json>[0]);
}

async function writeAudit(
  tx: TransactionSql,
  actorUserId: string,
  sessionId: string,
  action: "SESSION_ROSTER_SYNC" | "SESSION_ROSTER_UPDATE",
  before: string[],
  after: string[],
  result: Omit<SessionRosterMutationResult, "session_id">,
) {
  await tx`
    select public.write_audit(
      ${actorUserId}::uuid,
      ${action},
      'sessions',
      ${sessionId}::uuid,
      ${jsonValue(tx, { student_ids: before })}::jsonb,
      ${
    jsonValue(tx, {
      student_ids: after,
      added: result.added,
      removed: result.removed,
      retained_with_history: result.retained_with_history,
      removed_attendances: result.removed_attendances,
      removed_snapshots: result.removed_snapshots,
    })
  }::jsonb,
      ${
    action === "SESSION_ROSTER_SYNC"
      ? "Admin synchronized a future scheduled session roster to active class memberships."
      : "Admin updated a future scheduled session roster."
  }
    )
  `;
}

async function readSessionForUpdate(
  tx: TransactionSql,
  sessionId: string,
): Promise<SessionRow> {
  const rows = await tx<SessionRow[]>`
    select id, class_id, status, scheduled_start_at, scheduled_end_at, room
    from public.sessions
    where id = ${sessionId}::uuid
    for update
  `;
  const session = rows[0];
  if (!session) throw codedError("SESSION_NOT_FOUND");
  if (session.status !== "SCHEDULED") {
    throw codedError("SESSION_ROSTER_CHANGE_NOT_ALLOWED");
  }

  await assertSessionStillRosterEditable(tx, sessionId);
  return session;
}

async function assertSessionStillRosterEditable(
  tx: TransactionSql,
  sessionId: string,
) {
  const futureRows = await tx<FutureRow[]>`
    select status = 'SCHEDULED'
      and scheduled_start_at > clock_timestamp() as can_change_roster
    from public.sessions
    where id = ${sessionId}::uuid
  `;
  if (futureRows[0]?.can_change_roster !== true) {
    throw codedError("SESSION_ROSTER_CHANGE_NOT_ALLOWED");
  }
}

async function readEligibleStudentIds(
  tx: TransactionSql,
  session: SessionRow,
): Promise<string[]> {
  const rows = await tx<StudentIdRow[]>`
    select membership.student_id::text as student_id
    from public.class_memberships membership
    join public.students student on student.id = membership.student_id
    where membership.class_id = ${session.class_id}::uuid
      and membership.status = 'ACTIVE'
      and student.status = 'ACTIVE'
      and membership.start_date <= ( ${session.scheduled_start_at}::timestamptz
        at time zone 'Asia/Ho_Chi_Minh')::date
      and (membership.end_date is null
        or membership.end_date >= ( ${session.scheduled_start_at}::timestamptz
          at time zone 'Asia/Ho_Chi_Minh')::date)
    order by membership.student_id
    for share of membership, student
  `;
  return [...new Set(rows.map((row) => row.student_id))].sort();
}

async function readRoster(
  tx: TransactionSql,
  sessionId: string,
): Promise<ExistingRosterRow[]> {
  return await tx<ExistingRosterRow[]>`
    select
      roster.student_id::text as student_id,
      roster.assessment_snapshot,
      roster.monthly_fee_snapshot,
      roster.session_unit_value,
      exists (
        select 1 from public.student_attendances attendance
        where attendance.session_id = roster.session_id
          and attendance.student_id = roster.student_id
      ) as has_attendance
    from public.session_students roster
    where roster.session_id = ${sessionId}::uuid
    order by roster.student_id
    for update of roster
  `;
}

function hasProtectedHistory(row: ExistingRosterRow): boolean {
  return row.has_attendance || Boolean(
    row.assessment_snapshot && Object.keys(row.assessment_snapshot).length,
  ) || row.monthly_fee_snapshot !== null || row.session_unit_value !== null;
}

async function checkScheduleConflicts(
  tx: TransactionSql,
  session: SessionRow,
  additions: string[],
) {
  for (const studentId of additions) {
    const rows = await tx<ConflictRow[]>`
      select public.session_schedule_conflict_reason(
        ${session.id}::uuid,
        ${session.class_id}::uuid,
        ${session.scheduled_start_at}::timestamptz,
        ${session.scheduled_end_at}::timestamptz,
        ${session.room},
        array[${studentId}::uuid]::uuid[]
      ) as reason
    `;
    const reason = rows[0]?.reason;
    if (reason) throw codedError(reason);
  }
}

async function applyRoster(
  tx: TransactionSql,
  input: {
    sessionId: string;
    actorUserId: string;
    operation: "sync" | "update";
    requestedStudentIds?: string[];
  },
): Promise<SessionRosterMutationResult> {
  await assertClassManage(tx, input.actorUserId);
  await lockScheduling(tx);
  const session = await readSessionForUpdate(tx, input.sessionId);
  const eligibleIds = await readEligibleStudentIds(tx, session);
  const eligibleSet = new Set(eligibleIds);
  const requestedIds = input.operation === "sync"
    ? eligibleIds
    : [...(input.requestedStudentIds || [])].sort();

  if (requestedIds.some((studentId) => !eligibleSet.has(studentId))) {
    throw codedError("STUDENT_NOT_IN_CLASS_ON_SESSION_DATE");
  }

  const existingRows = await readRoster(tx, input.sessionId);
  const existingIds = existingRows.map((row) => row.student_id).sort();
  const existingSet = new Set(existingIds);
  const targetSet = new Set(requestedIds);
  const additions = requestedIds.filter((studentId) =>
    !existingSet.has(studentId)
  );
  const staleRows = existingRows.filter((row) =>
    !targetSet.has(row.student_id)
  );
  const rowsToRemove = input.operation === "sync"
    ? staleRows
    : staleRows.filter((row) => !hasProtectedHistory(row));
  const retained = staleRows.length - rowsToRemove.length;

  await checkScheduleConflicts(tx, session, additions);

  let removedAttendances: DeletedAttendanceRow[] = [];
  if (input.operation === "sync" && rowsToRemove.length) {
    const removedIds = rowsToRemove.map((row) => row.student_id);
    removedAttendances = await tx<DeletedAttendanceRow[]>`
      delete from public.student_attendances
      where session_id = ${input.sessionId}::uuid
        and student_id = any(${removedIds}::uuid[])
      returning id::text as id, student_id::text as student_id
    `;
  }

  let deletedRows: DeletedRosterRow[] = [];
  if (rowsToRemove.length) {
    const removedIds = rowsToRemove.map((row) => row.student_id);
    deletedRows = await tx<DeletedRosterRow[]>`
      delete from public.session_students
      where session_id = ${input.sessionId}::uuid
        and student_id = any(${removedIds}::uuid[])
      returning student_id::text as student_id
    `;
  }

  let addedRows: StudentIdRow[] = [];
  if (additions.length) {
    addedRows = await tx<StudentIdRow[]>`
      insert into public.session_students(session_id, student_id)
      select ${input.sessionId}::uuid, requested.student_id
      from unnest(${additions}::uuid[]) requested(student_id)
      on conflict (session_id, student_id) do nothing
      returning student_id::text as student_id
    `;
  }

  const afterRows = await tx<StudentIdRow[]>`
    select student_id::text as student_id
    from public.session_students
    where session_id = ${input.sessionId}::uuid
    order by student_id
  `;
  const afterIds = afterRows.map((row) => row.student_id);
  const removedSnapshotCount = rowsToRemove.filter((row) =>
    Boolean(
      row.assessment_snapshot && Object.keys(row.assessment_snapshot).length,
    ) || row.monthly_fee_snapshot !== null || row.session_unit_value !== null
  ).length;

  const result: SessionRosterMutationResult = {
    session_id: input.sessionId,
    added: addedRows.length,
    removed: deletedRows.length,
    retained_with_history: retained,
    removed_attendances: removedAttendances.length,
    removed_snapshots: removedSnapshotCount,
    student_count: afterIds.length,
  };
  if (
    existingIds.join(",") !== afterIds.join(",") || removedAttendances.length
  ) {
    await writeAudit(
      tx,
      input.actorUserId,
      input.sessionId,
      input.operation === "sync"
        ? "SESSION_ROSTER_SYNC"
        : "SESSION_ROSTER_UPDATE",
      existingIds,
      afterIds,
      result,
    );
  }
  await assertSessionStillRosterEditable(tx, input.sessionId);
  return result;
}

export function createSessionRosterStore(database: Sql = createDatabase()) {
  return {
    readSessionRosterProtection(
      sessionId: string,
      studentIds: string[],
      actorUserId: string,
    ): Promise<SessionRosterProtectionResult> {
      return database.begin(async (tx) => {
        await assertClassManage(tx, actorUserId);
        const sessions = await tx<ProtectionSessionRow[]>`
          select
            id,
            status,
            scheduled_start_at > clock_timestamp() as is_future
          from public.sessions
          where id = ${sessionId}::uuid
        `;
        const session = sessions[0];
        if (!session) throw codedError("SESSION_NOT_FOUND");
        if (session.status !== "SCHEDULED" || !session.is_future) {
          throw codedError("SESSION_ROSTER_CHANGE_NOT_ALLOWED");
        }

        const ids = [...new Set(studentIds)].sort();
        if (ids.length !== studentIds.length) {
          throw codedError("INVALID_INPUT");
        }
        if (!ids.length) return { session_id: sessionId, students: [] };

        const rows = await tx<RosterProtectionRow[]>`
          select
            roster.student_id::text as student_id,
            (roster.monthly_fee_snapshot is not null
              or roster.session_unit_value is not null) as has_financial_snapshot
          from public.session_students roster
          where roster.session_id = ${sessionId}::uuid
            and roster.student_id = any(${ids}::uuid[])
          order by roster.student_id
        `;
        if (rows.length !== ids.length) {
          throw codedError("STUDENT_NOT_IN_SESSION");
        }
        return { session_id: sessionId, students: rows };
      });
    },

    updateSessionRoster(
      sessionId: string,
      studentIds: string[],
      actorUserId: string,
    ): Promise<SessionRosterMutationResult> {
      return database.begin((tx) =>
        applyRoster(tx, {
          sessionId,
          actorUserId,
          operation: "update",
          requestedStudentIds: studentIds,
        })
      );
    },

    syncSessionRoster(
      sessionId: string,
      actorUserId: string,
    ): Promise<SessionRosterMutationResult> {
      return database.begin((tx) =>
        applyRoster(tx, {
          sessionId,
          actorUserId,
          operation: "sync",
        })
      );
    },
  };
}
