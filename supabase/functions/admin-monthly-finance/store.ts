import postgres from "npm:postgres@3.4.7";
import type { Sql, TransactionSql } from "npm:postgres@3.4.7";
import type { MonthlyFinanceInput, MonthlyFinanceResult } from "./types.ts";
import { getMonthlyFinanceCopyPolicy } from "./copy-policy.ts";

interface CodedError extends Error {
  code?: string;
  details?: unknown;
}

interface RateRow {
  id: string;
  class_id: string;
  student_id?: string;
  staff_id?: string;
  monthly_fee?: string | number;
  session_fee?: string | number;
  year?: number;
  month?: number;
}

interface DueRow {
  amount_due: string | number;
  amount_paid: string | number;
}

interface EntryRow {
  id: string;
  entry_type: string;
  [key: string]: unknown;
}

function codedError(code: string): CodedError {
  return Object.assign(new Error(code), { code });
}

function errorCode(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
    ? error.code
    : "INTERNAL_ERROR";
}

function batchItemError(error: unknown, itemType: string, rowKey: string): CodedError {
  const result = codedError("FINANCE_BATCH_ITEM_FAILED");
  result.details = { item_type: itemType, row_key: rowKey, reason_code: errorCode(error) };
  return result;
}

function sqlOnTransaction(tx: TransactionSql): Sql {
  const query = tx as unknown as (strings: TemplateStringsArray, ...values: unknown[]) => unknown;
  const adapter = ((strings: TemplateStringsArray, ...values: unknown[]) => query(strings, ...values)) as unknown as Sql;
  return Object.assign(adapter, {
    begin: async <T>(operation: (nested: TransactionSql) => Promise<T>) => operation(tx),
    json: tx.json.bind(tx),
  });
}

function databaseUrl(): string {
  const value = Deno.env.get("SUPABASE_DB_URL");
  if (!value) throw codedError("SUPABASE_DB_URL_MISSING");
  return value;
}

function monthParts(monthKey: string) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthKey);
  if (!match) throw codedError("INVALID_INPUT");
  return { year: Number(match[1]), month: Number(match[2]) };
}

