import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { whatsappService } from "./whatsappService";
import { getLocalIsoDate, getLocalMonthString } from "../utils/dateHelpers";
import { requireInstituteId } from "../utils/tenantContext";

function normalizeWhatsAppPhone(raw?: string | null): string | null {
  const digits = (raw || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  return digits.length === 10 ? `91${digits}` : digits;
}

export interface AutomationExecutionResult {
  automationName: string;
  processedCount: number;
  queuedCount: number;
  details: string;
  error?: string;
}

export const whatsappAutomationService = {
  /**
   * Helper to insert queued rows safely via Security Definer RPC
   */
  async insertQueueRows(rows: any[]): Promise<{ count: number; error?: string }> {
    if (!supabase || rows.length === 0) return { count: 0 };
    try {
      const { data: rpcRes, error: rpcErr } = await supabase.rpc(
        "enqueue_whatsapp_automation_messages",
        { p_rows: rows }
      );
      if (!rpcErr && rpcRes && rpcRes.success) {
        return { count: rpcRes.count || 0 };
      }
      const { data, error } = await supabase
        .from("whatsapp_message_queue")
        .insert(rows)
        .select("id");
      if (error) throw error;
      return { count: data?.length || 0 };
    } catch (err: any) {
      return { count: 0, error: err.message };
    }
  },

  /**
   * 1A. Attendance Batch 5-Minute Delayed Auto-Dispatch
   * Called right after attendance is submitted for a batch.
   * Dispatches WhatsApp absent alerts to parents scheduled 5 minutes later.
   */
  async scheduleBatchAttendance5MinDispatch(params: {
    batchId: string;
    batchName: string;
    sessionDate: string;
    absentStudents: {
      student_id: string;
      student_name: string;
      parent_phone?: string;
      phone?: string;
    }[];
  }): Promise<AutomationExecutionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return {
        automationName: "Batch Attendance 5-Min Auto-Dispatch",
        processedCount: 0,
        queuedCount: 0,
        details: "Database not configured.",
      };
    }

    try {
      const { absentStudents, batchName, sessionDate } = params;
      if (absentStudents.length === 0) {
        return {
          automationName: "Batch Attendance 5-Min Auto-Dispatch",
          processedCount: 0,
          queuedCount: 0,
          details: "No absent students in this batch roll call.",
        };
      }

      const scheduledTime = new Date(Date.now() + 5 * 60 * 1000).toISOString();
      const { data: settings } = await whatsappService.getSettings();
      const instituteId = await requireInstituteId(supabase, {
        explicitInstituteId: settings?.institute_id,
      });
      const isLive = Boolean(settings?.is_enabled && settings?.phone_number_id && settings?.has_api_token);
      const queueStatus = isLive ? "pending" : "skipped_test_mode";

      const rows: any[] = [];
      for (const s of absentStudents) {
        const formattedPhone = normalizeWhatsAppPhone(s.parent_phone || s.phone);
        if (!formattedPhone) continue;

        const body = `Dear Parent, ${s.student_name} was marked absent from ${batchName} lecture on ${sessionDate} at Pradeep Classes. Please reply or contact the coaching reception at +91 8126180408 if this was informed.`;

        rows.push({
          institute_id: instituteId,
          student_id: s.student_id,
          recipient_phone: formattedPhone,
          recipient_name: s.student_name,
          event_type: "attendance_absent",
          template_name: "batch_absent_5min_delay",
          message_body: body,
          parameters: {
            batch_name: batchName,
            session_date: sessionDate,
            scheduled_delay: "5_minutes",
          },
          status: queueStatus,
          scheduled_for: scheduledTime,
          attempts: 0,
          max_attempts: 3,
          error_message: isLive ? null : "Simulated in test mode (WhatsApp credentials not set).",
          reference_id: sessionDate,
        });
      }

      if (rows.length === 0) {
        return {
          automationName: "Batch Attendance 5-Min Auto-Dispatch",
          processedCount: absentStudents.length,
          queuedCount: 0,
          details: "Absent students had no valid parent/student phone numbers on file.",
        };
      }

      const insRes = await this.insertQueueRows(rows);
      if (insRes.error) throw new Error(insRes.error);

      return {
        automationName: "Batch Attendance 5-Min Auto-Dispatch",
        processedCount: absentStudents.length,
        queuedCount: insRes.count,
        details: `Successfully scheduled 5-minute delayed dispatches for ${insRes.count} absent students in ${batchName}. Scheduled for ${new Date(scheduledTime).toLocaleTimeString()}.`,
      };
    } catch (err: any) {
      return {
        automationName: "Batch Attendance 5-Min Auto-Dispatch",
        processedCount: 0,
        queuedCount: 0,
        details: "Failed to schedule batch attendance dispatches",
        error: err.message,
      };
    }
  },

  /**
   * 1B. Daily Absence WhatsApp Digest (6:30 PM)
   * Scans all day-end attendance sessions for today, consolidates absent students,
   * and queues personalized parent notice.
   */
  async runDailyAbsenceDigest(dateParam?: string): Promise<AutomationExecutionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return {
        automationName: "Daily Absence WhatsApp Digest (6:30 PM)",
        processedCount: 0,
        queuedCount: 0,
        details: "Database not configured.",
      };
    }

    try {
      const today = dateParam || getLocalIsoDate();
      const { data: settings } = await whatsappService.getSettings();
      const instituteId = await requireInstituteId(supabase, {
        explicitInstituteId: settings?.institute_id,
      });

      // 1. Fetch all attendance sessions from today for this institute
      const { data: sessions, error: sessErr } = await supabase
        .from("attendance_sessions")
        .select("id, batch_id")
        .eq("institute_id", instituteId)
        .eq("session_date", today);

      if (sessErr) throw sessErr;
      if (!sessions || sessions.length === 0) {
        return {
          automationName: "Daily Absence WhatsApp Digest (6:30 PM)",
          processedCount: 0,
          queuedCount: 0,
          details: `No attendance sessions recorded for ${today}.`,
        };
      }

      const sessionIds = sessions.map((s) => s.id);

      // 2. Fetch all absent records from these sessions
      const { data: records, error: recErr } = await supabase
        .from("attendance_records")
        .select(`
          id, student_id, status,
          students (id, full_name, admission_no, phone, parent_phone, parent_name)
        `)
        .eq("institute_id", instituteId)
        .in("session_id", sessionIds)
        .eq("status", "absent");

      if (recErr) throw recErr;
      if (!records || records.length === 0) {
        return {
          automationName: "Daily Absence WhatsApp Digest (6:30 PM)",
          processedCount: 0,
          queuedCount: 0,
          details: `All students attended classes on ${today}! Zero absent records detected.`,
        };
      }

      // 3. Deduplicate by student_id
      const uniqueStudentMap = new Map<string, any>();
      records.forEach((r: any) => {
        if (r.students && !uniqueStudentMap.has(r.student_id)) {
          uniqueStudentMap.set(r.student_id, r.students);
        }
      });

      const uniqueStudents = Array.from(uniqueStudentMap.values());
      const isLive = Boolean(settings?.is_enabled && settings?.phone_number_id && settings?.has_api_token);
      const queueStatus = isLive ? "pending" : "skipped_test_mode";

      const rows: any[] = [];
      for (const student of uniqueStudents) {
        const alreadyQueued = await whatsappService.checkDuplicateNotification(
          student.id,
          "attendance_absent",
          today
        );
        if (alreadyQueued) continue;

        const formattedPhone = normalizeWhatsAppPhone(student.parent_phone || student.phone);
        if (!formattedPhone) continue;

        const body = `Dear Parent, ${student.full_name} was marked absent from today's classes at Pradeep Classes. Please reply if this was informed.`;

        rows.push({
          institute_id: instituteId,
          student_id: student.id,
          recipient_phone: formattedPhone,
          recipient_name: student.parent_name || student.full_name,
          event_type: "attendance_absent",
          template_name: "daily_absence_digest_630pm",
          message_body: body,
          status: queueStatus,
          attempts: 0,
          max_attempts: 3,
          error_message: isLive ? null : "Simulated in test mode (WhatsApp credentials not set).",
          reference_id: today,
        });
      }

      let queuedCount = 0;
      if (rows.length > 0) {
        const insRes = await this.insertQueueRows(rows);
        if (insRes.error) throw new Error(insRes.error);
        queuedCount = insRes.count;
      }

      return {
        automationName: "Daily Absence WhatsApp Digest (6:30 PM)",
        processedCount: uniqueStudents.length,
        queuedCount,
        details: `Scan complete for ${today}: Found ${uniqueStudents.length} absent students. Queued ${queuedCount} consolidated WhatsApp digest notifications (${uniqueStudents.length - queuedCount} were already notified today).`,
      };
    } catch (err: any) {
      return {
        automationName: "Daily Absence WhatsApp Digest (6:30 PM)",
        processedCount: 0,
        queuedCount: 0,
        details: "Daily absence scan encountered an error",
        error: err.message,
      };
    }
  },

  /**
   * 2A. Instant Fee Deposit Receipt WhatsApp Notification
   * Called immediately whenever a fee payment is collected.
   */
  async triggerInstantFeeDepositReceipt(params: {
    studentId: string;
    studentName: string;
    amountPaid: number;
    paymentMode: string;
    receiptId: string;
    remainingBalance: number;
    parentPhone?: string;
  }): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { success: false, error: "Database not configured" };

    try {
      const formattedPhone = normalizeWhatsAppPhone(params.parentPhone);
      if (!formattedPhone) {
        return { success: false, error: "Student/parent has no valid 10-digit WhatsApp phone on file." };
      }

      const body = `Dear Parent, fee payment of ₹${params.amountPaid.toLocaleString("en-IN")} for ${params.studentName} has been received successfully via ${params.paymentMode.toUpperCase()}. Receipt No: ${params.receiptId.slice(0, 8).toUpperCase()}. Remaining Balance: ₹${params.remainingBalance.toLocaleString("en-IN")}. Thank you for your continued trust in Pradeep Classes.`;

      const { data: settings } = await whatsappService.getSettings();
      const instituteId = await requireInstituteId(supabase, {
        explicitInstituteId: settings?.institute_id,
      });
      const isLive = Boolean(settings?.is_enabled && settings?.phone_number_id && settings?.has_api_token);
      const queueStatus = isLive ? "pending" : "skipped_test_mode";

      const row = {
        institute_id: instituteId,
        student_id: params.studentId,
        recipient_phone: formattedPhone,
        recipient_name: params.studentName,
        event_type: "fee_receipt",
        template_name: "fee_deposit_receipt_instant",
        message_body: body,
        parameters: {
          amount_paid: params.amountPaid,
          payment_mode: params.paymentMode,
          receipt_no: params.receiptId,
          remaining_balance: params.remainingBalance,
        },
        status: queueStatus,
        attempts: 0,
        max_attempts: 3,
        error_message: isLive ? null : "Simulated in test mode (WhatsApp credentials not set).",
        reference_id: params.receiptId,
      };

      const insRes = await this.insertQueueRows([row]);
      if (insRes.error) throw new Error(insRes.error);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to trigger instant fee receipt" };
    }
  },

  /**
   * 2B. Automated Fee Due & Aging Escalation Reminder Engine
   * Scans students with pending/overdue balances, classifies into aging cadences
   * (Upcoming 1-7d, Current Due 0-7d, Overdue 8-30d, Critical 31+d),
   * prevents duplicate same-day sends, and queues personalized WhatsApp payment reminders.
   */
  async scanAndQueueMonthlyFeeReminders(options?: {
    bucketFilter?: "all_pending" | "upcoming_due" | "current_due" | "overdue_8_to_30" | "critical_31_plus";
  }): Promise<AutomationExecutionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return {
        automationName: "Monthly Fee Due Auto-Reminder (1st & 10th)",
        processedCount: 0,
        queuedCount: 0,
        details: "Database not configured.",
      };
    }

    try {
      const { data: settings } = await whatsappService.getSettings();
      const instituteId = await requireInstituteId(supabase, {
        explicitInstituteId: settings?.institute_id,
      });

      const { data: records, error } = await supabase
        .from("fee_records")
        .select(`
          id, student_id, amount, discount_amount, paid_amount, due_date, title, status,
          students (id, full_name, admission_no, phone, parent_phone, parent_name)
        `)
        .eq("institute_id", instituteId)
        .in("status", ["pending", "partial", "overdue"])
        .order("due_date", { ascending: true });

      if (error) throw error;
      if (!records || records.length === 0) {
        return {
          automationName: "Monthly Fee Due Auto-Reminder (1st & 10th)",
          processedCount: 0,
          queuedCount: 0,
          details: "All fee invoices are currently settled in full! Zero pending balances detected.",
        };
      }

      const todayStr = getLocalIsoDate();
      const bucketFilter = options?.bucketFilter || "all_pending";

      // Group balances by student and determine highest urgency aging bucket
      const studentBalanceMap = new Map<
        string,
        {
          student: any;
          totalDue: number;
          feeTitles: string[];
          maxDaysOverdue: number;
          bucket: "upcoming_due" | "current_due" | "overdue_8_to_30" | "critical_31_plus" | "unscheduled_due";
        }
      >();

      records.forEach((r: any) => {
        if (!r.students) return;
        const netTotal = Math.max(0, Number(r.amount || 0) - Number(r.discount_amount || 0));
        const pendingAmount = netTotal - Number(r.paid_amount || 0);
        if (pendingAmount <= 0) return;

        let daysOverdue = 0;
        let bucket: "upcoming_due" | "current_due" | "overdue_8_to_30" | "critical_31_plus" | "unscheduled_due" = "current_due";
        if (r.due_date && /^\d{4}-\d{2}-\d{2}/.test(r.due_date)) {
          const dueMs = Date.parse(`${String(r.due_date).slice(0, 10)}T00:00:00Z`);
          const refMs = Date.parse(`${todayStr}T00:00:00Z`);
          daysOverdue = Math.round((refMs - dueMs) / (1000 * 60 * 60 * 24));
          if (daysOverdue < -7) bucket = "unscheduled_due";
          else if (daysOverdue < 0) bucket = "upcoming_due";
          else if (daysOverdue <= 7) bucket = "current_due";
          else if (daysOverdue <= 30) bucket = "overdue_8_to_30";
          else bucket = "critical_31_plus";
        }

        if (bucketFilter !== "all_pending" && bucket !== bucketFilter) {
          return;
        }

        const current = studentBalanceMap.get(r.student_id) || {
          student: r.students,
          totalDue: 0,
          feeTitles: [],
          maxDaysOverdue: daysOverdue,
          bucket,
        };
        current.totalDue += pendingAmount;
        if (daysOverdue > current.maxDaysOverdue) {
          current.maxDaysOverdue = daysOverdue;
          current.bucket = bucket;
        }
        if (r.title && !current.feeTitles.includes(r.title)) {
          current.feeTitles.push(r.title);
        }
        studentBalanceMap.set(r.student_id, current);
      });

      const isLive = Boolean(settings?.is_enabled && settings?.phone_number_id && settings?.has_api_token);
      const queueStatus = isLive ? "pending" : "skipped_test_mode";

      const rows: any[] = [];
      const thisMonth = getLocalMonthString();

      for (const [studentId, item] of studentBalanceMap.entries()) {
        const alreadySentToday = await whatsappService.checkDuplicateNotification(
          studentId,
          "fee_due_reminder",
          `${thisMonth}:${item.bucket}`
        );
        if (alreadySentToday) continue;

        const formattedPhone = normalizeWhatsAppPhone(item.student.parent_phone || item.student.phone);
        if (!formattedPhone) continue;

        const amountText = `₹${Math.round(item.totalDue).toLocaleString("en-IN")}`;
        const body =
          item.bucket === "critical_31_plus"
            ? `URGENT FEE NOTICE — Pradeep Classes: Dear ${item.student.parent_name || "Parent"}, an overdue tuition balance of ${amountText} (${item.feeTitles.join(", ") || "Tuition Fee"}) for ${item.student.full_name} has been pending for ${item.maxDaysOverdue} days. Please clear the due fee immediately via the Student Portal or administrative desk (+91 8126180408).`
            : item.bucket === "upcoming_due"
            ? `Dear ${item.student.parent_name || "Parent"}, courtesy reminder from Pradeep Classes: Tuition installment of ${amountText} for ${item.student.full_name} is due in ${Math.abs(item.maxDaysOverdue)} days. You can settle via the Student Portal or coaching reception.`
            : `Dear ${item.student.parent_name || "Parent"}, this is an official fee reminder from Pradeep Classes. A balance of ${amountText} is pending for ${item.student.full_name} (${item.feeTitles.join(", ") || "Tuition Fee"}). Please deposit the due fee at your earliest convenience via the Student Portal or administrative block (+91 8126180408).`;

        rows.push({
          institute_id: instituteId,
          student_id: studentId,
          recipient_phone: formattedPhone,
          recipient_name: item.student.parent_name || item.student.full_name,
          event_type: "fee_due_reminder",
          template_name:
            item.bucket === "critical_31_plus"
              ? "critical_fee_escalation_31d"
              : "monthly_fee_due_reminder",
          message_body: body,
          parameters: {
            student_name: item.student.full_name,
            total_due: item.totalDue,
            fee_titles: item.feeTitles.join(", "),
            aging_bucket: item.bucket,
            days_overdue: item.maxDaysOverdue,
            month: thisMonth,
          },
          status: queueStatus,
          attempts: 0,
          max_attempts: 3,
          error_message: isLive ? null : "Simulated in test mode (WhatsApp credentials not set).",
          reference_id: `${thisMonth}:${item.bucket}`,
        });
      }

      let queuedCount = 0;
      if (rows.length > 0) {
        const insRes = await this.insertQueueRows(rows);
        if (insRes.error) throw new Error(insRes.error);
        queuedCount = insRes.count;
      }

      return {
        automationName: "Monthly Fee Due Auto-Reminder (1st & 10th)",
        processedCount: studentBalanceMap.size,
        queuedCount,
        details: `Scan complete: Found ${studentBalanceMap.size} eligible students with pending fees. Successfully queued ${queuedCount} personalized WhatsApp fee reminders (${studentBalanceMap.size - queuedCount} skipped due to same-day duplicate guard or missing phone).`,
      };
    } catch (err: any) {
      return {
        automationName: "Monthly Fee Due Auto-Reminder (1st & 10th)",
        processedCount: 0,
        queuedCount: 0,
        details: "Fee due reminder scan failed",
        error: err.message,
      };
    }
  },

  /**
   * 3. Automated Exam Scorecard Dispatch
   * When faculty completes entering marks for weekly or monthly tests,
   * 1-click broadcasts personalized report cards to each student's parent via WhatsApp.
   */
  async broadcastExamScorecards(examId: string): Promise<AutomationExecutionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return {
        automationName: "Automated Exam Scorecard Dispatch",
        processedCount: 0,
        queuedCount: 0,
        details: "Database not configured.",
      };
    }

    try {
      const { data: settings } = await whatsappService.getSettings();
      const instituteId = await requireInstituteId(supabase, {
        explicitInstituteId: settings?.institute_id,
      });

      // 1. Fetch exam metadata scoped to institute
      const { data: exam, error: examErr } = await supabase
        .from("exams")
        .select("id, title, subject, total_marks, exam_date, batches (name)")
        .eq("id", examId)
        .eq("institute_id", instituteId)
        .maybeSingle();

      if (examErr) throw examErr;
      if (!exam) throw new Error("Exam not found");

      const batchName = (exam as any).batches?.name || "Batch";

      // 2. Fetch marks evaluated for this exam
      const { data: marks, error: marksErr } = await supabase
        .from("exam_marks")
        .select(`
          id, student_id, marks_obtained, is_absent, remarks,
          students (id, full_name, admission_no, phone, parent_phone, parent_name)
        `)
        .eq("exam_id", examId)
        .eq("institute_id", instituteId);

      if (marksErr) throw marksErr;
      if (!marks || marks.length === 0) {
        return {
          automationName: "Automated Exam Scorecard Dispatch",
          processedCount: 0,
          queuedCount: 0,
          details: "No student marks recorded for this exam yet.",
        };
      }

      const isLive = Boolean(settings?.is_enabled && settings?.phone_number_id && settings?.has_api_token);
      const queueStatus = isLive ? "pending" : "skipped_test_mode";

      const rows: any[] = [];
      marks.forEach((m: any) => {
        if (!m.students) return;

        const formattedPhone = normalizeWhatsAppPhone(m.students.parent_phone || m.students.phone);
        if (!formattedPhone) return;

        let body = "";
        if (m.is_absent) {
          body = `Dear Parent, ${m.students.full_name} was marked absent for ${exam.title} (${exam.subject}) assessment held on ${exam.exam_date} for ${batchName}. Please contact faculty for re-assessment. Pradeep Classes.`;
        } else {
          const score = Number(m.marks_obtained);
          const max = Number(exam.total_marks);
          const pct = max > 0 ? ((score / max) * 100).toFixed(1) : "0";
          body = `Dear Parent, ${m.students.full_name}'s scorecard for ${exam.title} (${exam.subject}) is evaluated: Score: ${score}/${max} (${pct}%). ${m.remarks ? "Faculty Remarks: " + m.remarks : ""} Pradeep Classes Academic Assessment Desk.`;
        }

        rows.push({
          institute_id: instituteId,
          student_id: m.students.id,
          recipient_phone: formattedPhone,
          recipient_name: m.students.parent_name || m.students.full_name,
          event_type: "exam_scorecard",
          template_name: "exam_scorecard_broadcast",
          message_body: body,
          parameters: {
            exam_title: exam.title,
            subject: exam.subject,
            max_marks: exam.total_marks,
            marks_obtained: m.marks_obtained,
            is_absent: m.is_absent,
          },
          status: queueStatus,
          attempts: 0,
          max_attempts: 3,
          error_message: isLive ? null : "Simulated in test mode (WhatsApp credentials not set).",
          reference_id: examId,
        });
      });

      let queuedCount = 0;
      if (rows.length > 0) {
        const insRes = await this.insertQueueRows(rows);
        if (insRes.error) throw new Error(insRes.error);
        queuedCount = insRes.count;
      }

      return {
        automationName: "Automated Exam Scorecard Dispatch",
        processedCount: marks.length,
        queuedCount,
        details: `Successfully generated and queued ${queuedCount} personalized WhatsApp scorecards for ${exam.title} (${exam.subject}).`,
      };
    } catch (err: any) {
      return {
        automationName: "Automated Exam Scorecard Dispatch",
        processedCount: 0,
        queuedCount: 0,
        details: "Scorecard broadcast failed",
        error: err.message,
      };
    }
  },

  /**
   * 4. Daily Class Diary & Homework Parent Broadcast (7:00 PM)
   * Sends brief daily summary of topics covered in class and homework assigned directly to parents.
   */
  async broadcastDailyDiaryAndHomework(params?: {
    batchId?: string;
    date?: string;
  }): Promise<AutomationExecutionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return {
        automationName: "Daily Class Diary & Homework Parent Broadcast (7:00 PM)",
        processedCount: 0,
        queuedCount: 0,
        details: "Database not configured.",
      };
    }

    try {
      const targetDate = params?.date || getLocalIsoDate();
      const { data: settings } = await whatsappService.getSettings();
      const instituteId = await requireInstituteId(supabase, {
        explicitInstituteId: settings?.institute_id,
      });

      // 1. Fetch class diaries for today scoped to institute
      let diaryQuery = supabase
        .from("class_diaries")
        .select(`
          id, topics_covered, class_sessions!inner(session_date, subject, batch_id, batches(id, name))
        `)
        .eq("institute_id", instituteId)
        .eq("class_sessions.session_date", targetDate);

      if (params?.batchId) {
        diaryQuery = diaryQuery.eq("class_sessions.batch_id", params.batchId);
      }

      const { data: rawSessions, error: sErr } = await diaryQuery;
      if (sErr) throw sErr;
      const sessions = (rawSessions || []).map((row: any) => ({
        ...row,
        batch_id: row.batch_id || row.class_sessions?.batch_id,
        batches: row.batches || row.class_sessions?.batches,
      }));

      // 2. Fetch homework assigned on targetDate (via created_at range)
      const dayStart = `${targetDate}T00:00:00`;
      const dayEnd = `${targetDate}T23:59:59.999`;
      let hwQuery = supabase
        .from("homework")
        .select("id, batch_id, title, description, due_date, batches(name)")
        .eq("institute_id", instituteId)
        .gte("created_at", dayStart)
        .lte("created_at", dayEnd);

      if (params?.batchId) {
        hwQuery = hwQuery.eq("batch_id", params.batchId);
      }

      const { data: homeworks, error: hwErr } = await hwQuery;
      if (hwErr) throw hwErr;

      if ((!sessions || sessions.length === 0) && (!homeworks || homeworks.length === 0)) {
        return {
          automationName: "Daily Class Diary & Homework Parent Broadcast (7:00 PM)",
          processedCount: 0,
          queuedCount: 0,
          details: `No class diary or homework sessions logged for ${targetDate}.`,
        };
      }

      interface BatchSummaryItem {
        batchName: string;
        topics: string[];
        homeworks: string[];
      }
      const batchSummaries = new Map<string, BatchSummaryItem>();
      (sessions || []).forEach((s: any) => {
        const bId = s.batch_id;
        const bName = s.batches?.name || "Academic Batch";
        const cur: BatchSummaryItem = batchSummaries.get(bId) || { batchName: bName, topics: [], homeworks: [] };
        if (s.topics_covered) cur.topics.push(`${s.class_sessions?.subject || "Topic"}: ${s.topics_covered}`);
        batchSummaries.set(bId, cur);
      });

      (homeworks || []).forEach((h: any) => {
        const bId = h.batch_id;
        const bName = h.batches?.name || "Academic Batch";
        const cur: BatchSummaryItem = batchSummaries.get(bId) || { batchName: bName, topics: [], homeworks: [] };
        cur.homeworks.push(`${h.title} (Due: ${h.due_date || "Next Class"})`);
        batchSummaries.set(bId, cur);
      });

      const isLive = Boolean(settings?.is_enabled && settings?.phone_number_id && settings?.has_api_token);
      const queueStatus = isLive ? "pending" : "skipped_test_mode";

      const rows: any[] = [];
      let totalRecipients = 0;

      for (const [batchId, summary] of batchSummaries.entries()) {
        const { data: batchStudents } = await supabase
          .from("students")
          .select("id, full_name, phone, parent_phone, parent_name")
          .eq("institute_id", instituteId)
          .eq("batch_id", batchId)
          .eq("status", "active");

        if (!batchStudents || batchStudents.length === 0) continue;
        totalRecipients += batchStudents.length;

        const topicsText = summary.topics.length > 0 ? summary.topics.join("; ") : "Regular revision & exercises";
        const hwText = summary.homeworks.length > 0 ? summary.homeworks.join("; ") : "Review daily notes";

        const messageBody = `Dear Parent, Daily Academic Digest for ${summary.batchName} (${targetDate}):\nTopics Covered: ${topicsText}\nHomework Assigned: ${hwText}\nPlease monitor your ward's daily revision. Pradeep Classes Academic Faculty.`;

        batchStudents.forEach((student: any) => {
          const formattedPhone = normalizeWhatsAppPhone(student.parent_phone || student.phone);
          if (!formattedPhone) return;

          rows.push({
            institute_id: instituteId,
            student_id: student.id,
            recipient_phone: formattedPhone,
            recipient_name: student.parent_name || student.full_name,
            event_type: "class_diary",
            template_name: "daily_diary_homework_7pm",
            message_body: messageBody,
            parameters: {
              batch_id: batchId,
              batch_name: summary.batchName,
              date: targetDate,
            },
            status: queueStatus,
            attempts: 0,
            max_attempts: 3,
            error_message: isLive ? null : "Simulated in test mode (WhatsApp credentials not set).",
            reference_id: targetDate,
          });
        });
      }

      let queuedCount = 0;
      if (rows.length > 0) {
        const insRes = await this.insertQueueRows(rows);
        if (insRes.error) throw new Error(insRes.error);
        queuedCount = insRes.count;
      }

      return {
        automationName: "Daily Class Diary & Homework Parent Broadcast (7:00 PM)",
        processedCount: totalRecipients,
        queuedCount,
        details: `Compiled digest across ${batchSummaries.size} active batches for ${targetDate}. Successfully queued ${queuedCount} WhatsApp daily summaries to parents.`,
      };
    } catch (err: any) {
      return {
        automationName: "Daily Class Diary & Homework Parent Broadcast (7:00 PM)",
        processedCount: 0,
        queuedCount: 0,
        details: "Daily diary digest broadcast failed",
        error: err.message,
      };
    }
  },

  /**
   * 5. Automated Student Birthday Wishes
   * Automatically detects students celebrating birthdays today and dispatches a warm greeting message.
   */
  async scanAndQueueBirthdayWishes(): Promise<AutomationExecutionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return {
        automationName: "Automated Student Birthday Wishes",
        processedCount: 0,
        queuedCount: 0,
        details: "Database not configured.",
      };
    }

    try {
      const today = new Date();
      const monthDay = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

      const { data: settings } = await whatsappService.getSettings();
      const instituteId = await requireInstituteId(supabase, {
        explicitInstituteId: settings?.institute_id,
      });

      const { data: students, error } = await supabase
        .from("students")
        .select("id, full_name, admission_no, phone, parent_phone, date_of_birth")
        .eq("institute_id", instituteId)
        .not("date_of_birth", "is", null);

      if (error) throw error;

      const birthdayStudents = (students || []).filter((s: any) => {
        if (!s.date_of_birth) return false;
        return String(s.date_of_birth).slice(0, 10).endsWith(monthDay);
      });

      if (birthdayStudents.length === 0) {
        return {
          automationName: "Automated Student Birthday Wishes",
          processedCount: 0,
          queuedCount: 0,
          details: `No student birthdays detected for today (${today.toLocaleDateString("en-IN", { month: "short", day: "numeric" })}).`,
        };
      }

      const isLive = Boolean(
        settings?.is_enabled &&
        settings?.phone_number_id &&
        (settings?.has_api_token || settings?.access_token)
      );
      const queueStatus = isLive ? "pending" : "skipped_test_mode";
      const rows: any[] = [];
      const thisYear = today.getFullYear().toString();

      for (const student of birthdayStudents) {
        const alreadySent = await whatsappService.checkDuplicateNotification(
          student.id,
          "birthday_wishes",
          thisYear
        );
        if (alreadySent) continue;

        const formattedPhone = normalizeWhatsAppPhone(student.phone || student.parent_phone);
        if (!formattedPhone) continue;

        const body = `Happy Birthday to our dear student ${student.full_name}! May you achieve great success and excellence in your studies. Wishing you a wonderful year ahead from the entire Pradeep Classes Faculty & Management Team!`;

        rows.push({
          institute_id: instituteId,
          student_id: student.id,
          recipient_phone: formattedPhone,
          recipient_name: student.full_name,
          event_type: "birthday_wishes",
          template_name: "student_birthday_greeting",
          message_body: body,
          parameters: {
            student_name: student.full_name,
            year: thisYear,
          },
          status: queueStatus,
          attempts: 0,
          max_attempts: 3,
          error_message: isLive ? null : "Simulated in test mode (WhatsApp credentials not set).",
          reference_id: thisYear,
        });
      }

      let queuedCount = 0;
      if (rows.length > 0) {
        const insRes = await this.insertQueueRows(rows);
        if (insRes.error) throw new Error(insRes.error);
        queuedCount = insRes.count;
        if (isLive && queuedCount > 0) {
          await whatsappService.dispatchQueue().catch(() => {});
        }
      }

      return {
        automationName: "Automated Student Birthday Wishes",
        processedCount: birthdayStudents.length,
        queuedCount,
        details: `Detected ${birthdayStudents.length} student birthday celebrant(s) today! Successfully queued ${queuedCount} warm birthday greetings.`,
      };
    } catch (err: any) {
      return {
        automationName: "Automated Student Birthday Wishes",
        processedCount: 0,
        queuedCount: 0,
        details: "Birthday wishes scan encountered an error",
        error: err.message,
      };
    }
  },

  /**
   * 6. Admission Enquiry Follow-up & Demo Invitation WhatsApp Notification
   */
  async triggerEnquiryFollowUpWhatsApp(params: {
    enquiryId: string;
    studentName: string;
    parentName?: string | null;
    phone: string;
    classLevel?: string | null;
    preferredBatch?: string | null;
    status: string;
  }): Promise<{ success: boolean; whatsappWebUrl?: string | null; error?: string }> {
    const formattedPhone = normalizeWhatsAppPhone(params.phone);
    if (!formattedPhone) {
      return { success: false, error: "Enquiry does not have a valid 10-digit WhatsApp mobile number." };
    }

    const recipientLabel = params.parentName?.trim() || params.studentName;
    const trackText = [params.classLevel, params.preferredBatch].filter(Boolean).join(" • ") || "Coaching Track";
    const body =
      params.status === "demo_scheduled"
        ? `Dear ${recipientLabel}, greetings from Pradeep Classes Mathura! Your free demo class for ${params.studentName} (${trackText}) has been scheduled. Please visit our campus 10 minutes prior to the session. For timing confirmation: +91 8126180408.`
        : `Dear ${recipientLabel}, thank you for your admission enquiry at Pradeep Classes Mathura for ${params.studentName} (${trackText}). Our academic counselor is available to guide you through batch timings, fee structure, and demo lectures. Contact: +91 8126180408.`;

    const whatsappWebUrl = whatsappService.buildDirectWhatsAppUrl(params.phone, body);

    if (!isSupabaseConfigured || !supabase) {
      return { success: true, whatsappWebUrl };
    }

    try {
      const { data: settings } = await whatsappService.getSettings();
      const instituteId = await requireInstituteId(supabase, {
        explicitInstituteId: settings?.institute_id,
      });
      const isLive = Boolean(settings?.is_enabled && settings?.phone_number_id && settings?.has_api_token);
      const queueStatus = isLive ? "pending" : "skipped_test_mode";

      const insRes = await this.insertQueueRows([
        {
          institute_id: instituteId,
          student_id: null,
          recipient_phone: formattedPhone,
          recipient_name: recipientLabel,
          event_type: "announcement",
          template_name: params.status === "demo_scheduled" ? "enquiry_demo_invite" : "enquiry_welcome_followup",
          message_body: body,
          parameters: {
            enquiry_id: params.enquiryId,
            student_name: params.studentName,
            class_level: params.classLevel,
            status: params.status,
          },
          status: queueStatus,
          attempts: 0,
          max_attempts: 3,
          error_message: isLive ? null : "Simulated in test mode (WhatsApp credentials not set).",
          reference_id: params.enquiryId,
        },
      ]);

      if (insRes.error) throw new Error(insRes.error);
      return { success: true, whatsappWebUrl };
    } catch (err: any) {
      return { success: false, whatsappWebUrl, error: err?.message || "Failed to queue enquiry WhatsApp message." };
    }
  },
};
