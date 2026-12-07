import { handleOptions } from "../_shared/cors.ts";
import { fail, fromError, ok } from "../_shared/response.ts";
import type {
  FinanceDirection,
  MonthlyFinanceCaller,
  MonthlyFinanceInput,
  MonthlyFinanceResult,
  PaymentMethod,
} from "./types.ts";

interface CodedError extends Error {
  code?: string;
}

export interface MonthlyFinanceStore {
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
}

export interface MonthlyFinanceDependencies {
  getCaller(req: Request): Promise<MonthlyFinanceCaller>;
  getStore(): MonthlyFinanceStore;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PAYMENT_METHODS: PaymentMethod[] = ["CASH", "BANK_TRANSFER", "OTHER"];
const DIRECTIONS: FinanceDirection[] = ["INCOME", "EXPENSE"];
const SESSION_TUITION_START_MONTH = "2026-11";
const TUITION_COLLECTION_MODES = ["POSTPAID", "PREPAID"] as const;
const MAX_BATCH_OPERATIONS = 500;

function codedError(code: string): CodedError {
  return Object.assign(new Error(code), { code });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireUuid(value: unknown): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) throw codedError("INVALID_INPUT");
  return value;
}

function requireMonth(value: unknown): string {
  if (typeof value !== "string" || !MONTH_PATTERN.test(value)) throw codedError("INVALID_INPUT");
  return value;
}

function requireSessionTuitionMonth(value: unknown): string {
  const monthKey = requireMonth(value);
  if (monthKey < SESSION_TUITION_START_MONTH) throw codedError("INVALID_INPUT");
  return monthKey;
}

function requireDiscountPercent(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 100) {
    throw codedError("INVALID_INPUT");
  }
  return value;
}

function requireAmount(value: unknown, allowZero = false): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < (allowZero ? 0 : 1)) {
    throw codedError("INVALID_INPUT");
  }
  return value;
}

function requireSignedAmount(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw codedError("INVALID_INPUT");
  return value;
}

function requireDate(value: unknown): string {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) throw codedError("INVALID_INPUT");
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw codedError("INVALID_INPUT");
  return value;
}

function optionalText(value: unknown, max: number, required = false): string | null {
  if (value === null || value === undefined) {
    if (required) throw codedError("INVALID_INPUT");
    return null;
  }
  if (typeof value !== "string") throw codedError("INVALID_INPUT");
  const normalized = value.trim();
  if ((required && !normalized) || normalized.length > max) throw codedError("INVALID_INPUT");
  return normalized || null;
}

function parsePaymentMethod(value: unknown, required: boolean): PaymentMethod | null {
  if (value === null || value === undefined || value === "") {
    if (required) throw codedError("INVALID_INPUT");
    return null;
  }
  if (typeof value !== "string" || !PAYMENT_METHODS.includes(value as PaymentMethod)) throw codedError("INVALID_INPUT");
  return value as PaymentMethod;
}

function parseDirection(value: unknown): FinanceDirection {
  if (typeof value !== "string" || !DIRECTIONS.includes(value as FinanceDirection)) throw codedError("INVALID_INPUT");
  return value as FinanceDirection;
}

function batchRows<T>(value: unknown, parse: (row: unknown) => T): T[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_BATCH_OPERATIONS) throw codedError("INVALID_INPUT");
  return value.map(parse);
}

function assertUniqueBatchRows<T>(rows: readonly T[], key: (row: T) => string) {
  const seen = new Set<string>();
  for (const row of rows) {
    const value = key(row);
    if (seen.has(value)) throw codedError("INVALID_INPUT");
    seen.add(value);
  }
}

function requireBatchObject(value: unknown): Record<string, unknown> {
  if (!isObject(value)) throw codedError("INVALID_INPUT");
  return value;
}

function requireInput(value: unknown): MonthlyFinanceInput {
  if (!isObject(value) || typeof value.operation !== "string") throw codedError("INVALID_INPUT");
  return value as unknown as MonthlyFinanceInput;
}