function previousMonth(monthKey: string) {
  const { year, month } = monthParts(monthKey);
  const date = new Date(Date.UTC(year, month - 2, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

async function setActorContext(tx: TransactionSql, actorUserId: string) {
  await tx`
    select
      set_config('request.jwt.claim.sub', ${actorUserId}, true),
      set_config('request.jwt.claim.role', 'authenticated', true)
  `;
}

async function authorize(tx: TransactionSql, actorUserId: string) {
  await setActorContext(tx, actorUserId);
  const rows = await tx<{ allowed: boolean }[]>`
    select exists (
      select 1 from public.profiles
      where user_id = ${actorUserId}::uuid
        and status = 'ACTIVE'
        and role in ('ADMIN', 'ROOT_ADMIN')
    ) as allowed
  `;
  if (rows[0]?.allowed !== true) throw codedError("FORBIDDEN");
}

async function writeAudit(
  tx: TransactionSql,
  actorUserId: string,
  action: string,
  entityType: string,
  entityId: string | null,
  oldData: unknown,
  newData: unknown,
  reason: string,
) {
  const oldJson = oldData == null ? null : tx.json(oldData as Parameters<typeof tx.json>[0]);
  const newJson = newData == null ? null : tx.json(newData as Parameters<typeof tx.json>[0]);
  await tx`
    select public.write_audit(
      ${actorUserId}::uuid,
      ${action},
      ${entityType},
      ${entityId}::uuid,
      ${oldJson}::jsonb,
      ${newJson}::jsonb,
      ${reason}
    )
  `;
}

async function currentEntry(tx: TransactionSql, id: string): Promise<EntryRow | null> {
  const rows = await tx<{ entry: EntryRow }[]>`
    select to_jsonb(entry) as entry
    from public.monthly_finance_entries entry
    where entry.id = ${id}::uuid and entry.archived_at is null
    for update
  `;
  return rows[0]?.entry ?? null;
}

async function assertMonthlyMembership(
  tx: TransactionSql,
  classId: string,
  studentId: string,
  year: number,
  month: number,
) {
  const rows = await tx<{ id: string }[]>`
    select id from public.class_memberships
    where class_id = ${classId}::uuid
      and student_id = ${studentId}::uuid
      and start_date < ((make_date(${year}, ${month}, 1) + interval '1 month')::date)
      and coalesce(end_date, 'infinity'::date) >= make_date(${year}, ${month}, 1)
      and (status = 'ACTIVE' or end_date is not null)
    limit 1
    for key share
  `;
  if (!rows[0]) throw codedError("STUDENT_NOT_IN_CLASS_MONTH");
}

async function assertActiveStudent(tx: TransactionSql, studentId: string) {
  const rows = await tx<{ id: string }[]>`
    select id from public.students where id = ${studentId}::uuid and status = 'ACTIVE' for key share
  `;
  if (!rows[0]) throw codedError("STUDENT_NOT_ACTIVE");
}

function nextMonth(year: number, month: number) {
  const date = new Date(Date.UTC(year, month, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

async function assertMonthlyStaffAssignment(
  tx: TransactionSql,
  classId: string,
  staffId: string,
  year: number,
  month: number,
) {
  const rows = await tx<{ allowed: boolean }[]>`
    select exists (
      select 1
      from public.session_staff ss
      join public.sessions s on s.id = ss.session_id
      where s.class_id = ${classId}::uuid
        and ss.staff_id = ${staffId}::uuid
        and s.scheduled_start_at >= (make_date(${year}, ${month}, 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')
        and s.scheduled_start_at < ((make_date(${year}, ${month}, 1) + interval '1 month')::timestamp at time zone 'Asia/Ho_Chi_Minh')
      union all
      select 1
      from public.class_schedules cs
      join public.class_schedule_staff css on css.schedule_id = cs.id
      where cs.class_id = ${classId}::uuid
        and cs.status = 'ACTIVE'
        and css.staff_id = ${staffId}::uuid
    ) as allowed
  `;
  if (rows[0]?.allowed !== true) throw codedError("STAFF_NOT_ASSIGNED_TO_CLASS");
}

export function createMonthlyFinanceStore(sql: Sql = postgres(databaseUrl(), {
  max: 1,
  idle_timeout: 20,
  connect_timeout: 10,
  prepare: false,
})): {
  copyPreviousMonth(monthKey: string, actorUserId: string): Promise<MonthlyFinanceResult>;
  saveStudentRate(input: MonthlyFinanceInput, actorUserId: string): Promise<MonthlyFinanceResult>;
  saveClassTuitionRate(input: MonthlyFinanceInput, actorUserId: string): Promise<MonthlyFinanceResult>;
  saveStudentTuitionDiscount(input: MonthlyFinanceInput, actorUserId: string): Promise<MonthlyFinanceResult>;
  saveStudentTuitionAdjustment(input: MonthlyFinanceInput, actorUserId: string): Promise<MonthlyFinanceResult>;
  saveTuitionCollectionMode(input: MonthlyFinanceInput, actorUserId: string): Promise<MonthlyFinanceResult>;
  confirmPrepaidSchedule(input: MonthlyFinanceInput, actorUserId: string): Promise<MonthlyFinanceResult>;
  saveStaffRate(input: MonthlyFinanceInput, actorUserId: string): Promise<MonthlyFinanceResult>;
  applyBatch(input: MonthlyFinanceInput, actorUserId: string): Promise<MonthlyFinanceResult>;
  recordPayment(input: MonthlyFinanceInput, actorUserId: string): Promise<MonthlyFinanceResult>;
  createEntry(input: MonthlyFinanceInput, actorUserId: string): Promise<MonthlyFinanceResult>;
  updateEntry(input: MonthlyFinanceInput, actorUserId: string): Promise<MonthlyFinanceResult>;
  archiveEntry(input: MonthlyFinanceInput, actorUserId: string): Promise<MonthlyFinanceResult>;
} {
  return {
    async copyPreviousMonth(monthKey, actorUserId) {
      const target = monthParts(monthKey);
      const source = previousMonth(monthKey);
      const copyPolicy = getMonthlyFinanceCopyPolicy(monthKey);
      return await sql.begin(async (tx) => {
        await authorize(tx, actorUserId);
        let studentRows: { id: string }[] = [];
        let classTuitionRows: { id: string }[] = [];
        let discountRows: { id: string }[] = [];
        let collectionModeRows: { id: string }[] = [];
        if (copyPolicy.studentRates) {
          studentRows = await tx<{ id: string }[]>`
            insert into public.monthly_finance_student_rates(class_id, student_id, year, month, monthly_fee, created_by)
            select class_id, student_id, ${target.year}, ${target.month}, monthly_fee, ${actorUserId}::uuid
            from public.monthly_finance_student_rates
            where year = ${source.year} and month = ${source.month}
            on conflict (class_id, student_id, year, month) do nothing
            returning id
          `;
        } else if (copyPolicy.classTuitionRates && copyPolicy.studentDiscounts) {
          collectionModeRows = await tx<{ id: string }[]>`
            insert into public.monthly_finance_tuition_class_settings(class_id, year, month, collection_mode, created_by)
            select class_id, ${target.year}, ${target.month}, collection_mode, ${actorUserId}::uuid
            from public.monthly_finance_tuition_class_settings
            where year = ${source.year} and month = ${source.month}
            on conflict (class_id, year, month) do nothing
            returning id
          `;
          classTuitionRows = await tx<{ id: string }[]>`
            insert into public.monthly_finance_tuition_class_rates(class_id, year, month, session_fee, created_by)
            select class_id, ${target.year}, ${target.month}, session_fee, ${actorUserId}::uuid
            from public.monthly_finance_tuition_class_rates
            where year = ${source.year} and month = ${source.month}
            on conflict (class_id, year, month) do nothing
            returning id
          `;
          discountRows = await tx<{ id: string }[]>`
            insert into public.monthly_finance_tuition_student_discounts(class_id, student_id, year, month, discount_percent, created_by)
            select class_id, student_id, ${target.year}, ${target.month}, discount_percent, ${actorUserId}::uuid
            from public.monthly_finance_tuition_student_discounts
            where year = ${source.year} and month = ${source.month}
            on conflict (class_id, student_id, year, month) do nothing
            returning id
          `;
        }
        const staffRows = await tx<{ id: string }[]>`
          insert into public.monthly_finance_staff_rates(class_id, staff_id, year, month, session_fee, created_by)
          select class_id, staff_id, ${target.year}, ${target.month}, session_fee, ${actorUserId}::uuid
          from public.monthly_finance_staff_rates
          where year = ${source.year} and month = ${source.month}
          on conflict (class_id, staff_id, year, month) do nothing
          returning id
        `;
        await writeAudit(tx, actorUserId, "MONTHLY_FINANCE_COPY_PREVIOUS", "monthly_finance_month", null, null, {
          month_key: monthKey,
          copied_student_rates: studentRows.length,
          copied_class_tuition_rates: classTuitionRows.length,
          copied_student_discounts: discountRows.length,
          copied_collection_modes: collectionModeRows.length,
          copied_staff_rates: staffRows.length,
        }, "Admin copied finance rates from the previous month.");
        return {
          copied_student_rates: studentRows.length,
          copied_class_tuition_rates: classTuitionRows.length,
          copied_student_discounts: discountRows.length,
          copied_collection_modes: collectionModeRows.length,
          copied_staff_rates: staffRows.length,
        };
      });
    },

    async saveStudentRate(input, actorUserId) {
      const { year, month } = monthParts(input.month_key!);
      return await sql.begin(async (tx) => {
        await authorize(tx, actorUserId);
        await assertMonthlyMembership(tx, input.class_id!, input.student_id!, year, month);
        const before = await tx<{ row: Record<string, unknown> }[]>`
          select to_jsonb(rate) as row from public.monthly_finance_student_rates rate
          where class_id = ${input.class_id!}::uuid and student_id = ${input.student_id!}::uuid
            and year = ${year} and month = ${month} for update
        `;
        const rows = await tx<{ row: Record<string, unknown> }[]>`
          insert into public.monthly_finance_student_rates(class_id, student_id, year, month, monthly_fee, created_by)
          values (${input.class_id!}::uuid, ${input.student_id!}::uuid, ${year}, ${month}, ${input.monthly_fee!}, ${actorUserId}::uuid)
          on conflict (class_id, student_id, year, month) do update set monthly_fee = excluded.monthly_fee
          returning to_jsonb(monthly_finance_student_rates) as row
        `;
        const row = rows[0]?.row;
        if (!row) throw codedError("FINANCE_RATE_SAVE_FAILED");
        await writeAudit(tx, actorUserId, "MONTHLY_TUITION_RATE_SAVE", "monthly_finance_student_rates", String(row.id), before[0]?.row ?? null, row, "Admin saved monthly tuition rate.");
        return { saved: true };
      });
    },

    async saveClassTuitionRate(input, actorUserId) {
      const { year, month } = monthParts(input.month_key!);
      return await sql.begin(async (tx) => {
        await authorize(tx, actorUserId);
        const before = await tx<{ row: Record<string, unknown> }[]>`
          select to_jsonb(rate) as row from public.monthly_finance_tuition_class_rates rate
          where class_id = ${input.class_id!}::uuid and year = ${year} and month = ${month} for update
        `;
        const rows = await tx<{ row: Record<string, unknown> }[]>`
          insert into public.monthly_finance_tuition_class_rates(class_id, year, month, session_fee, created_by)
          values (${input.class_id!}::uuid, ${year}, ${month}, ${input.session_fee!}, ${actorUserId}::uuid)
          on conflict (class_id, year, month) do update set session_fee = excluded.session_fee
          returning to_jsonb(monthly_finance_tuition_class_rates) as row
        `;
        const row = rows[0]?.row;
        if (!row) throw codedError("FINANCE_RATE_SAVE_FAILED");
        await writeAudit(tx, actorUserId, "MONTHLY_CLASS_TUITION_RATE_SAVE", "monthly_finance_tuition_class_rates", String(row.id), before[0]?.row ?? null, row, "Admin saved class per-session tuition rate.");
        return { saved: true };
      });
    },

    async saveStudentTuitionDiscount(input, actorUserId) {
      const { year, month } = monthParts(input.month_key!);
      return await sql.begin(async (tx) => {
        await authorize(tx, actorUserId);
        await tx`
          select id from public.monthly_finance_tuition_class_rates
          where class_id = ${input.class_id!}::uuid and year = ${year} and month = ${month}
          for update
        `;
        const settingRows = await tx<{ collection_mode: string }[]>`
          select collection_mode from public.monthly_finance_tuition_class_settings
          where class_id = ${input.class_id!}::uuid and year = ${year} and month = ${month}
        `;
        const service = settingRows[0]?.collection_mode === "PREPAID" ? nextMonth(year, month) : { year, month };
        await assertMonthlyMembership(tx, input.class_id!, input.student_id!, service.year, service.month);
        await assertActiveStudent(tx, input.student_id!);
        const before = await tx<{ row: Record<string, unknown> }[]>`
          select to_jsonb(discount) as row from public.monthly_finance_tuition_student_discounts discount
          where class_id = ${input.class_id!}::uuid and student_id = ${input.student_id!}::uuid
            and year = ${year} and month = ${month} for update
        `;
        const rows = await tx<{ row: Record<string, unknown> }[]>`
          insert into public.monthly_finance_tuition_student_discounts(class_id, student_id, year, month, discount_percent, created_by)
          values (${input.class_id!}::uuid, ${input.student_id!}::uuid, ${year}, ${month}, ${input.discount_percent!}, ${actorUserId}::uuid)
          on conflict (class_id, student_id, year, month) do update set discount_percent = excluded.discount_percent
          returning to_jsonb(monthly_finance_tuition_student_discounts) as row
        `;
        const row = rows[0]?.row;
        if (!row) throw codedError("FINANCE_DISCOUNT_SAVE_FAILED");
        await writeAudit(tx, actorUserId, "MONTHLY_TUITION_DISCOUNT_SAVE", "monthly_finance_tuition_student_discounts", String(row.id), before[0]?.row ?? null, row, "Admin saved student tuition discount.");
        return { saved: true };
      });
    },

    async saveStudentTuitionAdjustment(input, actorUserId) {
      const { year, month } = monthParts(input.month_key!);
      return await sql.begin(async (tx) => {
        await authorize(tx, actorUserId);
        if (input.month_key! >= "2026-11") {
          await tx`
            select id from public.monthly_finance_tuition_class_rates
            where class_id = ${input.class_id!}::uuid and year = ${year} and month = ${month}
            for update
          `;
        } else {
          await tx`
            select id from public.monthly_finance_student_rates
            where class_id = ${input.class_id!}::uuid and student_id = ${input.student_id!}::uuid
              and year = ${year} and month = ${month}
            for update
          `;
        }
        const settingRows = input.month_key! >= "2026-11"
          ? await tx<{ collection_mode: string }[]>`
            select collection_mode from public.monthly_finance_tuition_class_settings
            where class_id = ${input.class_id!}::uuid and year = ${year} and month = ${month}
            for update
          `
          : [];
        const service = settingRows[0]?.collection_mode === "PREPAID" ? nextMonth(year, month) : { year, month };
        await assertMonthlyMembership(tx, input.class_id!, input.student_id!, service.year, service.month);
        await assertActiveStudent(tx, input.student_id!);

        const beforeRows = await tx<{ row: Record<string, unknown> }[]>`
          select to_jsonb(adjustment) as row from public.monthly_finance_tuition_student_adjustments adjustment
          where class_id = ${input.class_id!}::uuid and student_id = ${input.student_id!}::uuid
            and year = ${year} and month = ${month} for update
        `;
        const before = beforeRows[0]?.row ?? null;
        if (input.adjustment_amount === 0) {
          if (before) {
            await tx`
              delete from public.monthly_finance_tuition_student_adjustments
              where class_id = ${input.class_id!}::uuid and student_id = ${input.student_id!}::uuid
                and year = ${year} and month = ${month}
            `;
            await writeAudit(
              tx, actorUserId, "MONTHLY_TUITION_ADJUSTMENT_CLEAR",
              "monthly_finance_tuition_student_adjustments", String(before.id), before, null,
              "Admin cleared the student tuition adjustment.",
            );
          }
          return { saved: true };
        }

        const rows = await tx<{ row: Record<string, unknown> }[]>`
          insert into public.monthly_finance_tuition_student_adjustments(
            class_id, student_id, year, month, adjustment_amount, reason, created_by
          ) values (
            ${input.class_id!}::uuid, ${input.student_id!}::uuid, ${year}, ${month},
            ${input.adjustment_amount!}, ${input.reason!}, ${actorUserId}::uuid
          )
          on conflict (class_id, student_id, year, month) do update set
            adjustment_amount = excluded.adjustment_amount,
            reason = excluded.reason
          returning to_jsonb(monthly_finance_tuition_student_adjustments) as row
        `;
        const row = rows[0]?.row;
        if (!row) throw codedError("TUITION_ADJUSTMENT_SAVE_FAILED");
        await writeAudit(
          tx, actorUserId, "MONTHLY_TUITION_ADJUSTMENT_SAVE",
          "monthly_finance_tuition_student_adjustments", String(row.id), before, row,
          `Admin saved a student tuition adjustment: ${input.reason!}`,
        );
        return { saved: true };
      });
    },

    async saveTuitionCollectionMode(input, actorUserId) {
      const { year, month } = monthParts(input.month_key!);
      return await sql.begin(async (tx) => {
        await authorize(tx, actorUserId);
        await tx`
          select id from public.monthly_finance_tuition_class_rates
          where class_id = ${input.class_id!}::uuid and year = ${year} and month = ${month}
          for update
        `;
        const beforeRows = await tx<{ row: Record<string, unknown> }[]>`
          select to_jsonb(setting) as row from public.monthly_finance_tuition_class_settings setting
          where class_id = ${input.class_id!}::uuid and year = ${year} and month = ${month} for update
        `;
        const before = beforeRows[0]?.row ?? null;
        const previousMode = String(before?.collection_mode ?? "POSTPAID");
        if (previousMode !== input.collection_mode) {
          const paymentRows = await tx<{ exists: boolean }[]>`
            select exists (
              select 1
              from public.monthly_finance_entries entry
              join public.monthly_finance_tuition_class_rates rate on rate.id = entry.class_tuition_rate_id
              where rate.class_id = ${input.class_id!}::uuid and rate.year = ${year} and rate.month = ${month}
            ) as exists
          `;
          if (paymentRows[0]?.exists) throw codedError("TUITION_COLLECTION_MODE_LOCKED");
        }
        const rows = await tx<{ row: Record<string, unknown> }[]>`
          insert into public.monthly_finance_tuition_class_settings(class_id, year, month, collection_mode, created_by)
          values (${input.class_id!}::uuid, ${year}, ${month}, ${input.collection_mode!}, ${actorUserId}::uuid)
          on conflict (class_id, year, month) do update
            set collection_mode = excluded.collection_mode,
                schedule_confirmed_at = case when monthly_finance_tuition_class_settings.collection_mode is distinct from excluded.collection_mode then null else monthly_finance_tuition_class_settings.schedule_confirmed_at end,
                schedule_confirmed_by = case when monthly_finance_tuition_class_settings.collection_mode is distinct from excluded.collection_mode then null else monthly_finance_tuition_class_settings.schedule_confirmed_by end
          returning to_jsonb(monthly_finance_tuition_class_settings) as row
        `;
        const row = rows[0]?.row;
        if (!row) throw codedError("TUITION_COLLECTION_MODE_SAVE_FAILED");
        await writeAudit(tx, actorUserId, "MONTHLY_TUITION_COLLECTION_MODE_SAVE", "monthly_finance_tuition_class_settings", String(row.id), before, row, "Admin saved tuition collection mode.");
        return { saved: true };
      });
    },

    async confirmPrepaidSchedule(input, actorUserId) {
      const { year, month } = monthParts(input.month_key!);
      return await sql.begin(async (tx) => {
        await authorize(tx, actorUserId);
        const beforeRows = await tx<{ row: Record<string, unknown> }[]>`
          select to_jsonb(setting) as row from public.monthly_finance_tuition_class_settings setting
          where class_id = ${input.class_id!}::uuid and year = ${year} and month = ${month} for update
        `;
        const before = beforeRows[0]?.row;
        if (before?.collection_mode !== "PREPAID") throw codedError("TUITION_MODE_NOT_PREPAID");
        const rows = await tx<{ row: Record<string, unknown> }[]>`
          update public.monthly_finance_tuition_class_settings
          set schedule_confirmed_at = now(), schedule_confirmed_by = ${actorUserId}::uuid
          where class_id = ${input.class_id!}::uuid and year = ${year} and month = ${month}
          returning to_jsonb(monthly_finance_tuition_class_settings) as row
        `;
        const row = rows[0]?.row;
        if (!row) throw codedError("TUITION_SCHEDULE_CONFIRM_FAILED");
        await writeAudit(tx, actorUserId, "MONTHLY_TUITION_SCHEDULE_CONFIRM", "monthly_finance_tuition_class_settings", String(row.id), before, row, "Admin confirmed prepaid tuition schedule.");
        return { saved: true };
      });
    },

    async saveStaffRate(input, actorUserId) {
      const { year, month } = monthParts(input.month_key!);
      return await sql.begin(async (tx) => {
        await authorize(tx, actorUserId);
        await assertMonthlyStaffAssignment(tx, input.class_id!, input.staff_id!, year, month);
        const before = await tx<{ row: Record<string, unknown> }[]>`
          select to_jsonb(rate) as row from public.monthly_finance_staff_rates rate
          where class_id = ${input.class_id!}::uuid and staff_id = ${input.staff_id!}::uuid
            and year = ${year} and month = ${month} for update
        `;
        const rows = await tx<{ row: Record<string, unknown> }[]>`
          insert into public.monthly_finance_staff_rates(class_id, staff_id, year, month, session_fee, created_by)
          values (${input.class_id!}::uuid, ${input.staff_id!}::uuid, ${year}, ${month}, ${input.session_fee!}, ${actorUserId}::uuid)
          on conflict (class_id, staff_id, year, month) do update set session_fee = excluded.session_fee
          returning to_jsonb(monthly_finance_staff_rates) as row
        `;
        const row = rows[0]?.row;
        if (!row) throw codedError("FINANCE_RATE_SAVE_FAILED");
        await writeAudit(tx, actorUserId, "MONTHLY_STAFF_RATE_SAVE", "monthly_finance_staff_rates", String(row.id), before[0]?.row ?? null, row, "Admin saved monthly staff session rate.");
        return { saved: true };
      });
    },

    async applyBatch(input, actorUserId) {
      const { year, month } = monthParts(input.month_key!);
      return await sql.begin(async (tx) => {
        await authorize(tx, actorUserId);
        const transactionStore = createMonthlyFinanceStore(sqlOnTransaction(tx));
        const execute = async (itemType: string, rowKey: string, action: () => Promise<unknown>) => {
          try {
            await action();
          } catch (error) {
            throw batchItemError(error, itemType, rowKey);
          }
        };

        let savedSettings = 0;
        for (const row of input.student_rates ?? []) {
          await execute("student_rate", `${row.class_id}:${row.student_id}`, () => transactionStore.saveStudentRate({
            operation: "save_student_rate", month_key: input.month_key, ...row,
          }, actorUserId));
          savedSettings += 1;
        }
        for (const row of input.class_tuition_rates ?? []) {
          await execute("class_tuition_rate", row.class_id, () => transactionStore.saveClassTuitionRate({
            operation: "save_class_tuition_rate", month_key: input.month_key, ...row,
          }, actorUserId));
          savedSettings += 1;
        }
        for (const row of input.collection_modes ?? []) {
          await execute("collection_mode", row.class_id, () => transactionStore.saveTuitionCollectionMode({
            operation: "save_tuition_collection_mode", month_key: input.month_key, ...row,
          }, actorUserId));
          savedSettings += 1;
        }
        for (const row of input.student_discounts ?? []) {
          await execute("student_discount", `${row.class_id}:${row.student_id}`, () => transactionStore.saveStudentTuitionDiscount({
            operation: "save_student_tuition_discount", month_key: input.month_key, ...row,
          }, actorUserId));
          savedSettings += 1;
        }
        for (const row of input.student_tuition_adjustments ?? []) {
          await execute("student_tuition_adjustment", `${row.class_id}:${row.student_id}`, () => transactionStore.saveStudentTuitionAdjustment({
            operation: "save_student_tuition_adjustment", month_key: input.month_key, ...row,
          }, actorUserId));
          savedSettings += 1;
        }
        for (const row of input.staff_rates ?? []) {
          await execute("staff_rate", `${row.class_id}:${row.staff_id}`, () => transactionStore.saveStaffRate({
            operation: "save_staff_rate", month_key: input.month_key, ...row,
          }, actorUserId));
          savedSettings += 1;
        }

        let paymentTotal = 0;
        for (const row of input.payments ?? []) {
          const rowKey = input.scope === "STAFF"
            ? `${row.class_id}:${row.staff_id}`
            : `${row.class_id}:${row.student_id}`;
          await execute(input.scope === "STAFF" ? "staff_payment" : "tuition_payment", rowKey, async () => {
            let targetId: string | undefined;
            let paymentInput: MonthlyFinanceInput;
            if (input.scope === "STAFF") {
              const rows = await tx<RateRow[]>`
                select id from public.monthly_finance_staff_rates
                where class_id = ${row.class_id}::uuid and staff_id = ${row.staff_id!}::uuid
                  and year = ${year} and month = ${month} for update
              `;
              targetId = rows[0]?.id;
              if (!targetId) throw codedError("STAFF_RATE_NOT_FOUND");
              paymentInput = {
                operation: "record_payment", target_type: "STAFF", target_id: targetId,
                amount: row.amount, transaction_date: input.transaction_date, payment_method: input.payment_method,
              };
            } else if (input.month_key! < "2026-11") {
              const rows = await tx<RateRow[]>`
                select id from public.monthly_finance_student_rates
                where class_id = ${row.class_id}::uuid and student_id = ${row.student_id!}::uuid
                  and year = ${year} and month = ${month} for update
              `;
              targetId = rows[0]?.id;
              if (!targetId) throw codedError("TUITION_RATE_NOT_FOUND");
              paymentInput = {
                operation: "record_payment", target_type: "TUITION", tuition_model: "MONTHLY",
                target_id: targetId, amount: row.amount,
                transaction_date: input.transaction_date, payment_method: input.payment_method,
              };
            } else {
              const rows = await tx<RateRow[]>`
                select id from public.monthly_finance_tuition_class_rates
                where class_id = ${row.class_id}::uuid and year = ${year} and month = ${month} for update
              `;
              targetId = rows[0]?.id;
              if (!targetId) throw codedError("TUITION_RATE_NOT_FOUND");
              paymentInput = {
                operation: "record_payment", target_type: "TUITION", tuition_model: "CLASS_SESSION",
                target_id: targetId, student_id: row.student_id, amount: row.amount,
                transaction_date: input.transaction_date, payment_method: input.payment_method,
              };
            }
            await transactionStore.recordPayment(paymentInput, actorUserId);
            paymentTotal += row.amount;
          });
        }

        return {
          saved: true,
          saved_settings: savedSettings,
          saved_payments: input.payments?.length ?? 0,
          payment_total: paymentTotal,
        };
      });
    },

    async recordPayment(input, actorUserId) {
      return await sql.begin(async (tx) => {
        await authorize(tx, actorUserId);
        const type = input.target_type!;
        let rate: RateRow | undefined;
        let due: DueRow | undefined;
        if (type === "TUITION") {
          if (input.tuition_model === "CLASS_SESSION") {
            const rateRows = await tx<RateRow[]>`
              select id, class_id, year, month, session_fee from public.monthly_finance_tuition_class_rates
              where id = ${input.target_id!}::uuid for update
            `;
            rate = rateRows[0];
            if (!rate) throw codedError("TUITION_RATE_NOT_FOUND");
            const year = Number(rate.year);
            const month = Number(rate.month);
            const settingRows = await tx<{ collection_mode: string; schedule_confirmed_at: string | null }[]>`
              select collection_mode, schedule_confirmed_at
              from public.monthly_finance_tuition_class_settings
              where class_id = ${rate.class_id}::uuid and year = ${year} and month = ${month}
            `;
            const collectionMode = settingRows[0]?.collection_mode ?? "POSTPAID";
            const prepaid = collectionMode === "PREPAID";
            const service = prepaid ? nextMonth(year, month) : { year, month };
            await assertMonthlyMembership(tx, rate.class_id, input.student_id!, service.year, service.month);
            await assertActiveStudent(tx, input.student_id!);
            const lockedSettingRows = await tx<{ schedule_confirmed_at: string | null }[]>`
              select schedule_confirmed_at
              from public.monthly_finance_tuition_class_settings
              where class_id = ${rate.class_id}::uuid and year = ${year} and month = ${month}
              for update
            `;
            if (prepaid && !lockedSettingRows[0]?.schedule_confirmed_at) throw codedError("PREPAID_SCHEDULE_NOT_CONFIRMED");
            const discountRows = await tx<{ discount_percent: number }[]>`
              select discount_percent from public.monthly_finance_tuition_student_discounts
              where class_id = ${rate.class_id}::uuid and student_id = ${input.student_id!}::uuid
                and year = ${year} and month = ${month} for update
            `;
            const discountPercent = Number(discountRows[0]?.discount_percent ?? 0);
            const adjustmentRows = await tx<{ adjustment_amount: string | number }[]>`
              select adjustment_amount from public.monthly_finance_tuition_student_adjustments
              where class_id = ${rate.class_id}::uuid and student_id = ${input.student_id!}::uuid
                and year = ${year} and month = ${month} for update
            `;
            const adjustmentAmount = Number(adjustmentRows[0]?.adjustment_amount ?? 0);
            const dueRows = await tx<DueRow[]>`
              with service_sessions as (
                select s.id, (s.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh')::date as business_date
                from public.sessions s
                where s.class_id = ${rate.class_id}::uuid
                  and s.status <> 'CANCELLED'
                  and (${prepaid}::boolean or s.status = 'COMPLETED')
                  and s.scheduled_start_at >= (make_date(${service.year}, ${service.month}, 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')
                  and s.scheduled_start_at < ((make_date(${service.year}, ${service.month}, 1) + interval '1 month')::timestamp at time zone 'Asia/Ho_Chi_Minh')
                  and exists (
                    select 1 from public.session_students roster
                    where roster.session_id = s.id and roster.student_id = ${input.student_id!}::uuid
                  )
                  and not exists (
                    select 1 from public.student_attendances attendance
                    where attendance.session_id = s.id
                      and attendance.student_id = ${input.student_id!}::uuid
                      and attendance.status in ('ABSENT', 'EXCUSED')
                  )
                  and exists (
                    select 1 from public.class_memberships membership
                    where membership.class_id = ${rate.class_id}::uuid
                      and membership.student_id = ${input.student_id!}::uuid
                      and membership.start_date <= (s.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh')::date
                      and coalesce(membership.end_date, 'infinity'::date) >= (s.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh')::date
                      and (membership.status = 'ACTIVE' or membership.end_date is not null)
                  )
              ), makeup as (
                select count(distinct s.id)::numeric as non_billable_count
                from public.sessions s
                join public.session_students roster on roster.session_id = s.id and roster.student_id = ${input.student_id!}::uuid
                join public.student_attendances attendance on attendance.session_id = s.id
                  and attendance.student_id = roster.student_id
                  and attendance.status in ('ABSENT', 'EXCUSED')
                where ${prepaid}::boolean
                  and s.class_id = ${rate.class_id}::uuid
                  and s.status = 'COMPLETED'
                  and s.scheduled_start_at >= (make_date(${year}, ${month}, 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')
                  and s.scheduled_start_at < ((make_date(${year}, ${month}, 1) + interval '1 month')::timestamp at time zone 'Asia/Ho_Chi_Minh')
                  and exists (
                    select 1 from public.class_memberships membership
                    where membership.class_id = ${rate.class_id}::uuid
                      and membership.student_id = ${input.student_id!}::uuid
                      and membership.start_date <= (s.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh')::date
                      and coalesce(membership.end_date, 'infinity'::date) >= (s.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh')::date
                      and (membership.status = 'ACTIVE' or membership.end_date is not null)
                  )
              ), counts as (
                select count(distinct id)::numeric as eligible from service_sessions
              ), paid as (
                select coalesce(sum(amount), 0)::bigint as amount_paid
                from public.monthly_finance_entries
                where class_tuition_rate_id = ${rate.id}::uuid
                  and student_id = ${input.student_id!}::uuid and archived_at is null
              )
              select greatest(0::numeric, round(${Number(rate.session_fee)}::numeric
                * greatest(0, counts.eligible - least(counts.eligible, makeup.non_billable_count))
                * (100 - ${discountPercent}) / 100) + ${adjustmentAmount}::numeric)::bigint as amount_due,
                paid.amount_paid
              from counts cross join makeup cross join paid
            `;
            due = dueRows[0];
          } else {
            const rateRows = await tx<RateRow[]>`
              select id, class_id, student_id, year, month, monthly_fee from public.monthly_finance_student_rates
              where id = ${input.target_id!}::uuid for update
            `;
            rate = rateRows[0];
            if (!rate) throw codedError("TUITION_RATE_NOT_FOUND");
            const adjustmentRows = await tx<{ adjustment_amount: string | number }[]>`
              select adjustment_amount from public.monthly_finance_tuition_student_adjustments
              where class_id = ${rate.class_id}::uuid and student_id = ${rate.student_id!}::uuid
                and year = ${Number(rate.year)} and month = ${Number(rate.month)} for update
            `;
            const adjustmentAmount = Number(adjustmentRows[0]?.adjustment_amount ?? 0);
            const dueRows = await tx<DueRow[]>`
              with month_sessions as (
                select s.id, (s.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh')::date as business_date
                from public.sessions s
                where s.class_id = ${rate.class_id}::uuid
                  and s.status <> 'CANCELLED'
                  and s.scheduled_start_at >= (make_date((select year from public.monthly_finance_student_rates where id = ${rate.id}::uuid), (select month from public.monthly_finance_student_rates where id = ${rate.id}::uuid), 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')
                  and s.scheduled_start_at < ((make_date((select year from public.monthly_finance_student_rates where id = ${rate.id}::uuid), (select month from public.monthly_finance_student_rates where id = ${rate.id}::uuid), 1) + interval '1 month')::timestamp at time zone 'Asia/Ho_Chi_Minh')
              ), counts as (
                select count(*)::numeric as total,
                  count(*) filter (where exists (
                    select 1 from public.session_students roster
                    where roster.session_id = month_sessions.id and roster.student_id = ${rate.student_id!}::uuid
                  ) and not exists (
                    select 1 from public.student_attendances attendance
                    where attendance.session_id = month_sessions.id
                      and attendance.student_id = ${rate.student_id!}::uuid
                      and attendance.status in ('ABSENT', 'EXCUSED')
                  ) and exists (
                    select 1 from public.class_memberships membership
                    where membership.class_id = ${rate.class_id}::uuid
                      and membership.student_id = ${rate.student_id!}::uuid
                      and membership.start_date <= month_sessions.business_date
                      and coalesce(membership.end_date, 'infinity'::date) >= month_sessions.business_date
                      and (membership.status = 'ACTIVE' or membership.end_date is not null)
                  ))::numeric as eligible
                from month_sessions
              ), paid as (
                select coalesce(sum(amount), 0)::bigint as amount_paid
                from public.monthly_finance_entries
                where student_rate_id = ${rate.id}::uuid and archived_at is null
              )
              select greatest(0::numeric, (case when counts.total = 0 then 0::numeric
                else round(${Number(rate.monthly_fee)}::numeric * counts.eligible / counts.total) end)
                + ${adjustmentAmount}::numeric)::bigint as amount_due,
                paid.amount_paid
              from counts cross join paid
            `;
            due = dueRows[0];
          }
        } else {
          const rateRows = await tx<RateRow[]>`
            select id, class_id, staff_id, session_fee from public.monthly_finance_staff_rates
            where id = ${input.target_id!}::uuid for update
          `;
          rate = rateRows[0];
          if (!rate) throw codedError("STAFF_RATE_NOT_FOUND");
          const dueRows = await tx<DueRow[]>`
            with earned as (
              select count(distinct s.id)::numeric as session_count
              from public.sessions s
              join public.session_staff ss on ss.session_id = s.id and ss.staff_id = ${rate.staff_id!}::uuid
              where s.class_id = ${rate.class_id}::uuid
                and s.status = 'COMPLETED'
                and s.scheduled_start_at >= (make_date((select year from public.monthly_finance_staff_rates where id = ${rate.id}::uuid), (select month from public.monthly_finance_staff_rates where id = ${rate.id}::uuid), 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')
                and s.scheduled_start_at < ((make_date((select year from public.monthly_finance_staff_rates where id = ${rate.id}::uuid), (select month from public.monthly_finance_staff_rates where id = ${rate.id}::uuid), 1) + interval '1 month')::timestamp at time zone 'Asia/Ho_Chi_Minh')
            ), paid as (
              select coalesce(sum(amount), 0)::bigint as amount_paid
              from public.monthly_finance_entries
              where staff_rate_id = ${rate.id}::uuid and archived_at is null
            )
            select (earned.session_count * ${Number(rate.session_fee)}::numeric)::bigint as amount_due,
              paid.amount_paid from earned cross join paid
          `;
          due = dueRows[0];
        }

        const amountDue = Number(due?.amount_due ?? 0);
        const amountPaid = Number(due?.amount_paid ?? 0);
        const outstanding = Math.max(0, amountDue - amountPaid);
        if (outstanding <= 0) throw codedError("NO_OUTSTANDING_BALANCE");
        if (input.amount! > outstanding) throw codedError("PAYMENT_EXCEEDS_BALANCE");

        const isTuition = type === "TUITION";
        const isClassSessionTuition = isTuition && input.tuition_model === "CLASS_SESSION";
        const result = await tx<{ id: string }[]>`
          insert into public.monthly_finance_entries(
            direction, entry_type, category, amount, transaction_date, payment_method,
            description, class_id, student_id, staff_id, student_rate_id, class_tuition_rate_id, staff_rate_id, created_by
          )
          values (
            ${isTuition ? "INCOME" : "EXPENSE"}::public.transaction_direction,
            ${isTuition ? "TUITION_PAYMENT" : "STAFF_PAYMENT"},
            ${isTuition ? "Học phí" : "Lương buổi"},
            ${input.amount!}, ${input.transaction_date!}::date, ${input.payment_method!}::public.payment_method,
            ${isClassSessionTuition ? "Thu học phí theo buổi" : isTuition ? "Thu học phí tháng" : "Trả lương buổi tháng"},
            ${rate.class_id}::uuid, ${isTuition ? (isClassSessionTuition ? input.student_id! : rate.student_id!) : null}::uuid,
            ${isTuition ? null : rate.staff_id!}::uuid,
            ${isTuition && !isClassSessionTuition ? rate.id : null}::uuid,
            ${isClassSessionTuition ? rate.id : null}::uuid,
            ${isTuition ? null : rate.id}::uuid, ${actorUserId}::uuid
          ) returning id
        `;
        const entryId = result[0]?.id;
        if (!entryId) throw codedError("PAYMENT_SAVE_FAILED");
        await writeAudit(tx, actorUserId, "MONTHLY_FINANCE_PAYMENT", "monthly_finance_entries", entryId, null, {
          id: entryId,
          direction: isTuition ? "INCOME" : "EXPENSE",
          amount: input.amount,
          target_type: type,
          target_id: input.target_id,
          tuition_model: isTuition ? input.tuition_model ?? "MONTHLY" : null,
          student_id: isClassSessionTuition ? input.student_id : null,
        }, "Admin recorded a partial monthly finance payment.");
        return { entry_id: entryId, saved: true };
      });
    },

    async createEntry(input, actorUserId) {
      return await sql.begin(async (tx) => {
        await authorize(tx, actorUserId);
        const rows = await tx<{ id: string }[]>`
          insert into public.monthly_finance_entries(
            direction, entry_type, category, amount, transaction_date, payment_method,
            description, class_id, staff_id, created_by
          ) values (
            ${input.direction!}::public.transaction_direction, 'MANUAL', ${input.category!}, ${input.amount!},
            ${input.transaction_date!}::date, ${input.payment_method ?? null}::public.payment_method,
            ${input.description ?? null}, ${input.class_id ?? null}::uuid, ${input.staff_id ?? null}::uuid,
            ${actorUserId}::uuid
          ) returning id
        `;
        const id = rows[0]?.id;
        if (!id) throw codedError("FINANCE_ENTRY_SAVE_FAILED");
        await writeAudit(tx, actorUserId, "MONTHLY_FINANCE_ENTRY_CREATE", "monthly_finance_entries", id, null, input, "Admin created a manual finance entry.");
        return { entry_id: id, saved: true };
      });
    },

    async updateEntry(input, actorUserId) {
      return await sql.begin(async (tx) => {
        await authorize(tx, actorUserId);
        const before = await currentEntry(tx, input.id!);
        if (!before) throw codedError("FINANCE_ENTRY_NOT_FOUND");
        if (before.entry_type !== "MANUAL") throw codedError("AUTO_FINANCE_ENTRY_IMMUTABLE");
        const rows = await tx<{ row: Record<string, unknown> }[]>`
          update public.monthly_finance_entries set
            direction = ${input.direction!}::public.transaction_direction,
            category = ${input.category!}, amount = ${input.amount!},
            transaction_date = ${input.transaction_date!}::date,
            payment_method = ${input.payment_method ?? null}::public.payment_method,
            description = ${input.description ?? null}, class_id = ${input.class_id ?? null}::uuid,
            staff_id = ${input.staff_id ?? null}::uuid, updated_by = ${actorUserId}::uuid
          where id = ${input.id!}::uuid and entry_type = 'MANUAL' and archived_at is null
          returning to_jsonb(monthly_finance_entries) as row
        `;
        const row = rows[0]?.row;
        if (!row) throw codedError("FINANCE_ENTRY_NOT_FOUND");
        await writeAudit(tx, actorUserId, "MONTHLY_FINANCE_ENTRY_UPDATE", "monthly_finance_entries", input.id!, before, row, "Admin updated a manual finance entry.");
        return { entry_id: input.id!, saved: true };
      });
    },

    async archiveEntry(input, actorUserId) {
      return await sql.begin(async (tx) => {
        await authorize(tx, actorUserId);
        const before = await currentEntry(tx, input.id!);
        if (!before) throw codedError("FINANCE_ENTRY_NOT_FOUND");
        const rows = await tx<{ row: Record<string, unknown> }[]>`
          update public.monthly_finance_entries set archived_at = now(), archived_by = ${actorUserId}::uuid,
            updated_by = ${actorUserId}::uuid
          where id = ${input.id!}::uuid and archived_at is null
          returning to_jsonb(monthly_finance_entries) as row
        `;
        const row = rows[0]?.row;
        if (!row) throw codedError("FINANCE_ENTRY_NOT_FOUND");
        await writeAudit(tx, actorUserId, "MONTHLY_FINANCE_ENTRY_ARCHIVE", "monthly_finance_entries", input.id!, before, row, input.reason!);
        return { entry_id: input.id!, saved: true };
      });
    },
  };
}
