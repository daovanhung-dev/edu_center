export interface SessionRosterCaller {
  user: { id: string };
  profile: { role: string; status: string };
}

export interface UpdateSessionRosterInput {
  operation: "update";
  session_id: string;
  student_ids: string[];
}

export interface SyncSessionRosterInput {
  operation: "sync";
  session_id: string;
}

export interface ReadSessionRosterProtectionInput {
  operation: "read_protection";
  session_id: string;
  student_ids: string[];
}

export type SessionRosterInput =
  | UpdateSessionRosterInput
  | SyncSessionRosterInput
  | ReadSessionRosterProtectionInput;

export interface SessionRosterProtectionRow {
  student_id: string;
  has_financial_snapshot: boolean;
}

export interface SessionRosterProtectionResult {
  session_id: string;
  students: SessionRosterProtectionRow[];
}

export interface SessionRosterMutationResult {
  session_id: string;
  added: number;
  removed: number;
  retained_with_history: number;
  removed_attendances: number;
  removed_snapshots: number;
  student_count: number;
}
