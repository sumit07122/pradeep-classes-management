// src/services/financeService.ts
// Financial ledger, expense tracking, and teacher payroll service
import { getSupabase, isSupabaseConfigured } from "../lib/supabase";
import { sanitizeCsvCell } from "../utils/sanitize";
import { getLocalIsoDate } from "../utils/dateHelpers";
import { invalidateFinanceCache } from "../utils/queryCache";
import { requireInstituteId, getActiveInstituteId } from "../utils/tenantContext";
import { validateStorageObjectPath } from "../utils/securityValidation";
import { validateDocumentBinarySignature } from "../utils/documentValidation";
import type {
  FinancialDashboardSummary,
  InstituteIncome,
  InstituteExpense,
  TeacherSalaryConfig,
  TeacherPayroll,
  CreateExpensePayload,
  CreateIncomePayload,
  DisbursePayrollPayload,
  RecentFeePaymentRow,
} from "../types/finance";

let mockClient: any = null;

export function setSupabaseClient(client: any) {
  mockClient = client;
}

function getClient(): any {
  return mockClient || getSupabase();
}

async function resolveFinanceInstituteId(client: any): Promise<string> {
  return requireInstituteId(client, {
    allowMockFallback: Boolean(mockClient || !isSupabaseConfigured),
  });
}

/**
 * Fetch high-level aggregated financial dashboard summary
 */
export async function getFinancialDashboard(
  startDate?: string,
  endDate?: string
): Promise<FinancialDashboardSummary> {
  const supabase = getClient();
  const { data, error } = await supabase.rpc(
    "get_institute_financial_dashboard",
    {
      p_start_date: startDate || null,
      p_end_date: endDate || null,
    }
  );

  if (error) {
    console.error("Error fetching financial dashboard RPC:", error);
    throw new Error(error.message || "Failed to load financial dashboard");
  }

  return (
    data || {
      total_fees_billed: 0,
      total_fees_collected: 0,
      outstanding_dues: 0,
      total_other_income: 0,
      total_expenses: 0,
      total_teacher_salaries_paid: 0,
      net_operating_surplus: 0,
      expenses_by_category: [],
      incomes_by_method: [],
      monthly_trends: [],
    }
  );
}

/**
 * Fetch direct institute incomes (books, registration fees, other income)
 */
export async function getIncomes(filters?: { startDate?: string; endDate?: string }): Promise<InstituteIncome[]> {
  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  let query = supabase
    .from("institute_incomes")
    .select("*")
    .eq("institute_id", instituteId)
    .order("income_date", { ascending: false });

  if (filters?.startDate) {
    query = query.gte("income_date", filters.startDate);
  }
  if (filters?.endDate) {
    query = query.lte("income_date", filters.endDate);
  }

  const { data, error } = await query;

  if (error) {
    console.error("Error fetching institute incomes:", error);
    throw error;
  }
  return (data as InstituteIncome[]) || [];
}

/**
 * Create a new direct institute income record
 */
export async function createIncome(
  payload: CreateIncomePayload
): Promise<InstituteIncome> {
  const amt = Number(payload.amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new Error("Income amount must be greater than ₹0.");
  }
  if (!payload.description?.trim()) {
    throw new Error("Income description is required.");
  }
  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from("institute_incomes")
    .insert([
      {
        ...payload,
        amount: amt,
        description: payload.description.trim(),
        institute_id: instituteId,
        recorded_by: user?.id || null,
      },
    ])
    .select()
    .single();

  if (error) {
    console.error("Error creating institute income:", error);
    throw error;
  }
  invalidateFinanceCache();
  return data as InstituteIncome;
}

/**
 * Reverse an income transaction with audit reason
 */
