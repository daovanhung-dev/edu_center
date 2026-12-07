export type FinanceDirection = "INCOME" | "EXPENSE";
export type PaymentMethod = "CASH" | "BANK_TRANSFER" | "OTHER";
export type MonthlyFinanceBatchScope = "TUITION" | "STAFF";

export interface MonthlyFinanceBatchPayment {
  class_id: string;
  student_id?: string;
  staff_id?: string;
  amount: number;
}

export interface MonthlyFinanceInput {
  operation:
    | "copy_previous_month"
    | "save_student_rate"
    | "save_class_tuition_rate"
    | "save_student_tuition_discount"
    | "save_student_tuition_adjustment"
    | "save_tuition_collection_mode"
    | "confirm_prepaid_schedule"
    | "save_staff_rate"
    | "apply_batch"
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
  discount_percent?: number;
  adjustment_amount?: number;
  collection_mode?: "POSTPAID" | "PREPAID";
  target_type?: "TUITION" | "STAFF";
  target_id?: string;
  tuition_model?: "MONTHLY" | "CLASS_SESSION";
  amount?: number;
  transaction_date?: string;
  payment_method?: PaymentMethod | null;
  direction?: FinanceDirection;
  category?: string;
  description?: string | null;
  id?: string;
  reason?: string;
  scope?: MonthlyFinanceBatchScope;
  student_rates?: Array<{ class_id: string; student_id: string; monthly_fee: number }>;
  class_tuition_rates?: Array<{ class_id: string; session_fee: number }>;
  student_discounts?: Array<{ class_id: string; student_id: string; discount_percent: number }>;
  student_tuition_adjustments?: Array<{ class_id: string; student_id: string; adjustment_amount: number; reason: string }>;
  collection_modes?: Array<{ class_id: string; collection_mode: "POSTPAID" | "PREPAID" }>;
  staff_rates?: Array<{ class_id: string; staff_id: string; session_fee: number }>;
  payments?: MonthlyFinanceBatchPayment[];
}

export interface MonthlyFinanceResult {
  copied_student_rates?: number;
  copied_class_tuition_rates?: number;
  copied_student_discounts?: number;
  copied_collection_modes?: number;
  copied_staff_rates?: number;
  saved_settings?: number;
  saved_payments?: number;
  payment_total?: number;
  entry_id?: string;
  saved?: boolean;
}

export interface MonthlyFinanceCaller {
  user: { id: string };
  profile: { role: string; status?: string };
}