function normalizeOperation(input: MonthlyFinanceInput): MonthlyFinanceInput {
  switch (input.operation) {
    case "copy_previous_month":
      return { operation: input.operation, month_key: requireMonth(input.month_key) };
    case "save_student_rate":
      return {
        operation: input.operation,
        month_key: requireMonth(input.month_key),
        class_id: requireUuid(input.class_id),
        student_id: requireUuid(input.student_id),
        monthly_fee: requireAmount(input.monthly_fee, true),
      };
    case "save_class_tuition_rate":
      return {
        operation: input.operation,
        month_key: requireSessionTuitionMonth(input.month_key),
        class_id: requireUuid(input.class_id),
        session_fee: requireAmount(input.session_fee, true),
      };
    case "save_student_tuition_discount":
      return {
        operation: input.operation,
        month_key: requireSessionTuitionMonth(input.month_key),
        class_id: requireUuid(input.class_id),
        student_id: requireUuid(input.student_id),
        discount_percent: requireDiscountPercent(input.discount_percent),
      };
    case "save_student_tuition_adjustment": {
      const adjustmentAmount = requireSignedAmount(input.adjustment_amount);
      return {
        operation: input.operation,
        month_key: requireMonth(input.month_key),
        class_id: requireUuid(input.class_id),
        student_id: requireUuid(input.student_id),
        adjustment_amount: adjustmentAmount,
        reason: optionalText(input.reason, 500, adjustmentAmount !== 0) ?? "",
      };
    }
    case "save_tuition_collection_mode":
      if (typeof input.collection_mode !== "string"
        || !TUITION_COLLECTION_MODES.includes(input.collection_mode as typeof TUITION_COLLECTION_MODES[number])) {
        throw codedError("INVALID_INPUT");
      }
      return {
        operation: input.operation,
        month_key: requireSessionTuitionMonth(input.month_key),
        class_id: requireUuid(input.class_id),
        collection_mode: input.collection_mode as "POSTPAID" | "PREPAID",
      };
    case "confirm_prepaid_schedule":
      return {
        operation: input.operation,
        month_key: requireSessionTuitionMonth(input.month_key),
        class_id: requireUuid(input.class_id),
      };
    case "save_staff_rate":
      return {
        operation: input.operation,
        month_key: requireMonth(input.month_key),
        class_id: requireUuid(input.class_id),
        staff_id: requireUuid(input.staff_id),
        session_fee: requireAmount(input.session_fee, true),
      };
    case "apply_batch": {
      const monthKey = requireMonth(input.month_key);
      if (input.scope !== "TUITION" && input.scope !== "STAFF") throw codedError("INVALID_INPUT");
      const studentRates = batchRows(input.student_rates, (value) => {
        const row = requireBatchObject(value);
        return {
          class_id: requireUuid(row.class_id),
          student_id: requireUuid(row.student_id),
          monthly_fee: requireAmount(row.monthly_fee, true),
        };
      });
      const classTuitionRates = batchRows(input.class_tuition_rates, (value) => {
        const row = requireBatchObject(value);
        return { class_id: requireUuid(row.class_id), session_fee: requireAmount(row.session_fee, true) };
      });
      const studentDiscounts = batchRows(input.student_discounts, (value) => {
        const row = requireBatchObject(value);
        return {
          class_id: requireUuid(row.class_id),
          student_id: requireUuid(row.student_id),
          discount_percent: requireDiscountPercent(row.discount_percent),
        };
      });
      const studentTuitionAdjustments = batchRows(input.student_tuition_adjustments, (value) => {
        const row = requireBatchObject(value);
        const adjustmentAmount = requireSignedAmount(row.adjustment_amount);
        return {
          class_id: requireUuid(row.class_id),
          student_id: requireUuid(row.student_id),
          adjustment_amount: adjustmentAmount,
          reason: optionalText(row.reason, 500, adjustmentAmount !== 0) ?? "",
        };
      });
      const collectionModes = batchRows(input.collection_modes, (value) => {
        const row = requireBatchObject(value);
        if (typeof row.collection_mode !== "string"
          || !TUITION_COLLECTION_MODES.includes(row.collection_mode as typeof TUITION_COLLECTION_MODES[number])) {
          throw codedError("INVALID_INPUT");
        }
        return {
          class_id: requireUuid(row.class_id),
          collection_mode: row.collection_mode as "POSTPAID" | "PREPAID",
        };
      });
      const staffRates = batchRows(input.staff_rates, (value) => {
        const row = requireBatchObject(value);
        return {
          class_id: requireUuid(row.class_id),
          staff_id: requireUuid(row.staff_id),
          session_fee: requireAmount(row.session_fee, true),
        };
      });
      const payments = batchRows(input.payments, (value) => {
        const row = requireBatchObject(value);
        return {
          class_id: requireUuid(row.class_id),
          student_id: row.student_id === undefined ? undefined : requireUuid(row.student_id),
          staff_id: row.staff_id === undefined ? undefined : requireUuid(row.staff_id),
          amount: requireAmount(row.amount),
        };
      });
      const operationCount = studentRates.length + classTuitionRates.length + studentDiscounts.length
        + studentTuitionAdjustments.length + collectionModes.length + staffRates.length + payments.length;
      if (operationCount < 1 || operationCount > MAX_BATCH_OPERATIONS) throw codedError("INVALID_INPUT");

      if (input.scope === "STAFF") {
        if (studentRates.length || classTuitionRates.length || studentDiscounts.length || studentTuitionAdjustments.length || collectionModes.length
          || payments.some((row) => !row.staff_id || row.student_id !== undefined)) throw codedError("INVALID_INPUT");
      } else if (monthKey < SESSION_TUITION_START_MONTH) {
        if (classTuitionRates.length || studentDiscounts.length || collectionModes.length || staffRates.length
          || payments.some((row) => !row.student_id || row.staff_id !== undefined)) throw codedError("INVALID_INPUT");
      } else if (studentRates.length || staffRates.length || payments.some((row) => !row.student_id || row.staff_id !== undefined)) {
        throw codedError("INVALID_INPUT");
      }

      assertUniqueBatchRows(studentRates, (row) => `${row.class_id}:${row.student_id}`);
      assertUniqueBatchRows(classTuitionRates, (row) => row.class_id);
      assertUniqueBatchRows(studentDiscounts, (row) => `${row.class_id}:${row.student_id}`);
      assertUniqueBatchRows(studentTuitionAdjustments, (row) => `${row.class_id}:${row.student_id}`);
      assertUniqueBatchRows(collectionModes, (row) => row.class_id);
      assertUniqueBatchRows(staffRates, (row) => `${row.class_id}:${row.staff_id}`);
      assertUniqueBatchRows(payments, (row) => input.scope === "STAFF"
        ? `${row.class_id}:${row.staff_id}`
        : `${row.class_id}:${row.student_id}`);

      const transactionDate = payments.length ? requireDate(input.transaction_date) : undefined;
      const paymentMethod = payments.length ? parsePaymentMethod(input.payment_method, true) : undefined;
      return {
        operation: input.operation,
        scope: input.scope,
        month_key: monthKey,
        student_rates: studentRates,
        class_tuition_rates: classTuitionRates,
        student_discounts: studentDiscounts,
        student_tuition_adjustments: studentTuitionAdjustments,
        collection_modes: collectionModes,
        staff_rates: staffRates,
        payments,
        transaction_date: transactionDate,
        payment_method: paymentMethod,
      };
    }
    case "record_payment":
      if (input.target_type !== "TUITION" && input.target_type !== "STAFF") throw codedError("INVALID_INPUT");
      if (input.target_type === "STAFF") {
        if (input.tuition_model !== undefined || input.student_id !== undefined) throw codedError("INVALID_INPUT");
        return {
          operation: input.operation,
          target_type: input.target_type,
          target_id: requireUuid(input.target_id),
          amount: requireAmount(input.amount),
          transaction_date: requireDate(input.transaction_date),
          payment_method: parsePaymentMethod(input.payment_method, true),
        };
      }
      {
        const tuitionModel = input.tuition_model ?? "MONTHLY";
        if (tuitionModel !== "MONTHLY" && tuitionModel !== "CLASS_SESSION") throw codedError("INVALID_INPUT");
        const studentId = tuitionModel === "CLASS_SESSION" ? requireUuid(input.student_id) : undefined;
        if (tuitionModel === "MONTHLY" && input.student_id !== undefined) throw codedError("INVALID_INPUT");
        return {
          operation: input.operation,
          target_type: input.target_type,
          target_id: requireUuid(input.target_id),
          tuition_model: tuitionModel,
          student_id: studentId,
          amount: requireAmount(input.amount),
          transaction_date: requireDate(input.transaction_date),
          payment_method: parsePaymentMethod(input.payment_method, true),
        };
      }
    case "create_entry":
      return {
        operation: input.operation,
        direction: parseDirection(input.direction),
        category: optionalText(input.category, 80, true) ?? "",
        amount: requireAmount(input.amount),
        transaction_date: requireDate(input.transaction_date),
        payment_method: parsePaymentMethod(input.payment_method, false),
        description: optionalText(input.description, 1000),
        class_id: input.class_id ? requireUuid(input.class_id) : undefined,
        staff_id: input.staff_id ? requireUuid(input.staff_id) : undefined,
      };
    case "update_entry":
      return {
        operation: input.operation,
        id: requireUuid(input.id),
        direction: parseDirection(input.direction),
        category: optionalText(input.category, 80, true) ?? "",
        amount: requireAmount(input.amount),
        transaction_date: requireDate(input.transaction_date),
        payment_method: parsePaymentMethod(input.payment_method, false),
        description: optionalText(input.description, 1000),
        class_id: input.class_id ? requireUuid(input.class_id) : undefined,
        staff_id: input.staff_id ? requireUuid(input.staff_id) : undefined,
      };
    case "archive_entry":
      return {
        operation: input.operation,
        id: requireUuid(input.id),
        reason: optionalText(input.reason, 500, true) ?? "",
      };
    default:
      throw codedError("INVALID_INPUT");
  }
}