export async function reverseIncome(id: string, reason: string): Promise<void> {
  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    throw new Error("A formal reversal reason is required.");
  }
  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  let q: any = supabase
    .from("institute_incomes")
    .update({
      status: "reversed",
      reversal_reason: cleanReason,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (typeof q.eq === "function") {
    q = q.eq("institute_id", instituteId);
  }
  const { error } = await q;

  if (error) {
    console.error("Error reversing income:", error);
    throw error;
  }
  invalidateFinanceCache();
}

/**
 * Update an existing direct institute income record
 */
export async function updateIncome(
  id: string,
  payload: Partial<CreateIncomePayload>
): Promise<InstituteIncome> {
  const normalizedPayload: Partial<CreateIncomePayload> = { ...payload };
  if (payload.amount !== undefined) {
    const amt = Number(payload.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new Error("Income amount must be greater than ₹0.");
    }
    normalizedPayload.amount = amt;
  }
  if (payload.description !== undefined) {
    if (!payload.description.trim()) {
      throw new Error("Income description is required.");
    }
    normalizedPayload.description = payload.description.trim();
  }
  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  let q: any = supabase
    .from("institute_incomes")
    .update({
      ...normalizedPayload,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (typeof q.eq === "function") {
    q = q.eq("institute_id", instituteId);
  }
  const { data, error } = await q.select().single();

  if (error) {
    console.error("Error updating institute income:", error);
    throw error;
  }
  invalidateFinanceCache();
  return data as InstituteIncome;
}

/**
 * Delete a direct institute income record
 */
export async function deleteIncome(id: string): Promise<void> {
  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  let q: any = supabase
    .from("institute_incomes")
    .delete()
    .eq("id", id);
  if (typeof q.eq === "function") {
    q = q.eq("institute_id", instituteId);
  }
  const { error } = await q;

  if (error) {
    console.error("Error deleting institute income:", error);
    throw error;
  }
  invalidateFinanceCache();
}

/**
 * Fetch institute operational expenses
 */
export async function getExpenses(filters?: { startDate?: string; endDate?: string }): Promise<InstituteExpense[]> {
  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  let query = supabase
    .from("institute_expenses")
    .select("*")
    .eq("institute_id", instituteId)
    .order("expense_date", { ascending: false });

  if (filters?.startDate) {
    query = query.gte("expense_date", filters.startDate);
  }
  if (filters?.endDate) {
    query = query.lte("expense_date", filters.endDate);
  }

  const { data, error } = await query;

  if (error) {
    console.error("Error fetching institute expenses:", error);
    throw error;
  }
  return (data as InstituteExpense[]) || [];
}

/**
 * Upload an expense supporting receipt to Supabase Storage
 */
export async function uploadExpenseReceipt(file: File): Promise<string> {
  const allowedTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
  if (!allowedTypes.includes(file.type)) {
    throw new Error("Only JPG, PNG, WebP images or PDF files are allowed for receipts.");
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Receipt file size must be 5 MB or smaller.");
  }
  const rawExt = (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const fileExt = rawExt || (file.type === "application/pdf" ? "pdf" : "jpg");
  const sigCheck = await validateDocumentBinarySignature(file, fileExt);
  if (!sigCheck.valid) {
    throw new Error(sigCheck.error || "Receipt binary signature verification failed.");
  }

  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  const fileName = `receipt_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${fileExt}`;
  const filePath = `${instituteId}/receipts/${fileName}`;

  const { error: uploadError } = await supabase.storage
    .from("expense-receipts")
    .upload(filePath, file);

  if (uploadError) {
    console.error("Error uploading expense receipt:", uploadError);
    throw uploadError;
  }

  const { data } = supabase.storage
    .from("expense-receipts")
    .getPublicUrl(filePath);

  return data.publicUrl;
}

/**
 * Generate a secure time-limited signed URL for viewing an expense receipt
 */
export async function getExpenseReceiptSignedUrl(receiptUrl: string): Promise<string> {
  if (!receiptUrl) return "";
  if (receiptUrl.startsWith("blob:") || receiptUrl.startsWith("data:")) return receiptUrl;

  try {
    const supabase = getClient();
    const pathValidation = validateStorageObjectPath("expense-receipts", receiptUrl, {
      instituteId: getActiveInstituteId(),
    });
    if (!pathValidation.valid || !pathValidation.value) {
      throw new Error(pathValidation.error || "Invalid expense receipt path.");
    }
    const { data, error } = await supabase.storage
      .from("expense-receipts")
      .createSignedUrl(pathValidation.value, 3600);

    if (error || !data?.signedUrl) {
      return receiptUrl;
    }
    return data.signedUrl;
  } catch (err) {
    console.error("Failed to generate signed receipt URL:", err);
    return receiptUrl;
  }
}

/**
 * Record a new institute expense
 */
export async function createExpense(
  payload: CreateExpensePayload,
  receiptFile?: File
): Promise<InstituteExpense> {
  const amt = Number(payload.amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new Error("Expense amount must be greater than ₹0.");
  }
  if (!payload.description?.trim()) {
    throw new Error("Expense description is required.");
  }
  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let receiptUrl = payload.receipt_url || null;
  if (receiptFile) {
    receiptUrl = await uploadExpenseReceipt(receiptFile);
  }

  const { data, error } = await supabase
    .from("institute_expenses")
    .insert([
      {
        ...payload,
        amount: amt,
        description: payload.description.trim(),
        receipt_url: receiptUrl,
        institute_id: instituteId,
        recorded_by: user?.id || null,
      },
    ])
    .select()
    .single();

  if (error) {
    console.error("Error recording institute expense:", error);
    throw error;
  }
  invalidateFinanceCache();
  return data as InstituteExpense;
}

/**
 * Reverse an approved expense with audit reason
 */
export async function reverseExpense(id: string, reason: string): Promise<void> {
  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    throw new Error("A formal reversal reason is required.");
  }
  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  let q: any = supabase
    .from("institute_expenses")
    .update({
      status: "reversed",
      reversal_reason: cleanReason,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (typeof q.eq === "function") {
    q = q.eq("institute_id", instituteId);
  }
  const { error } = await q;

  if (error) {
    console.error("Error reversing expense:", error);
    throw error;
  }
  invalidateFinanceCache();
}

/**
 * Update an existing institute expense record
 */
export async function updateExpense(
  id: string,
  payload: Partial<CreateExpensePayload>,
  receiptFile?: File
): Promise<InstituteExpense> {
  const normalizedPayload: Partial<CreateExpensePayload> = { ...payload };
  if (payload.amount !== undefined) {
    const amt = Number(payload.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new Error("Expense amount must be greater than ₹0.");
    }
    normalizedPayload.amount = amt;
  }
  if (payload.description !== undefined) {
    if (!payload.description.trim()) {
      throw new Error("Expense description is required.");
    }
    normalizedPayload.description = payload.description.trim();
  }
  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  let receiptUrl = payload.receipt_url;
  if (receiptFile) {
    receiptUrl = await uploadExpenseReceipt(receiptFile);
  }

  const updateData: any = {
    ...normalizedPayload,
    ...(receiptUrl !== undefined && { receipt_url: receiptUrl }),
    updated_at: new Date().toISOString(),
  };

  let q: any = supabase
    .from("institute_expenses")
    .update(updateData)
    .eq("id", id);
  if (typeof q.eq === "function") {
    q = q.eq("institute_id", instituteId);
  }
  const { data, error } = await q.select().single();

  if (error) {
    console.error("Error updating institute expense:", error);
    throw error;
  }
  invalidateFinanceCache();
  return data as InstituteExpense;
}

/**
 * Delete an institute expense record
 */
export async function deleteExpense(id: string): Promise<void> {
  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  let q: any = supabase
    .from("institute_expenses")
    .delete()
    .eq("id", id);
  if (typeof q.eq === "function") {
    q = q.eq("institute_id", instituteId);
  }
  const { error } = await q;

  if (error) {
    console.error("Error deleting institute expense:", error);
    throw error;
  }
  invalidateFinanceCache();
}

/**
 * Fetch all teacher salary configurations
 */
export async function getTeacherSalaryConfigs(): Promise<TeacherSalaryConfig[]> {
  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  const { data: configs, error: cfgError } = await supabase
    .from("teacher_salary_configs")
    .select(`
      *,
      teachers (
        id,
        full_name,
        subject
      )
    `)
    .eq("institute_id", instituteId);

  if (cfgError) {
    console.error("Error fetching teacher salary configs:", cfgError);
    throw cfgError;
  }

  // Also query active faculty to surface unconfigured teachers
  const { data: teachers, error: tError } = await supabase
    .from("teachers")
    .select("id, full_name, subject, is_active")
    .eq("institute_id", instituteId)
    .order("full_name");

  if (tError || !teachers || teachers.length === 0) {
    return (configs || []).map((row: any) => ({
      ...row,
      teacher_name: row.teachers?.full_name || "Faculty Member",
    }));
  }

  const existingMap = new Map<string, any>();
  (configs || []).forEach((c: any) => {
    existingMap.set(c.teacher_id, c);
  });

  const merged: TeacherSalaryConfig[] = [];
  teachers.forEach((t: any) => {
    const existing = existingMap.get(t.id);
    if (existing) {
      merged.push({
        ...existing,
        teacher_name: t.full_name || existing.teachers?.full_name || "Faculty Member",
      });
      existingMap.delete(t.id);
    } else if (t.is_active !== false) {
      merged.push({
        id: `unconfigured-${t.id}`,
        institute_id: instituteId,
        teacher_id: t.id,
        calculation_type: "monthly_fixed",
        base_amount: 0,
        per_lecture_rate: 0,
        teacher_name: t.full_name || "Faculty Member",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
  });

  // Append any existing configs not matched
  existingMap.forEach((c: any) => {
    merged.push({
      ...c,
      teacher_name: c.teachers?.full_name || "Faculty Member",
    });
  });

  return merged;
}

/**
 * Update or insert a teacher salary configuration
 */
export async function updateTeacherSalaryConfig(
  teacherId: string,
  calculationType: "monthly_fixed" | "per_lecture" | "hourly",
  baseAmount: number,
  perLectureRate: number
): Promise<void> {
  if (!Number.isFinite(baseAmount) || !Number.isFinite(perLectureRate) || baseAmount < 0 || perLectureRate < 0) {
    throw new Error("Salary amounts must be valid non-negative numbers.");
  }
  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  const { error } = await supabase
    .from("teacher_salary_configs")
    .upsert(
      {
        institute_id: instituteId,
        teacher_id: teacherId,
        calculation_type: calculationType,
        base_amount: baseAmount,
        per_lecture_rate: perLectureRate,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "teacher_id" }
    );

  if (error) {
    console.error("Error updating teacher salary config:", error);
    throw error;
  }
  invalidateFinanceCache();
}

/**
 * Fetch teacher payroll sheets for a specific month
 */
export async function getTeacherPayrolls(
  month?: string
): Promise<TeacherPayroll[]> {
  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  let query = supabase
    .from("teacher_payrolls")
    .select(`
      *,
      teachers (
        full_name,
        subject
      )
    `)
    .eq("institute_id", instituteId)
    .order("created_at", { ascending: false });

  if (month) {
    query = query.eq("payroll_month", month);
  }

  const { data, error } = await query;
  if (error) {
    console.error("Error fetching teacher payrolls:", error);
    throw error;
  }

  return (data || []).map((row: any) => ({
    ...row,
    teacher_name: row.teachers?.full_name || "Faculty Member",
    teacher_subject: row.teachers?.subject || "Academics",
  }));
}

/**
 * Automatically generate pending monthly payroll sheets for active faculty
 */
export async function generateMonthlyPayroll(
  month: string
): Promise<{ success: boolean; generated_count: number }> {
  const supabase = getClient();
  const { data, error } = await supabase.rpc(
    "generate_monthly_teacher_payrolls",
    { p_month: month }
  );

  if (error) {
    console.error("Error generating monthly payroll:", error);
    throw new Error(error.message || "Failed to generate monthly payroll sheets");
  }

  invalidateFinanceCache();
  return {
    success: data?.success || false,
    generated_count: data?.generated_count || 0,
  };
}

/**
 * Disburse a teacher payroll sheet atomically
 */
export async function disbursePayroll(
  payrollId: string,
  payload: DisbursePayrollPayload
): Promise<void> {
  const supabase = getClient();
  const { error } = await supabase.rpc("record_teacher_payroll_payment", {
    p_payroll_id: payrollId,
    p_payment_method: payload.payment_method,
    p_transaction_reference: payload.transaction_reference || null,
    p_notes: payload.notes || null,
  });

  if (error) {
    console.error("Error disbursing teacher payroll:", error);
    throw new Error(error.message || "Failed to process payroll disbursement");
  }
  invalidateFinanceCache();
}

/**
 * Permanently delete an erroneous or duplicate teacher payroll record atomically.
 * Automatically cleans up any associated institute expense row.
 */
export async function deleteTeacherPayroll(
  payrollId: string
): Promise<{ success: boolean; error?: string; message?: string }> {
  try {
    if (!payrollId || typeof payrollId !== "string" || payrollId.trim() === "") {
      return { success: false, error: "Payroll ID is required." };
    }

    const client = getClient();
    if (!client) {
      return { success: false, error: "Database service is not configured." };
    }

    const { data, error } = await client.rpc("admin_delete_payroll_record", {
      p_payroll_id: payrollId.trim(),
    });

    if (error) {
      return { success: false, error: error.message };
    }

    if (data && typeof data === "object" && data.success === false) {
      return {
        success: false,
        error: data.error || data.message || "Failed to delete payroll record",
      };
    }

    invalidateFinanceCache();
    return {
      success: true,
      message: data?.message || "Payroll record deleted successfully",
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to delete payroll record",
    };
  }
}

export async function getRecentFeePayments(filters?: {
  startDate?: string;
  endDate?: string;
  limit?: number;
}): Promise<RecentFeePaymentRow[]> {
  const supabase = getClient();
  const instituteId = await resolveFinanceInstituteId(supabase);
  let query = supabase
    .from("fee_payments")
    .select(`
      id,
      fee_record_id,
      student_id,
      amount,
      payment_mode,
      receipt_no,
      transaction_ref,
      payment_date,
      is_reversal,
      created_at,
      students (
        full_name,
        admission_no,
        batches ( name )
      )
    `)
    .eq("institute_id", instituteId)
    .order("payment_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(filters?.limit || 100);

  if (filters?.startDate) {
    query = query.gte("payment_date", filters.startDate);
  }
  if (filters?.endDate) {
    query = query.lte("payment_date", filters.endDate);
  }

  const { data, error } = await query;
  if (error) {
    console.error("Error fetching fee payments:", error);
    throw error;
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    fee_record_id: row.fee_record_id,
    student_id: row.student_id,
    student_name: row.students?.full_name || "Student",
    admission_no: row.students?.admission_no || "—",
    batch_name: row.students?.batches?.name || "Unassigned",
    amount: Number(row.amount) || 0,
    payment_mode: row.payment_mode || "cash",
    receipt_no: row.receipt_no || "—",
    transaction_ref: row.transaction_ref || null,
    payment_date: row.payment_date,
    is_reversal: Boolean(row.is_reversal),
    created_at: row.created_at,
  }));
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const safe = sanitizeCsvCell(String(val ?? ""));
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportFinancialStatementCsv(params: {
  summary: FinancialDashboardSummary;
  startDate?: string;
  endDate?: string;
  incomes: InstituteIncome[];
  expenses: InstituteExpense[];
  feePayments: RecentFeePaymentRow[];
}): void {
  const { summary, startDate, endDate, incomes, expenses, feePayments } = params;
  const periodText =
    startDate || endDate
      ? `${startDate || "Start"} to ${endDate || "Today"}`
      : "All Time";

  const lines: string[] = [
    `"PRADEEP CLASSES - FINANCIAL P&L & LEDGER STATEMENT"`,
    `"Period",${escapeCsvCell(periodText)}`,
    `"Generated On",${escapeCsvCell(new Date().toLocaleDateString("en-IN"))}`,
    ``,
    `"SUMMARY METRIC","AMOUNT (INR)"`,
    `"Total Fees Billed",${summary.total_fees_billed}`,
    `"Tuition Fees Collected",${summary.total_fees_collected}`,
    `"Outstanding Student Dues",${summary.outstanding_dues}`,
    `"Other Direct Income",${summary.total_other_income}`,
    `"Total Approved Expenses (incl. Payroll)",${summary.total_expenses}`,
    `"Teacher Salaries Settled",${summary.total_teacher_salaries_paid}`,
    `"Net Operating Result",${summary.net_operating_surplus}`,
    ``,
    `"TRANSACTION DATE","KIND","CATEGORY / MODE","DESCRIPTION / STUDENT","REFERENCE / RECEIPT","AMOUNT (INR)","STATUS"`,
  ];

  feePayments.forEach((fp) => {
    lines.push(
      `${escapeCsvCell(fp.payment_date)},${escapeCsvCell(fp.is_reversal ? "Fee Reversal" : "Student Fee")},${escapeCsvCell(fp.payment_mode.toUpperCase())},${escapeCsvCell(`${fp.student_name} (${fp.admission_no})`)},${escapeCsvCell(fp.receipt_no)},${fp.is_reversal ? -fp.amount : fp.amount},${escapeCsvCell(fp.is_reversal ? "REVERSED" : "COLLECTED")}`
    );
  });

  incomes.forEach((inc) => {
    lines.push(
      `${escapeCsvCell(inc.income_date)},"Direct Income",${escapeCsvCell(inc.source_type)},${escapeCsvCell(inc.description || "Direct income")},${escapeCsvCell(inc.transaction_reference || inc.payment_method)},${inc.amount},${escapeCsvCell(inc.status.toUpperCase())}`
    );
  });

  expenses.forEach((exp) => {
    const desc = (exp.vendor_name ? exp.vendor_name + " - " : "") + (exp.description || "Expense");
    lines.push(
      `${escapeCsvCell(exp.expense_date)},"Expense",${escapeCsvCell(exp.category)},${escapeCsvCell(desc)},${escapeCsvCell(exp.payment_method)},-${exp.amount},${escapeCsvCell(exp.status.toUpperCase())}`
    );
  });

  const csv = lines.join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `Pradeep_Classes_Financial_Statement_${getLocalIsoDate()}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export const financeService = {
  getFinancialDashboard,
  getRecentFeePayments,
  exportFinancialStatementCsv,
  getIncomes,
  createIncome,
  updateIncome,
  deleteIncome,
  reverseIncome,
  getExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
  reverseExpense,
  getTeacherPayrolls,
  getTeacherSalaryConfigs,
  updateTeacherSalaryConfig,
  generateMonthlyPayroll,
  disbursePayroll,
  deleteTeacherPayroll,
  setSupabaseClient,
};
