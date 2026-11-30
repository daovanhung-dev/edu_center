export type FinanceDirection = "INCOME" | "EXPENSE";
export type PaymentMethod = "CASH" | "BANK_TRANSFER" | "OTHER";

export interface MonthlyFinanceInput {
  operation:
    | "copy_previous_month"
    | "save_student_rate"
    | "save_staff_rate"
    | "record_payment"
    | "create_entry"
    | "update_entry"
    | "archive_entry";
  month_key?: string;
  class_id?: string;
  student_id?: string;
  staff_id?: string;
  monthly_fee?: number;
  session_fee?: number;
  target_type?: "TUITION" | "STAFF";
  target_id?: string;
  amount?: number;
  transaction_date?: string;
  payment_method?: PaymentMethod | null;
  direction?: FinanceDirection;
  category?: string;
  description?: string | null;
  id?: string;
  reason?: string;
}

export interface MonthlyFinanceResult {
  copied_student_rates?: number;
  copied_staff_rates?: number;
  entry_id?: string;
  saved?: boolean;
}

export interface MonthlyFinanceCaller {
  user: { id: string };
  profile: { role: string; status?: string };
}
