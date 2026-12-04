import type { Sql, TransactionSql } from "npm:postgres@3.4.7";
import { createSessionRosterStore } from "./store.ts";

const QA_ADMIN = "f0640000-0000-0000-0000-000000000001";
const QA_SESSION = "f0640000-0000-0000-0000-000000000201";
const QA_ACTIVE = "f0640000-0000-0000-0000-000000000301";
const QA_STALE = "f0640000-0000-0000-0000-000000000302";

interface RosterRow {
  student_id: string;
  assessment_snapshot: Record<string, unknown> | null;
  monthly_fee_snapshot: number | null;
  session_unit_value: number | null;
  has_attendance: boolean;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function fakeDatabase(options: {
  status?: string;
  startsInFuture?: boolean;
  classManage?: boolean;
  eligibleIds?: string[];
  roster?: RosterRow[];
  conflictStudentId?: string;
  failAudit?: boolean;
} = {}) {
  const initial = {
    status: options.status ?? "SCHEDULED",
    startsInFuture: options.startsInFuture ?? true,
    eligibleIds: options.eligibleIds ?? [QA_ACTIVE, QA_ACTIVE],
    roster: options.roster ?? [{
      student_id: QA_STALE,
      assessment_snapshot: { homework_score: 8 },
      monthly_fee_snapshot: 50000,
      session_unit_value: 10000,
      has_attendance: true,
    }],
    attendances:
      options.roster?.filter((row) => row.has_attendance).map((row) =>
        row.student_id
      ) ?? [QA_STALE],
    audits: [] as Array<{ action: string; oldData: unknown; newData: unknown }>,
    deletionOrder: [] as string[],
    committed: 0,
    rolledBack: 0,
  };
  const state = structuredClone(initial);
  const database = {
    begin: async <T>(
      callback: (tx: TransactionSql) => Promise<T>,
    ): Promise<T> => {
      const working = structuredClone(state);
      const tx = Object.assign(
        async (parts: TemplateStringsArray, ...values: unknown[]) => {
          const query = parts.join(" ").replace(/\s+/g, " ").trim()
            .toLowerCase();
          if (query.includes("set_config('request.jwt.claim.sub'")) return [];
          if (query.includes("as is_admin")) {
            return [{
              is_admin: true,
              class_manage: options.classManage !== false,
            }];
          }
          if (
            query.startsWith("select pg_advisory_xact_lock") ||
            query.startsWith("lock table public.class_memberships")
          ) return [];
          if (
            query.startsWith(
              "select id, status, scheduled_start_at > clock_timestamp() as is_future",
            )
          ) {
            if (working.status === "MISSING") return [];
            return [{
              id: QA_SESSION,
              status: working.status,
              is_future: working.startsInFuture,
            }];
          }
          if (
            query.startsWith("select id, class_id, status, scheduled_start_at")
          ) {
            if (working.status === "MISSING") return [];
            return [{
              id: QA_SESSION,
              class_id: "f0640000-0000-0000-0000-000000000101",
              status: working.status,
              scheduled_start_at: "2030-01-20T10:00:00+07:00",
              scheduled_end_at: "2030-01-20T11:00:00+07:00",
              room: "QA-Room",
            }];
          }
          if (query.includes("clock_timestamp() as can_change_roster")) {
            return [{
              can_change_roster: working.status === "SCHEDULED" &&
                working.startsInFuture,
            }];
          }
          if (query.includes("from public.class_memberships membership")) {
            assert(
              query.includes("membership.status = 'active'"),
              "membership eligibility must require ACTIVE status",
            );
            assert(
              query.includes("student.status = 'active'"),
              "student eligibility must require ACTIVE status",
            );
            assert(
              query.includes("membership.start_date <=") &&
                query.includes("membership.end_date"),
              "membership must be effective on the session date",
            );
            return working.eligibleIds.map((student_id) => ({ student_id }));
          }
          if (
            query.includes("from public.session_students roster") &&
            query.includes("as has_financial_snapshot")
          ) {
            const studentIds = values[1] as string[];
            return working.roster
              .filter((row) => studentIds.includes(row.student_id))
              .sort((left, right) => left.student_id.localeCompare(right.student_id))
              .map((row) => ({
                student_id: row.student_id,
                has_financial_snapshot: row.monthly_fee_snapshot !== null ||
                  row.session_unit_value !== null,
              }));
          }
          if (
            query.includes("from public.session_students roster") &&
            query.includes("for update of roster")
          ) {
            return structuredClone(working.roster);
          }
          if (query.includes("session_schedule_conflict_reason")) {
            const studentId = String(values.at(-1));
            return [{
              reason: studentId === options.conflictStudentId
                ? "SCHEDULE_CONFLICT"
                : null,
            }];
          }
          if (query.startsWith("delete from public.student_attendances")) {
            working.deletionOrder.push("attendance");
            const ids = values.at(-1) as string[];
            const deleted = working.attendances.filter((id) =>
              ids.includes(id)
            );
            working.attendances = working.attendances.filter((id) =>
              !ids.includes(id)
            );
            return deleted.map((student_id, index) => ({
              id: `qa-attendance-${index}`,
              student_id,
            }));
          }
          if (query.startsWith("delete from public.session_students")) {
            working.deletionOrder.push("roster");
            const ids = values.at(-1) as string[];
            const deleted = working.roster.filter((row) =>
              ids.includes(row.student_id)
            );
            working.roster = working.roster.filter((row) =>
              !ids.includes(row.student_id)
            );
            return deleted.map((row) => ({ student_id: row.student_id }));
          }
          if (query.startsWith("insert into public.session_students")) {
            const ids = values.at(-1) as string[];
            const added = ids.filter((id) =>
              !working.roster.some((row) => row.student_id === id)
            );
            working.roster.push(...added.map((student_id) => ({
              student_id,
              assessment_snapshot: {},
              monthly_fee_snapshot: null,
              session_unit_value: null,
              has_attendance: false,
            })));
            return added.map((student_id) => ({ student_id }));
          }
          if (
            query.startsWith(
              "select student_id::text as student_id from public.session_students",
            )
          ) {
            return working.roster.map((row) => ({ student_id: row.student_id }))
              .sort((a, b) => a.student_id.localeCompare(b.student_id));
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
          throw new Error(`Unhandled SQL in QA fake: ${query}`);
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

Deno.test("sync exactly reconciles active class members and deletes stale attendance before roster rows", async () => {
  const fake = fakeDatabase();
  const store = createSessionRosterStore(fake.database);
  const result = await store.syncSessionRoster(QA_SESSION, QA_ADMIN);

  assert(
    result.added === 1 && result.removed === 1 && result.student_count === 1,
    "sync should exactly match current active membership",
  );
  assert(
    result.removed_attendances === 1 && result.removed_snapshots === 1,
    "sync should report linked records removed",
  );
  assert(
    fake.state.roster.length === 1 &&
      fake.state.roster[0].student_id === QA_ACTIVE,
    "only the eligible member should remain",
  );
  assert(
    fake.state.deletionOrder.join(",") === "attendance,roster",
    "attendance must be deleted before its restricted roster foreign key",
  );
  assert(
    fake.state.audits[0]?.action === "SESSION_ROSTER_SYNC",
    "roster synchronization should be audited",
  );
  assert(
    fake.state.committed === 1 && fake.state.rolledBack === 0,
    "sync should commit atomically",
  );
});

Deno.test("is idempotent when the session already has the exact active membership roster", async () => {
  const fake = fakeDatabase({
    eligibleIds: [QA_ACTIVE, QA_ACTIVE],
    roster: [{
      student_id: QA_ACTIVE,
      assessment_snapshot: {},
      monthly_fee_snapshot: null,
      session_unit_value: null,
      has_attendance: false,
    }],
  });
  const result = await createSessionRosterStore(fake.database)
    .syncSessionRoster(QA_SESSION, QA_ADMIN);

  assert(
    result.added === 0 && result.removed === 0 && result.student_count === 1,
    "repeat sync should leave the exact roster unchanged",
  );
  assert(
    fake.state.audits.length === 0,
    "no-op sync should not write a change audit",
  );
});

Deno.test("returns only financial snapshot presence for requested future roster students", async () => {
  const fake = fakeDatabase({
    roster: [
      {
        student_id: QA_STALE,
        assessment_snapshot: {},
        monthly_fee_snapshot: 50000,
        session_unit_value: 10000,
        has_attendance: false,
      },
      {
        student_id: QA_ACTIVE,
        assessment_snapshot: {},
        monthly_fee_snapshot: null,
        session_unit_value: null,
        has_attendance: false,
      },
    ],
  });
  const result = await createSessionRosterStore(fake.database)
    .readSessionRosterProtection(QA_SESSION, [QA_STALE, QA_ACTIVE], QA_ADMIN);

  assert(result.session_id === QA_SESSION, "protection result should identify its session");
  assert(
    result.students.map((row) => row.has_financial_snapshot).join(",") ===
      "false,true",
    "rows should expose only whether a financial snapshot exists",
  );
  assert(
    result.students.every((row) => !("monthly_fee_snapshot" in row) && !("session_unit_value" in row)),
    "snapshot amounts must not be returned",
  );
  assert(
    fake.state.roster.length === 2 && fake.state.audits.length === 0,
    "a protection read must not mutate roster data or write an audit",
  );
});

Deno.test("rejects a session that is no longer scheduled before changing any data", async () => {
  const fake = fakeDatabase({ status: "COMPLETED" });
  let code = "";
  try {
    await createSessionRosterStore(fake.database).syncSessionRoster(
      QA_SESSION,
      QA_ADMIN,
    );
  } catch (error) {
    code = (error as { code?: string }).code ?? "";
  }
  assert(
    code === "SESSION_ROSTER_CHANGE_NOT_ALLOWED",
    "non-scheduled sessions should be rejected",
  );
  assert(
    fake.state.roster.length === 1 && fake.state.attendances.length === 1,
    "rejected changes must leave roster and attendance intact",
  );
  assert(
    fake.state.committed === 0 && fake.state.rolledBack === 1,
    "rejected changes must roll back",
  );
});

Deno.test("rejects financial snapshot reads without class-management permission", async () => {
  const fake = fakeDatabase({ classManage: false });
  let code = "";
  try {
    await createSessionRosterStore(fake.database)
      .readSessionRosterProtection(QA_SESSION, [QA_STALE], QA_ADMIN);
  } catch (error) {
    code = (error as { code?: string }).code ?? "";
  }

  assert(code === "FORBIDDEN", "class-management permission is required");
  assert(
    fake.state.roster.length === 1 && fake.state.rolledBack === 1,
    "forbidden reads must not return snapshot metadata",
  );
});

Deno.test("rejects financial snapshot reads outside the future scheduled window", async () => {
  const fake = fakeDatabase({ status: "IN_PROGRESS" });
  let code = "";
  try {
    await createSessionRosterStore(fake.database)
      .readSessionRosterProtection(QA_SESSION, [QA_STALE], QA_ADMIN);
  } catch (error) {
    code = (error as { code?: string }).code ?? "";
  }

  assert(
    code === "SESSION_ROSTER_CHANGE_NOT_ALLOWED",
    "protection reads should be limited to future scheduled sessions",
  );
});

Deno.test("rejects a session at or after its scheduled start time", async () => {
  const fake = fakeDatabase({ startsInFuture: false });
  let code = "";
  try {
    await createSessionRosterStore(fake.database).updateSessionRoster(
      QA_SESSION,
      [],
      QA_ADMIN,
    );
  } catch (error) {
    code = (error as { code?: string }).code ?? "";
  }
  assert(
    code === "SESSION_ROSTER_CHANGE_NOT_ALLOWED",
    "the start-time boundary should be exclusive",
  );
  assert(
    fake.state.roster.length === 1 && fake.state.attendances.length === 1,
    "past-start changes must not delete data",
  );
});

Deno.test("manual roster edits preserve rows with existing learning or finance history", async () => {
  const fake = fakeDatabase({
    eligibleIds: [],
    roster: [{
      student_id: QA_STALE,
      assessment_snapshot: { homework_score: 8 },
      monthly_fee_snapshot: 50000,
      session_unit_value: 10000,
      has_attendance: true,
    }],
  });
  const result = await createSessionRosterStore(fake.database)
    .updateSessionRoster(QA_SESSION, [], QA_ADMIN);

  assert(
    result.retained_with_history === 1 && result.removed === 0,
    "manual edit should retain protected rows as before",
  );
  assert(
    fake.state.roster.length === 1 && fake.state.attendances.length === 1,
    "manual edits must preserve protected learning history",
  );
});

Deno.test("rolls back roster and attendance deletion when a schedule conflict occurs", async () => {
  const fake = fakeDatabase({ conflictStudentId: QA_ACTIVE });
  let failed = false;
  try {
    await createSessionRosterStore(fake.database).syncSessionRoster(
      QA_SESSION,
      QA_ADMIN,
    );
  } catch {
    failed = true;
  }
  assert(failed, "a conflicting addition should reject the sync");
  assert(
    fake.state.roster.length === 1 && fake.state.attendances.length === 1,
    "conflict must preserve original roster and attendance",
  );
  assert(
    fake.state.committed === 0 && fake.state.rolledBack === 1,
    "conflict must roll back the transaction",
  );
});

Deno.test("rolls back data changes when audit writing fails", async () => {
  const fake = fakeDatabase({ failAudit: true });
  let failed = false;
  try {
    await createSessionRosterStore(fake.database).syncSessionRoster(
      QA_SESSION,
      QA_ADMIN,
    );
  } catch {
    failed = true;
  }
  assert(failed, "audit failure should reject the sync");
  assert(
    fake.state.roster.length === 1 && fake.state.attendances.length === 1,
    "audit failure must preserve previous data",
  );
  assert(
    fake.state.committed === 0 && fake.state.rolledBack === 1,
    "audit failure must roll back the transaction",
  );
});

Deno.test("requires Admin class-management permission before loading roster data", async () => {
  const fake = fakeDatabase({ classManage: false });
  let code = "";
  try {
    await createSessionRosterStore(fake.database).syncSessionRoster(
      QA_SESSION,
      QA_ADMIN,
    );
  } catch (error) {
    code = (error as { code?: string }).code ?? "";
  }
  assert(code === "FORBIDDEN", "class management permission is required");
  assert(
    fake.state.roster.length === 1 && fake.state.attendances.length === 1,
    "forbidden sync must not alter data",
  );
});
