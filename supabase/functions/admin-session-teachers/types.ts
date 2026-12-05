export interface TeacherDecisionInput {
  staff_id: string;
  eligible: boolean;
}

export interface UpdateAssignmentInput {
  operation: "update_assignment";
  session_id: string;
  staff_ids: string[];
}

export interface UpdateTimesheetsInput {
  operation: "update_timesheets";
  session_id: string;
  teacher_decisions: TeacherDecisionInput[];
}

export interface UpdateTimesheetDecisionInput {
  operation: "update_timesheet_decision";
  session_id: string;
  staff_id: string;
  eligible: boolean;
}

export interface ReadEligibilityInput {
  operation: "read_eligibility";
  session_ids: string[];
}

export type SessionTeachersInput =
  | UpdateAssignmentInput
  | UpdateTimesheetsInput
  | UpdateTimesheetDecisionInput
  | ReadEligibilityInput;

export interface AssignmentUpdateResult {
  session_id: string;
  staff_ids: string[];
  attendance_finalized: boolean;
  timesheets_revoked: number;
  timesheets_rejected: number;
  timesheets_pending_created: number;
}

export interface TimesheetUpdateResult {
  session_id: string;
  status: "COMPLETED";
  timesheets_approved: number;
  teachers_not_eligible: number;
}

export interface TimesheetDecisionUpdateResult {
  session_id: string;
  staff_id: string;
  status: "COMPLETED";
  eligible: boolean;
  timesheet_status: "PENDING" | "APPROVED" | "REJECTED" | "REVOKED" | null;
}

export interface EligibilityRow {
  session_id: string;
  staff_id: string;
  timesheet_eligible: boolean | null;
}

export interface SessionTeachersCaller {
  user: { id: string };
  profile: { role: string; status: string };
}
