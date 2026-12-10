import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { getLocalIsoDate } from "../utils/dateHelpers";
import { whatsappAutomationService } from "./whatsappAutomationService";
import { computeNetFeeTotals } from "../utils/financeHelpers";
import { invalidateFinanceCache } from "../utils/queryCache";
import { sanitizeCsvCell } from "../utils/sanitize";
import type {
  FeeRecord,
  FeeSummary,
  FeeStructure,
  CollectFeePayload,
  CreateInvoicePayload,
  FeePayment,
  FeeStatus,
  SyllabusPackage,
} from "../types/fees";

export const feesService = {
  /**
   * Fetch all fee records for the caller's institute with student & batch relations
   */
  async getFeeRecords(filters?: {
    status?: FeeStatus | "all";
    query?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<{ data: FeeRecord[]; error?: string; isDemo: boolean }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: [], error: "Database service is not configured.", isDemo: false };
    }

    try {
      let queryBuilder = supabase
        .from("fee_records")
        .select(`
          id,
          student_id,
          title,
          amount,
          paid_amount,
          discount_amount,
          status,
          due_date,
          paid_date,
          receipt_no,
          payment_mode,
          transaction_ref,
          notes,
          fee_structure_id,
          institute_id,
          is_historical,
          historical_period,
          created_at,
          updated_at,
          students (
            id,
            full_name,
            admission_no,
            phone,
            parent_name,
            parent_phone,
            batches (
              id,
              name
            )
          )
        `)
        .order("created_at", { ascending: false });

      if (filters?.status && filters.status !== "all") {
        queryBuilder = queryBuilder.eq("status", filters.status);
      }

      if (filters?.startDate) {
        queryBuilder = queryBuilder.gte("created_at", filters.startDate);
      } else {
        queryBuilder = queryBuilder.or(
          "created_at.gte.2026-12-02T00:00:00Z,is_historical.eq.true"
        );
      }

      if (filters?.endDate) {
        queryBuilder = queryBuilder.lte("created_at", `${filters.endDate}T23:59:59`);
      }

      const { data, error } = await queryBuilder;

      if (error) {
        return { data: [], error: error.message, isDemo: false };
      }

      let mapped: FeeRecord[] = (data || []).map((row: any) => {
        const student = row.students;
        const { grossAmount: total, concession, paidAmount: paid, balanceDue: balance } =
          computeNetFeeTotals(row);

        return {
          id: row.id,
          student_id: row.student_id,
          student_name: student?.full_name || "Unknown Student",
          admission_no: student?.admission_no || "PC-2026-XXXX",
          batch_name: student?.batches?.name || "Unassigned Batch",
          title: row.title || "Tuition Fee",
          amount: total,
          paid_amount: paid,
          discount_amount: concession,
          balance_due: balance,
          status: row.status as FeeStatus,
          due_date: row.due_date,
          paid_date: row.paid_date,
          receipt_no: row.receipt_no,
          payment_mode: row.payment_mode,
          transaction_ref: row.transaction_ref,
          notes: row.notes,
          fee_structure_id: row.fee_structure_id,
          institute_id: row.institute_id,
          is_historical: Boolean(row.is_historical),
          historical_period: row.historical_period || undefined,
          created_at: row.created_at,
          updated_at: row.updated_at,
        };
      });

      if (filters?.query) {
        const q = filters.query.toLowerCase().trim();
        mapped = mapped.filter(
          (r) =>
            r.student_name?.toLowerCase().includes(q) ||
            r.admission_no?.toLowerCase().includes(q) ||
            r.receipt_no?.toLowerCase().includes(q) ||
            r.title.toLowerCase().includes(q) ||
            r.batch_name?.toLowerCase().includes(q)
        );
      }

      return { data: mapped, isDemo: false };
    } catch (err: any) {
      return { data: [], error: err?.message || "Failed to fetch fee records", isDemo: false };
    }
  },

  /**
   * Aggregate financial summary (billed, collected, pending, overdue count)
   */
  async getFeeSummary(): Promise<FeeSummary> {
    const zeroSummary: FeeSummary = {
      total_billed: 0,
      total_collected: 0,
      total_pending: 0,
      collection_percentage: 0,
      overdue_invoices_count: 0,
      pending_students_count: 0,
    };

    if (!isSupabaseConfigured || !supabase) {
      return zeroSummary;
    }

    try {
      const { data, error } = await supabase
        .from("fee_records")
        .select("amount, paid_amount, discount_amount, status, due_date, student_id")
        .or("created_at.gte.2026-12-02T00:00:00Z,is_historical.eq.true");

      if (error || !data) return zeroSummary;

      let totalBilled = 0;
      let totalCollected = 0;
      let overdueCount = 0;
      const pendingStudentIds = new Set<string>();
      const today = getLocalIsoDate();

      data.forEach((r: any) => {
        const { netAmount, paidAmount } = computeNetFeeTotals(r);
        totalBilled += netAmount;
        totalCollected += paidAmount;

        if (r.status !== "paid") {
          pendingStudentIds.add(r.student_id);
          if (r.due_date && r.due_date < today) {
            overdueCount++;
          }
        }
      });

      const totalPending = Math.max(0, totalBilled - totalCollected);
      const collectionPct = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;

      return {
        total_billed: totalBilled,
        total_collected: totalCollected,
        total_pending: totalPending,
        collection_percentage: collectionPct,
        overdue_invoices_count: overdueCount,
        pending_students_count: pendingStudentIds.size,
      };
    } catch (err) {
      console.error("Failed to calculate fee summary:", err);
      return zeroSummary;
    }
  },

  /**
   * Fetch standard fee structures for the institute
   */
  async getFeeStructures(): Promise<FeeStructure[]> {
    if (!isSupabaseConfigured || !supabase) {
      return [];
    }

    try {
      const { data, error } = await supabase
        .from("fee_structures")
        .select("*")
        .order("course_name");

      if (error) throw error;
      return (data || []).map((row) => ({
        id: row.id,
        course_name: row.course_name,
        academic_year: row.academic_year,
        total_fee: Number(row.total_fee) || 0,
        description: row.description,
        institute_id: row.institute_id,
        created_at: row.created_at,
      }));
    } catch (err: any) {
      console.error("Failed to load fee structures:", err);
      return [];
    }
  },

  /**
   * Create a new fee structure
   */
  async createFeeStructure(payload: {
    course_name: string;
    academic_year?: string;
    total_fee: number;
    description?: string;
  }): Promise<{ data: FeeStructure | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: null, error: "Database service is not configured." };
    }
    try {
      const { data, error } = await supabase
        .from("fee_structures")
        .insert({
          course_name: payload.course_name.trim(),
          academic_year: payload.academic_year || "2025-2026",
          total_fee: Number(payload.total_fee) || 0,
          description: payload.description?.trim() || null,
          institute_id: "11111111-2222-3333-4444-555555555555",
        })
        .select()
        .single();

      if (error) throw error;
      invalidateFinanceCache();
      return {
        data: {
          id: data.id,
          course_name: data.course_name,
          academic_year: data.academic_year,
          total_fee: Number(data.total_fee),
          description: data.description,
          institute_id: data.institute_id,
          created_at: data.created_at,
        },
      };
    } catch (err: any) {
      return { data: null, error: err.message || "Failed to create fee structure" };
    }
  },

  /**
   * Update an existing fee structure
   */
  async updateFeeStructure(
    id: string,
    updates: Partial<{ course_name: string; academic_year: string; total_fee: number; description: string }>
  ): Promise<{ data: FeeStructure | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: null, error: "Database service is not configured." };
    }
    try {
      const payload: any = {};
      if (updates.course_name !== undefined) payload.course_name = updates.course_name.trim();
      if (updates.academic_year !== undefined) payload.academic_year = updates.academic_year;
      if (updates.total_fee !== undefined) payload.total_fee = Number(updates.total_fee);
      if (updates.description !== undefined) payload.description = updates.description.trim() || null;

      const { data, error } = await supabase
        .from("fee_structures")
        .update(payload)
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      invalidateFinanceCache();
      return {
        data: {
          id: data.id,
          course_name: data.course_name,
          academic_year: data.academic_year,
          total_fee: Number(data.total_fee),
          description: data.description,
          institute_id: data.institute_id,
          created_at: data.created_at,
        },
      };
    } catch (err: any) {
      return { data: null, error: err.message || "Failed to update fee structure" };
    }
  },

  /**
   * Delete a fee structure
   */
  async deleteFeeStructure(id: string): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database service is not configured." };
    }
    try {
      const { error } = await supabase.from("fee_structures").delete().eq("id", id);
      if (error) throw error;
      invalidateFinanceCache();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to delete fee structure" };
    }
  },

  /**
   * Batch issue fee invoices for all active students in a batch
   */
  async batchIssueInvoices(payload: {
    batch_id: string;
    title: string;
    due_date: string;
    amount?: number;
    fee_structure_id?: string;
    notes?: string;
  }): Promise<{ success: boolean; count: number; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, count: 0, error: "Database service is not configured." };
    }

    try {
      const { data: students, error: studErr } = await supabase
        .from("students")
        .select("id, full_name, batch_name, admission_no")
        .eq("batch_id", payload.batch_id)
        .eq("status", "active");

      if (studErr) throw studErr;
      if (!students || students.length === 0) {
        return { success: false, count: 0, error: "No active students found in the selected batch." };
      }

      let billedAmount = payload.amount || 0;
      if (!billedAmount && payload.fee_structure_id) {
        const { data: fs } = await supabase
          .from("fee_structures")
          .select("total_fee")
          .eq("id", payload.fee_structure_id)
          .maybeSingle();
        if (fs?.total_fee) billedAmount = Number(fs.total_fee);
      }

      if (billedAmount <= 0) {
        return { success: false, count: 0, error: "Invalid fee amount. Must be greater than 0." };
      }

      const records = students.map((s) => ({
        student_id: s.id,
        title: payload.title.trim(),
        fee_structure_id: payload.fee_structure_id || null,
        amount: billedAmount,
        paid_amount: 0,
        discount_amount: 0,
        status: "pending",
        due_date: payload.due_date,
        notes: payload.notes || `Batch invoice for ${s.batch_name}`,
        institute_id: "11111111-2222-3333-4444-555555555555",
      }));

      // Insert in chunks of 25
      const chunkSize = 25;
      for (let i = 0; i < records.length; i += chunkSize) {
        const chunk = records.slice(i, i + chunkSize);
        const { error: insErr } = await supabase.from("fee_records").insert(chunk);
        if (insErr) throw insErr;
      }

      invalidateFinanceCache();
      return { success: true, count: records.length };
    } catch (err: any) {
      return { success: false, count: 0, error: err.message || "Failed to batch issue invoices" };
    }
  },

  /**
   * Collect an atomic fee payment (full or partial)
   */
  async collectPayment(payload: CollectFeePayload): Promise<any> {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error("Database service is not configured.");
    }

    const { data, error } = await supabase.rpc("collect_fee_payment", {
      p_record_id: payload.record_id,
      p_amount: payload.amount,
      p_payment_mode: payload.payment_mode,
      p_transaction_ref: payload.transaction_ref || null,
      p_notes: payload.notes || null,
    });

    if (error) throw new Error(error.message);
    invalidateFinanceCache();

    // Auto-dispatch instant WhatsApp fee deposit receipt to student's parent
    if (data && data.success) {
      try {
        const { data: rec } = await supabase
          .from("fee_records")
          .select("student_id, students (id, full_name, parent_phone, phone)")
          .eq("id", payload.record_id)
          .single();

        if (rec && rec.students) {
          const student = rec.students as any;
          await whatsappAutomationService.triggerInstantFeeDepositReceipt({
            studentId: student.id,
            studentName: student.full_name,
            amountPaid: payload.amount,
            paymentMode: payload.payment_mode,
            receiptId: data.receipt_no || (data.payment_id ? String(data.payment_id) : "REC-FEE"),
            remainingBalance: typeof data.balance_due === "number" ? data.balance_due : 0,
            parentPhone: student.parent_phone || student.phone,
          });
        }
      } catch (receiptNoticeErr) {
        console.warn("Failed to auto-dispatch fee receipt notice:", receiptNoticeErr);
      }
    }

    return data;
  },

  /**
   * Create a new fee invoice for a student with optional custom concession and syllabus package
   */
  async createInvoice(payload: CreateInvoicePayload): Promise<any> {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error("Database service is not configured.");
    }

    try {
      const { data, error } = await supabase.rpc("create_student_fee_invoice", {
        p_student_id: payload.student_id,
        p_title: payload.title,
        p_amount: payload.amount,
        p_due_date: payload.due_date,
        p_notes: payload.notes || null,
        p_fee_structure_id: payload.fee_structure_id || null,
      });

      if (!error && data) {
        const recordId = typeof data === "string" ? data : data?.id;
        if (recordId && (payload.concession_amount || payload.concession_reason || payload.syllabus_package_id)) {
          const { error: concErr } = await supabase
            .from("fee_records")
            .update({
              concession_amount: payload.concession_amount || 0,
              concession_reason: payload.concession_reason || null,
              syllabus_package_id: payload.syllabus_package_id || null,
              discount_amount: payload.concession_amount || 0,
            })
            .eq("id", recordId);
          if (concErr) throw concErr;
        }
        invalidateFinanceCache();
        return data;
      }
      throw error || new Error("RPC invocation failed");
    } catch {
      // Resilient fallback: direct insert into fee_records
      const { data: inserted, error: insErr } = await supabase
        .from("fee_records")
        .insert({
          student_id: payload.student_id,
          title: payload.title,
          amount: payload.amount,
          paid_amount: 0,
          discount_amount: payload.concession_amount || 0,
          concession_amount: payload.concession_amount || 0,
          concession_reason: payload.concession_reason || null,
          syllabus_package_id: payload.syllabus_package_id || null,
          status: "pending",
          due_date: payload.due_date,
          notes: payload.notes || null,
          fee_structure_id: payload.fee_structure_id || null,
          institute_id: "11111111-2222-3333-4444-555555555555",
        })
        .select()
        .single();

      if (insErr) throw new Error(insErr.message);
      invalidateFinanceCache();
      return inserted;
    }
  },

  /**
   * Edit an existing student fee record (amount, concession, title, due date, notes)
   */
  async updateFeeRecord(
    recordId: string,
    payload: {
      title: string;
      amount: number;
      concession_amount?: number;
      concession_reason?: string | null;
      due_date: string;
      notes?: string | null;
      paid_amount?: number;
    }
  ): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database service is not configured." };
    }
    try {
      const concession = Math.max(0, Number(payload.concession_amount) || 0);
      const netPayable = Math.max(0, Number(payload.amount) - concession);
      const paid = Number(payload.paid_amount) || 0;
      const newStatus =
        paid >= netPayable && netPayable > 0
          ? "paid"
          : paid > 0
          ? "partial"
          : "pending";

      const { error } = await supabase
        .from("fee_records")
        .update({
          title: payload.title.trim(),
          amount: Number(payload.amount),
          discount_amount: concession,
          concession_amount: concession,
          concession_reason: concession > 0 ? payload.concession_reason || null : null,
          due_date: payload.due_date,
          notes: payload.notes || null,
          status: newStatus,
        })
        .eq("id", recordId);

      if (error) return { success: false, error: error.message };
      invalidateFinanceCache();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to update fee record" };
    }
  },

  /**
   * Fetch complete payment transaction history for a fee record
   */
  async getPaymentHistory(recordId: string): Promise<FeePayment[]> {
    if (!isSupabaseConfigured || !supabase) {
      return [];
    }

    try {
      const { data, error } = await supabase
        .from("fee_payments")
        .select("*")
        .eq("fee_record_id", recordId)
        .order("created_at", { ascending: false });

      if (error) throw error;

      return (data || []).map((p: any) => ({
        id: p.id,
        fee_record_id: p.fee_record_id || p.record_id || "",
        student_id: p.student_id || "",
        amount: Number(p.amount) || 0,
        payment_mode: p.payment_mode,
        receipt_no: p.receipt_no,
        transaction_ref: p.transaction_ref,
        notes: p.notes,
        collected_by: p.collected_by || null,
        institute_id: p.institute_id || "",
        payment_date: p.payment_date,
        is_reversal: p.is_reversal ?? false,
        reversal_reason: p.reversal_reason,
        created_at: p.created_at,
      }));
    } catch (err: any) {
      console.error("Failed to load payment history:", err);
      return [];
    }
  },

  /**
   * Fetch single student's fee records (student portal view)
   */
  async getStudentFeeRecords(studentId: string): Promise<FeeRecord[]> {
    if (!isSupabaseConfigured || !supabase) {
      return [];
    }

    try {
      const { data, error } = await supabase
        .from("fee_records")
        .select(`
          id,
          student_id,
          title,
          amount,
          paid_amount,
          discount_amount,
          status,
          due_date,
          paid_date,
          receipt_no,
          payment_mode,
          transaction_ref,
          notes,
          fee_structure_id,
          institute_id,
          is_historical,
          historical_period,
          created_at,
          updated_at
        `)
        .eq("student_id", studentId)
        .order("due_date", { ascending: true });

      if (error) throw error;

      return (data || []).map((row: any) => {
        const { grossAmount: total, concession, paidAmount: paid, balanceDue } =
          computeNetFeeTotals(row);

        return {
          id: row.id,
          student_id: row.student_id,
          title: row.title || "Tuition Fee",
          amount: total,
          paid_amount: paid,
          discount_amount: concession,
          balance_due: balanceDue,
          status: row.status as FeeStatus,
          due_date: row.due_date,
          paid_date: row.paid_date,
          receipt_no: row.receipt_no,
          payment_mode: row.payment_mode,
          transaction_ref: row.transaction_ref,
          notes: row.notes,
          fee_structure_id: row.fee_structure_id,
          institute_id: row.institute_id,
          is_historical: Boolean(row.is_historical),
          historical_period: row.historical_period || undefined,
          created_at: row.created_at,
          updated_at: row.updated_at,
        };
      });
    } catch (err: any) {
      console.error("Failed to load student fee ledger:", err);
      return [];
    }
  },

  /**
   * Reverse an existing fee payment (authorized staff only)
   */
  async reversePayment(
    paymentId: string,
    reason: string
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database service is not configured." };
    }

    try {
      const { data, error } = await supabase.rpc("reverse_fee_payment", {
        p_payment_id: paymentId,
        p_reason: reason,
      });

      if (error) throw error;
      invalidateFinanceCache();
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  },

  /**
   * Export fee records to CSV
   */
  exportFeeLedgerCsv(records: FeeRecord[]): void {
    if (records.length === 0) return;

    const headers = [
      "Receipt No",
      "Student Name",
      "Admission No",
      "Batch",
      "Fee Title",
      "Total Amount (INR)",
      "Paid Amount (INR)",
      "Balance Due (INR)",
      "Status",
      "Due Date",
      "Paid Date",
      "Payment Mode",
      "Reference",
    ];

    const rows = records.map((r) => [
      sanitizeCsvCell(r.receipt_no || "—"),
      sanitizeCsvCell(r.student_name || "—"),
      sanitizeCsvCell(r.admission_no || "—"),
      sanitizeCsvCell(r.batch_name || "—"),
      sanitizeCsvCell(r.title),
      sanitizeCsvCell(r.amount),
      sanitizeCsvCell(r.paid_amount),
      sanitizeCsvCell(r.balance_due),
      sanitizeCsvCell(r.status.toUpperCase()),
      sanitizeCsvCell(r.due_date),
      sanitizeCsvCell(r.paid_date || "—"),
      sanitizeCsvCell(r.payment_mode ? r.payment_mode.toUpperCase() : "—"),
      sanitizeCsvCell(r.transaction_ref || "—"),
    ]);

    const csvContent = [headers.join(","), ...rows.map((row) => row.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Pradeep_Classes_Fee_Ledger_${getLocalIsoDate()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  },

  /**
   * Record a prior historical fee payment manually from admin console
   */
  async recordHistoricalPayment(payload: {
    student_id: string;
    amount: number;
    paid_date: string;
    historical_period: string;
    receipt_no: string;
    payment_mode: "cash" | "upi" | "cheque" | "bank_transfer";
    transaction_ref?: string;
    notes?: string;
  }): Promise<{ success: boolean; data?: FeeRecord; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database service is not configured." };
    }

    try {
      const instituteId = "11111111-2222-3333-4444-555555555555";
      const { data, error } = await supabase
        .from("fee_records")
        .insert({
          student_id: payload.student_id,
          title: `Historical Tuition Fee - ${payload.historical_period}`,
          amount: payload.amount,
          paid_amount: payload.amount,
          discount_amount: 0,
          status: "paid",
          due_date: payload.paid_date,
          paid_date: payload.paid_date,
          receipt_no: payload.receipt_no.trim(),
          payment_mode: payload.payment_mode,
          transaction_ref: payload.transaction_ref || null,
          notes: payload.notes || "Prior historical fee record logged manually from admin console",
          is_historical: true,
          historical_period: payload.historical_period,
          institute_id: instituteId,
        })
        .select()
        .single();

      if (error) throw error;
      invalidateFinanceCache();
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to record historical fee payment" };
    }
  },

  /**
   * Fetch all custom syllabus packages
   */
  async getSyllabusPackages(): Promise<SyllabusPackage[]> {
    const defaultPackages: SyllabusPackage[] = [
      {
        id: "pkg-1",
        name: "All Subjects Comprehensive (9th/10th)",
        course_name: "Foundation 10th",
        subjects: ["Mathematics", "Science (Phy/Chem/Bio)", "Social Science", "English"],
        package_fee: 18000,
        description: "Full foundation covering all academic subjects for CBSE/State Board with mock tests",
        is_active: true,
      },
      {
        id: "pkg-2",
        name: "Science & Mathematics Double-Major",
        course_name: "Foundation 9th",
        subjects: ["Mathematics", "Physics", "Chemistry"],
        package_fee: 12000,
        description: "Intensive concept building for Mathematics and Science",
        is_active: true,
      },
      {
        id: "pkg-3",
        name: "Single Subject Mastery (Maths Only)",
        course_name: "Foundation 9th",
        subjects: ["Mathematics"],
        package_fee: 6000,
        description: "Specialized mathematics focus with problem-solving batches",
        is_active: true,
      },
      {
        id: "pkg-4",
        name: "Navodaya & Sainik Vidyalaya Entrance Package",
        course_name: "Navodaya & Sainik Entrance",
        subjects: ["Mental Ability", "Arithmetic", "Language Test", "General Knowledge"],
        package_fee: 10000,
        description: "Complete entrance syllabus with weekly OMR mock drills",
        is_active: true,
      },
      {
        id: "pkg-5",
        name: "Junior Foundation (Primary & Middle)",
        course_name: "Primary & Middle Foundation",
        subjects: ["Maths", "English", "Science", "Hindi"],
        package_fee: 8000,
        description: "Comprehensive syllabus package for 1st through 8th class students",
        is_active: true,
      },
    ];

    if (!isSupabaseConfigured || !supabase) {
      return defaultPackages;
    }

    try {
      const { data, error } = await supabase
        .from("syllabus_packages")
        .select("*")
        .order("created_at", { ascending: false });

      if (error || !data || data.length === 0) {
        return defaultPackages;
      }

      return data.map((d: any) => ({
        id: d.id,
        name: d.name,
        course_name: d.course_name,
        subjects: Array.isArray(d.subjects) ? d.subjects : [],
        package_fee: Number(d.package_fee) || 0,
        description: d.description,
        is_active: d.is_active ?? true,
        institute_id: d.institute_id,
        created_at: d.created_at,
      }));
    } catch {
      return defaultPackages;
    }
  },

  /**
   * Create a new custom syllabus package with custom subjects & fee
   */
  async createSyllabusPackage(payload: {
    name: string;
    course_name?: string;
    subjects: string[];
    package_fee: number;
    description?: string;
  }): Promise<{ data: SyllabusPackage | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: null, error: "Database service is not configured." };
    }

    try {
      const { data, error } = await supabase
        .from("syllabus_packages")
        .insert({
          name: payload.name.trim(),
          course_name: payload.course_name?.trim() || null,
          subjects: payload.subjects,
          package_fee: Number(payload.package_fee) || 0,
          description: payload.description?.trim() || null,
          institute_id: "11111111-2222-3333-4444-555555555555",
        })
        .select()
        .single();

      if (error) throw error;
      return {
        data: {
          id: data.id,
          name: data.name,
          course_name: data.course_name,
          subjects: data.subjects || [],
          package_fee: Number(data.package_fee),
          description: data.description,
          is_active: data.is_active ?? true,
          institute_id: data.institute_id,
          created_at: data.created_at,
        },
      };
    } catch (err: any) {
      return { data: null, error: err.message || "Failed to create syllabus package" };
    }
  },

  /**
   * Delete a custom syllabus package
   */
  async deleteSyllabusPackage(id: string): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database service is not configured." };
    }
    try {
      const { error } = await supabase.from("syllabus_packages").delete().eq("id", id);
      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to delete syllabus package" };
    }
  },
};