export function createMonthlyFinanceHandler(dependencies: MonthlyFinanceDependencies) {
  return async (req: Request): Promise<Response> => {
    const options = handleOptions(req);
    if (options) return options;
    if (req.method !== "POST") return fail("METHOD_NOT_ALLOWED", "Chỉ hỗ trợ POST.", 405);

    let caller: MonthlyFinanceCaller;
    try {
      caller = await dependencies.getCaller(req);
    } catch (error) {
      return fromError(error, undefined, { stage: "auth" });
    }
    if (caller.profile.status !== "ACTIVE" || !["ADMIN", "ROOT_ADMIN"].includes(caller.profile.role)) {
      return fail("FORBIDDEN", "Chỉ Admin mới được quản lý tổng kết tài chính.", 403);
    }

    let input: MonthlyFinanceInput;
    try {
      input = normalizeOperation(requireInput(await req.json()));
    } catch (error) {
      if ((error as CodedError)?.code === "INVALID_INPUT") return fail("INVALID_INPUT", "Dữ liệu yêu cầu không hợp lệ.", 400);
      return fail("INVALID_INPUT", "Dữ liệu yêu cầu không hợp lệ.", 400);
    }

    try {
      const store = dependencies.getStore();
      let result: MonthlyFinanceResult;
      switch (input.operation) {
        case "copy_previous_month":
          result = await store.copyPreviousMonth(input.month_key!, caller.user.id);
          break;
        case "save_student_rate":
          result = await store.saveStudentRate(input, caller.user.id);
          break;
        case "save_class_tuition_rate":
          result = await store.saveClassTuitionRate(input, caller.user.id);
          break;
        case "save_student_tuition_discount":
          result = await store.saveStudentTuitionDiscount(input, caller.user.id);
          break;
        case "save_student_tuition_adjustment":
          result = await store.saveStudentTuitionAdjustment(input, caller.user.id);
          break;
        case "save_tuition_collection_mode":
          result = await store.saveTuitionCollectionMode(input, caller.user.id);
          break;
        case "confirm_prepaid_schedule":
          result = await store.confirmPrepaidSchedule(input, caller.user.id);
          break;
        case "save_staff_rate":
          result = await store.saveStaffRate(input, caller.user.id);
          break;
        case "apply_batch":
          result = await store.applyBatch(input, caller.user.id);
          break;
        case "record_payment":
          result = await store.recordPayment(input, caller.user.id);
          break;
        case "create_entry":
          result = await store.createEntry(input, caller.user.id);
          break;
        case "update_entry":
          result = await store.updateEntry(input, caller.user.id);
          break;
        case "archive_entry":
          result = await store.archiveEntry(input, caller.user.id);
          break;
      }
      return ok(result!);
    } catch (error) {
      return fromError(error, undefined, { stage: "monthly_finance", role: caller.profile.role });
    }
  };
}
