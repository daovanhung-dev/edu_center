import postgres from "npm:postgres@3.4.7";
import type { Sql, TransactionSql } from "npm:postgres@3.4.7";

export interface CodedError extends Error {
  code?: string;
}

export function timesheetError(code: string): CodedError {
  const error = new Error(code) as CodedError;
  error.code = code;
  return error;
}

export function createTimesheetDatabase(): Sql {
  const value = Deno.env.get("SUPABASE_DB_URL");
  if (!value) throw timesheetError("SUPABASE_DB_URL_MISSING");
  return postgres(value, {
    max: 1,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
  });
}

export async function setActorContext(tx: TransactionSql, actorUserId: string) {
  await tx`
    select
      set_config('request.jwt.claim.sub', ${actorUserId}, true),
      set_config('request.jwt.claim.role', 'authenticated', true)
  `;
}

export async function assertTimesheetApprovalPermission(
  tx: TransactionSql,
  actorUserId: string,
): Promise<void> {
  await setActorContext(tx, actorUserId);
  const rows = await tx<Array<{
    is_admin: boolean;
    can_approve: boolean;
  }>>`
    select
      exists (
        select 1 from public.profiles p
        where p.user_id = ${actorUserId}::uuid
          and p.status = 'ACTIVE'
          and p.role in ('ADMIN', 'ROOT_ADMIN')
      ) as is_admin,
      public.actor_has_permission(${actorUserId}::uuid, 'TIMESHEET_APPROVE') as can_approve
  `;
  if (!rows[0]?.is_admin || !rows[0]?.can_approve) {
    throw timesheetError("FORBIDDEN");
  }
}

export async function writeAudit(
  tx: TransactionSql,
  actorUserId: string,
  action: string,
  entityType: string,
  entityId: string,
  oldData: unknown,
  newData: unknown,
  reason?: string | null,
) {
  await tx`
    select public.write_audit(
      ${actorUserId}::uuid,
      ${action},
      ${entityType},
      ${entityId}::uuid,
      ${tx.json(oldData as Parameters<typeof tx.json>[0])}::jsonb,
      ${tx.json(newData as Parameters<typeof tx.json>[0])}::jsonb,
      ${reason ?? null}
    )
  `;
}

export function writeTimesheetAudit(
  tx: TransactionSql,
  actorUserId: string,
  action: string,
  entityId: string,
  oldData: unknown,
  newData: unknown,
  reason?: string | null,
) {
  return writeAudit(tx, actorUserId, action, "timesheets", entityId, oldData, newData, reason);
}

export function monthRange(monthKey: string): { start: string; end: string } {
  const [yearText, monthText] = monthKey.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const utcOffsetMilliseconds = 7 * 60 * 60 * 1000;
  const start = Date.UTC(year, month - 1, 1) - utcOffsetMilliseconds;
  const end = Date.UTC(year, month, 1) - utcOffsetMilliseconds;
  return {
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
  };
}

