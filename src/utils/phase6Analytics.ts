import type { FeeRecord } from "../types/fees";
import type { Exam, ExamMark, StudentExamResult } from "../types/academics";
import type {
  InstituteIncome,
  InstituteExpense,
  RecentFeePaymentRow,
} from "../types/finance";
import type { AdmissionEnquiry } from "../services/enquiryService";
import { getLocalIsoDate } from "./dateHelpers";

export type FeeReminderCadence =
  | "all_pending"
  | "upcoming_due"
  | "current_due"
  | "overdue_8_to_30"
  | "critical_31_plus";

export interface FeeReminderCandidate {
  record_id: string;
  student_id: string;
  student_name: string;
  admission_no: string;
  batch_name: string;
  fee_title: string;
  due_date: string;
  days_overdue: number;
  amount_due: number;
  bucket: Exclude<FeeReminderCadence, "all_pending"> | "unscheduled_due";
  cadence_label: string;
  parent_name?: string;
  parent_phone?: string;
  student_phone?: string;
  preferred_phone: string | null;
  message_body: string;
  whatsapp_web_url: string | null;
}

export interface FeeAgingBucketSummary {
  bucket: Exclude<FeeReminderCadence, "all_pending"> | "unscheduled_due";
  label: string;
  count: number;
  totalAmount: number;
  sharePercent: number;
}

export interface FeeReceivablesAgingReport {
  totalOutstanding: number;
  totalOverdue: number;
  overdueInvoicesCount: number;
  distinctStudentsWithDues: number;
  buckets: FeeAgingBucketSummary[];
  candidates: FeeReminderCandidate[];
}

export function normalizeWhatsAppE164(raw?: string | null): string | null {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppDirectLink(
  rawPhone?: string | null,
  message?: string
): string | null {
  const normalized = normalizeWhatsAppE164(rawPhone);
  if (!normalized) return null;
  const textParam = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${normalized}${textParam}`;
}

export function calculateDaysOverdue(
  dueDateStr?: string | null,
  referenceDateStr?: string
): number {
  if (!dueDateStr || !/^\d{4}-\d{2}-\d{2}/.test(dueDateStr)) return 0;
  const refStr = referenceDateStr || getLocalIsoDate();
  const dueMs = Date.parse(`${dueDateStr.slice(0, 10)}T00:00:00Z`);
  const refMs = Date.parse(`${refStr.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(dueMs) || !Number.isFinite(refMs)) return 0;
  return Math.round((refMs - dueMs) / (1000 * 60 * 60 * 24));
}

export function buildAutomatedFeeReminderMessage(params: {
  studentName: string;
  parentName?: string;
  feeTitle: string;
  amountDue: number;
  dueDate?: string;
  daysOverdue: number;
  bucket: FeeReminderCandidate["bucket"];
}): string {
  const greetingName = params.parentName?.trim() || "Parent";
  const amountFormatted = `₹${Math.round(params.amountDue).toLocaleString("en-IN")}`;
  const dueText = params.dueDate ? params.dueDate.slice(0, 10) : "Immediate";

  if (params.bucket === "upcoming_due") {
    return `Dear ${greetingName}, courtesy reminder from Pradeep Classes: Tuition fee of ${amountFormatted} (${params.feeTitle}) for ${params.studentName} is scheduled for due date ${dueText}. You may settle via the Student Portal or coaching reception. Thank you!`;
  }
  if (params.bucket === "critical_31_plus") {
    return `URGENT FEE NOTICE — Pradeep Classes: Dear ${greetingName}, an overdue tuition balance of ${amountFormatted} (${params.feeTitle}) for ${params.studentName} has been pending for ${params.daysOverdue} days (Due: ${dueText}). Kindly clear the dues immediately at the administrative office or via UPI to avoid academic hold. Contact: +91 8126180408.`;
  }
  if (params.bucket === "overdue_8_to_30") {
    return `Dear ${greetingName}, official follow-up from Pradeep Classes: A fee balance of ${amountFormatted} (${params.feeTitle}) for ${params.studentName} is overdue by ${params.daysOverdue} days (Due: ${dueText}). Please arrange payment at your earliest convenience. Contact: +91 8126180408.`;
  }
  return `Dear ${greetingName}, fee reminder from Pradeep Classes: A balance of ${amountFormatted} (${params.feeTitle}) is due for ${params.studentName} (Due date: ${dueText}). Kindly deposit via authorized UPI/Cash at the coaching desk.`;
}

export function computeFeeReceivablesAgingAndReminders(
  records: FeeRecord[],
  referenceDateStr?: string
): FeeReceivablesAgingReport {
  const refDate = referenceDateStr || getLocalIsoDate();
  const bucketTotals: Record<
    FeeReminderCandidate["bucket"],
    { label: string; count: number; totalAmount: number }
  > = {
    upcoming_due: { label: "Upcoming (Due in 1–7 Days)", count: 0, totalAmount: 0 },
    current_due: { label: "Current Due (0–7 Days)", count: 0, totalAmount: 0 },
    overdue_8_to_30: { label: "Overdue (8–30 Days)", count: 0, totalAmount: 0 },
    critical_31_plus: { label: "Critical Overdue (31+ Days)", count: 0, totalAmount: 0 },
    unscheduled_due: { label: "Future Scheduled (>7 Days)", count: 0, totalAmount: 0 },
  };

  const candidates: FeeReminderCandidate[] = [];
  const studentSet = new Set<string>();
  let totalOutstanding = 0;
  let totalOverdue = 0;
  let overdueInvoicesCount = 0;

  for (const r of records) {
    const netAmount = Math.max(
      0,
      Number(r.amount || 0) - Number(r.concession_amount ?? r.discount_amount ?? 0)
    );
    const balanceDue =
      r.balance_due !== undefined && r.balance_due !== null
        ? Number(r.balance_due)
        : Math.max(0, netAmount - Number(r.paid_amount || 0));

    if (balanceDue <= 0 || r.status === "paid") continue;

    totalOutstanding += balanceDue;
    if (r.student_id) studentSet.add(r.student_id);

    const hasValidDue = Boolean(r.due_date && /^\d{4}-\d{2}-\d{2}/.test(r.due_date));
    const daysOverdue = hasValidDue ? calculateDaysOverdue(r.due_date, refDate) : 0;

    let bucket: FeeReminderCandidate["bucket"] = "current_due";
    let cadenceLabel = "1st / 10th Standard Reminder";

    if (!hasValidDue || daysOverdue < -7) {
      bucket = "unscheduled_due";
      cadenceLabel = "Future Installment";
    } else if (daysOverdue < 0 && daysOverdue >= -7) {
      bucket = "upcoming_due";
      cadenceLabel = `Due in ${Math.abs(daysOverdue)}d (Pre-Due Alert)`;
    } else if (daysOverdue >= 0 && daysOverdue <= 7) {
      bucket = "current_due";
      cadenceLabel = daysOverdue === 0 ? "Due Today" : `${daysOverdue}d Overdue`;
    } else if (daysOverdue >= 8 && daysOverdue <= 30) {
      bucket = "overdue_8_to_30";
      cadenceLabel = `${daysOverdue}d Overdue (Follow-up)`;
    } else {
      bucket = "critical_31_plus";
      cadenceLabel = `${daysOverdue}d Overdue (Escalation)`;
    }

    if (daysOverdue > 0 || r.status === "overdue") {
      totalOverdue += balanceDue;
      overdueInvoicesCount += 1;
    }

    bucketTotals[bucket].count += 1;
    bucketTotals[bucket].totalAmount += balanceDue;

    const studentName = r.student_name || "Student";
    const feeTitle = r.title || "Academic Tuition Fee";
    const messageBody = buildAutomatedFeeReminderMessage({
      studentName,
      parentName: r.parent_name,
      feeTitle,
      amountDue: balanceDue,
      dueDate: r.due_date,
      daysOverdue,
      bucket,
    });

    const preferredRawPhone = r.parent_phone || r.student_phone || null;
    const normalizedPhone = normalizeWhatsAppE164(preferredRawPhone);

    candidates.push({
      record_id: r.id,
      student_id: r.student_id,
      student_name: studentName,
      admission_no: r.admission_no || "—",
      batch_name: r.batch_name || "General Batch",
      fee_title: feeTitle,
      due_date: r.due_date || "—",
      days_overdue: daysOverdue,
      amount_due: balanceDue,
      bucket,
      cadence_label: cadenceLabel,
      parent_name: r.parent_name,
      parent_phone: r.parent_phone,
      student_phone: r.student_phone,
      preferred_phone: normalizedPhone,
      message_body: messageBody,
      whatsapp_web_url: buildWhatsAppDirectLink(preferredRawPhone, messageBody),
    });
  }

  candidates.sort((a, b) => b.days_overdue - a.days_overdue || b.amount_due - a.amount_due);

  const orderedKeys: FeeReminderCandidate["bucket"][] = [
    "critical_31_plus",
    "overdue_8_to_30",
    "current_due",
    "upcoming_due",
    "unscheduled_due",
  ];

  const buckets: FeeAgingBucketSummary[] = orderedKeys.map((k) => ({
    bucket: k,
    label: bucketTotals[k].label,
    count: bucketTotals[k].count,
    totalAmount: bucketTotals[k].totalAmount,
    sharePercent:
      totalOutstanding > 0
        ? Math.round((bucketTotals[k].totalAmount / totalOutstanding) * 1000) / 10
        : 0,
  }));

  return {
    totalOutstanding,
    totalOverdue,
    overdueInvoicesCount,
    distinctStudentsWithDues: studentSet.size,
    buckets,
    candidates,
  };
}

export interface BatchFeeRealizationRow {
  batch_name: string;
  invoices_count: number;
  gross_billed: number;
  concessions: number;
  net_billed: number;
  collected: number;
  pending: number;
  realization_rate: number;
}

export interface PaymentModeVelocityRow {
  mode: string;
  transactions_count: number;
  total_amount: number;
  share_percent: number;
}

export interface FinancialAnalyticsReport {
  grossRevenue: number;
  tuitionCollected: number;
  otherIncomeTotal: number;
  totalExpenses: number;
  netOperatingSurplus: number;
  operatingMarginPercent: number;
  expenseRatioPercent: number;
  collectionEfficiencyPercent: number;
  batchRealization: BatchFeeRealizationRow[];
  paymentModeVelocity: PaymentModeVelocityRow[];
  aging: FeeReceivablesAgingReport;
}

export function computeFinancialAnalytics(params: {
  feeRecords: FeeRecord[];
  feePayments?: RecentFeePaymentRow[];
  incomes?: InstituteIncome[];
  expenses?: InstituteExpense[];
  referenceDateStr?: string;
}): FinancialAnalyticsReport {
  const { feeRecords, feePayments = [], incomes = [], expenses = [], referenceDateStr } = params;
  const aging = computeFeeReceivablesAgingAndReminders(feeRecords, referenceDateStr);

  const batchMap = new Map<
    string,
    {
      invoices_count: number;
      gross_billed: number;
      concessions: number;
      net_billed: number;
      collected: number;
      pending: number;
    }
  >();

  let totalNetBilled = 0;
  let totalTuitionCollected = 0;

  for (const r of feeRecords) {
    const batchName = r.batch_name || "General / Unassigned";
    const gross = Math.max(0, Number(r.amount || 0));
    const disc = Math.max(0, Number(r.concession_amount ?? r.discount_amount ?? 0));
    const net = Math.max(0, gross - disc);
    const paid = Math.max(0, Number(r.paid_amount || 0));
    const due =
      r.balance_due !== undefined && r.balance_due !== null
        ? Math.max(0, Number(r.balance_due))
        : Math.max(0, net - paid);

    totalNetBilled += net;
    totalTuitionCollected += paid;

    const cur = batchMap.get(batchName) || {
      invoices_count: 0,
      gross_billed: 0,
      concessions: 0,
      net_billed: 0,
      collected: 0,
      pending: 0,
    };
    cur.invoices_count += 1;
    cur.gross_billed += gross;
    cur.concessions += disc;
    cur.net_billed += net;
    cur.collected += paid;
    cur.pending += due;
    batchMap.set(batchName, cur);
  }

  const batchRealization: BatchFeeRealizationRow[] = Array.from(batchMap.entries())
    .map(([batch_name, v]) => ({
      batch_name,
      ...v,
      realization_rate:
        v.net_billed > 0 ? Math.round((v.collected / v.net_billed) * 1000) / 10 : 100,
    }))
    .sort((a, b) => b.net_billed - a.net_billed);

  // Payment mode breakdown (from feePayments if provided, else fallback to paid feeRecords)
  const modeMap = new Map<string, { count: number; amount: number }>();
  let totalPaymentVolume = 0;

  if (feePayments.length > 0) {
    for (const p of feePayments) {
      const amt = Math.max(0, Number(p.amount || 0));
      if (amt <= 0) continue;
      const mode = String(p.payment_mode || "cash").toUpperCase();
      const cur = modeMap.get(mode) || { count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += amt;
      totalPaymentVolume += amt;
      modeMap.set(mode, cur);
    }
  } else {
    for (const r of feeRecords) {
      const amt = Math.max(0, Number(r.paid_amount || 0));
      if (amt <= 0) continue;
      const mode = String(r.payment_mode || "cash").toUpperCase();
      const cur = modeMap.get(mode) || { count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += amt;
      totalPaymentVolume += amt;
      modeMap.set(mode, cur);
    }
  }

  const paymentModeVelocity: PaymentModeVelocityRow[] = Array.from(modeMap.entries())
    .map(([mode, v]) => ({
      mode,
      transactions_count: v.count,
      total_amount: v.amount,
      share_percent:
        totalPaymentVolume > 0 ? Math.round((v.amount / totalPaymentVolume) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.total_amount - a.total_amount);

  const otherIncomeTotal = incomes
    .filter((i) => (i as any).status !== "reversed")
    .reduce((acc, i) => acc + Math.max(0, Number(i.amount || 0)), 0);

  const totalExpenses = expenses
    .filter((e) => (e as any).status !== "reversed")
    .reduce((acc, e) => acc + Math.max(0, Number(e.amount || 0)), 0);

  const grossRevenue = totalTuitionCollected + otherIncomeTotal;
  const netOperatingSurplus = grossRevenue - totalExpenses;
  const operatingMarginPercent =
    grossRevenue > 0 ? Math.round((netOperatingSurplus / grossRevenue) * 1000) / 10 : 0;
  const expenseRatioPercent =
    grossRevenue > 0 ? Math.round((totalExpenses / grossRevenue) * 1000) / 10 : 0;
  const collectionEfficiencyPercent =
    totalNetBilled > 0
      ? Math.round((totalTuitionCollected / totalNetBilled) * 1000) / 10
      : 100;

  return {
    grossRevenue,
    tuitionCollected: totalTuitionCollected,
    otherIncomeTotal,
    totalExpenses,
    netOperatingSurplus,
    operatingMarginPercent,
    expenseRatioPercent,
    collectionEfficiencyPercent,
    batchRealization,
    paymentModeVelocity,
    aging,
  };
}

export interface AttendanceTierSummary {
  tier: "exemplary" | "compliant" | "watchlist" | "critical";
  label: string;
  thresholdLabel: string;
  count: number;
  sharePercent: number;
}

export interface AttendanceAnalyticsReport {
  totalTrackedStudents: number;
  averageAttendanceRate: number;
  compliantCount: number;
  defaulterCount: number;
  criticalCount: number;
  tiers: AttendanceTierSummary[];
}

export function computeAttendanceAnalytics(
  items: {
    attendance_percentage?: number;
    status?: string;
  }[]
): AttendanceAnalyticsReport {
  const total = items.length;
  if (total === 0) {
    return {
      totalTrackedStudents: 0,
      averageAttendanceRate: 100,
      compliantCount: 0,
      defaulterCount: 0,
      criticalCount: 0,
      tiers: [
        { tier: "exemplary", label: "Exemplary", thresholdLabel: "≥ 90%", count: 0, sharePercent: 0 },
        { tier: "compliant", label: "Compliant", thresholdLabel: "75% – 89.9%", count: 0, sharePercent: 0 },
        { tier: "watchlist", label: "Watchlist", thresholdLabel: "60% – 74.9%", count: 0, sharePercent: 0 },
        { tier: "critical", label: "Critical Risk", thresholdLabel: "< 60%", count: 0, sharePercent: 0 },
      ],
    };
  }

  let sumPct = 0;
  let exemplary = 0;
  let compliant = 0;
  let watchlist = 0;
  let critical = 0;

  for (const item of items) {
    const pct =
      item.attendance_percentage !== undefined && item.attendance_percentage !== null
        ? Number(item.attendance_percentage)
        : item.status === "absent"
        ? 0
        : 100;
    const clamped = Math.max(0, Math.min(100, pct));
    sumPct += clamped;

    if (clamped >= 90) exemplary += 1;
    else if (clamped >= 75) compliant += 1;
    else if (clamped >= 60) watchlist += 1;
    else critical += 1;
  }

  const avg = Math.round((sumPct / total) * 10) / 10;

  return {
    totalTrackedStudents: total,
    averageAttendanceRate: avg,
    compliantCount: exemplary + compliant,
    defaulterCount: watchlist + critical,
    criticalCount: critical,
    tiers: [
      {
        tier: "exemplary",
        label: "Exemplary",
        thresholdLabel: "≥ 90%",
        count: exemplary,
        sharePercent: Math.round((exemplary / total) * 1000) / 10,
      },
      {
        tier: "compliant",
        label: "Compliant",
        thresholdLabel: "75% – 89.9%",
        count: compliant,
        sharePercent: Math.round((compliant / total) * 1000) / 10,
      },
      {
        tier: "watchlist",
        label: "Watchlist",
        thresholdLabel: "60% – 74.9%",
        count: watchlist,
        sharePercent: Math.round((watchlist / total) * 1000) / 10,
      },
      {
        tier: "critical",
        label: "Critical Risk",
        thresholdLabel: "< 60%",
        count: critical,
        sharePercent: Math.round((critical / total) * 1000) / 10,
      },
    ],
  };
}

export interface SubjectPerformanceSummary {
  subject: string;
  assessmentsCount: number;
  averagePercentage: number;
  highestPercentage: number;
  lowestPercentage: number;
  passRatePercent: number;
}

export interface GradeBucketSummary {
  grade: "A+" | "A" | "B" | "C" | "D" | "F" | "ABS";
  label: string;
  count: number;
  sharePercent: number;
}

export interface AcademicPerformanceReport {
  totalEvaluations: number;
  overallAveragePercentage: number;
  overallPassRatePercent: number;
  topScorePercentage: number;
  subjectBreakdown: SubjectPerformanceSummary[];
  gradeDistribution: GradeBucketSummary[];
}

export function resolveAcademicGrade(
  percentage: number,
  passingPercent = 40,
  isAbsent = false
): GradeBucketSummary["grade"] {
  if (isAbsent) return "ABS";
  if (percentage < passingPercent) return "F";
  if (percentage >= 90) return "A+";
  if (percentage >= 80) return "A";
  if (percentage >= 70) return "B";
  if (percentage >= 55) return "C";
  return "D";
}

export function computeAcademicPerformanceAnalytics(params: {
  examResults?: StudentExamResult[];
  exam?: Exam | null;
  scorecardMarks?: ExamMark[];
}): AcademicPerformanceReport {
  const { examResults = [], exam, scorecardMarks = [] } = params;

  const normalizedRows: {
    subject: string;
    percentage: number;
    passingPercent: number;
    isAbsent: boolean;
  }[] = [];

  if (exam && scorecardMarks.length > 0) {
    const maxMarks = Math.max(1, Number(exam.total_marks || 100));
    const passPct = (Number(exam.passing_marks ?? 40) / maxMarks) * 100;
    for (const m of scorecardMarks) {
      const isAbs = Boolean(m.is_absent);
      const pct = isAbs ? 0 : (Math.max(0, Number(m.marks_obtained || 0)) / maxMarks) * 100;
      normalizedRows.push({
        subject: exam.subject || "General",
        percentage: Math.round(pct * 10) / 10,
        passingPercent: passPct,
        isAbsent: isAbs,
      });
    }
  } else {
    for (const r of examResults) {
      const maxMarks = Math.max(1, Number(r.total_marks || 100));
      const isAbs = Boolean(r.is_absent);
      const pct =
        r.percentage !== undefined && r.percentage !== null
          ? Number(r.percentage)
          : isAbs
          ? 0
          : (Math.max(0, Number(r.marks_obtained || 0)) / maxMarks) * 100;
      normalizedRows.push({
        subject: r.subject || "General",
        percentage: Math.round(pct * 10) / 10,
        passingPercent: 40,
        isAbsent: isAbs,
      });
    }
  }

  const totalEvaluations = normalizedRows.length;
  const gradeCounts: Record<GradeBucketSummary["grade"], number> = {
    "A+": 0,
    A: 0,
    B: 0,
    C: 0,
    D: 0,
    F: 0,
    ABS: 0,
  };

  const subjectMap = new Map<
    string,
    {
      count: number;
      presentCount: number;
      sumPct: number;
      maxPct: number;
      minPct: number;
      passCount: number;
    }
  >();

  let presentTotal = 0;
  let sumOverallPct = 0;
  let overallPassCount = 0;
  let topScorePercentage = 0;

  for (const row of normalizedRows) {
    const grade = resolveAcademicGrade(row.percentage, row.passingPercent, row.isAbsent);
    gradeCounts[grade] += 1;

    const sub = subjectMap.get(row.subject) || {
      count: 0,
      presentCount: 0,
      sumPct: 0,
      maxPct: 0,
      minPct: 100,
      passCount: 0,
    };
    sub.count += 1;

    if (!row.isAbsent) {
      presentTotal += 1;
      sumOverallPct += row.percentage;
      if (row.percentage > topScorePercentage) topScorePercentage = row.percentage;

      sub.presentCount += 1;
      sub.sumPct += row.percentage;
      if (row.percentage > sub.maxPct) sub.maxPct = row.percentage;
      if (row.percentage < sub.minPct) sub.minPct = row.percentage;

      if (row.percentage >= row.passingPercent) {
        overallPassCount += 1;
        sub.passCount += 1;
      }
    }
    subjectMap.set(row.subject, sub);
  }

  const subjectBreakdown: SubjectPerformanceSummary[] = Array.from(subjectMap.entries())
    .map(([subject, s]) => ({
      subject,
      assessmentsCount: s.count,
      averagePercentage:
        s.presentCount > 0 ? Math.round((s.sumPct / s.presentCount) * 10) / 10 : 0,
      highestPercentage: s.presentCount > 0 ? Math.round(s.maxPct * 10) / 10 : 0,
      lowestPercentage: s.presentCount > 0 ? Math.round(s.minPct * 10) / 10 : 0,
      passRatePercent:
        s.presentCount > 0 ? Math.round((s.passCount / s.presentCount) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.averagePercentage - a.averagePercentage);

  const gradeLabels: { grade: GradeBucketSummary["grade"]; label: string }[] = [
    { grade: "A+", label: "A+ (90–100%)" },
    { grade: "A", label: "A (80–89%)" },
    { grade: "B", label: "B (70–79%)" },
    { grade: "C", label: "C (55–69%)" },
    { grade: "D", label: "D (40–54%)" },
    { grade: "F", label: "Below Passing" },
    { grade: "ABS", label: "Absent" },
  ];

  const gradeDistribution: GradeBucketSummary[] = gradeLabels.map(({ grade, label }) => ({
    grade,
    label,
    count: gradeCounts[grade],
    sharePercent:
      totalEvaluations > 0
        ? Math.round((gradeCounts[grade] / totalEvaluations) * 1000) / 10
        : 0,
  }));

  return {
    totalEvaluations,
    overallAveragePercentage:
      presentTotal > 0 ? Math.round((sumOverallPct / presentTotal) * 10) / 10 : 0,
    overallPassRatePercent:
      presentTotal > 0 ? Math.round((overallPassCount / presentTotal) * 1000) / 10 : 0,
    topScorePercentage: Math.round(topScorePercentage * 10) / 10,
    subjectBreakdown,
    gradeDistribution,
  };
}

export interface EnquirySourceSummary {
  source: string;
  totalLeads: number;
  enrolledCount: number;
  activePipelineCount: number;
  conversionRatePercent: number;
}

export interface EnquiryClassDemandRow {
  classLevel: string;
  totalLeads: number;
  enrolledCount: number;
}

export interface EnquiryFunnelAnalyticsReport {
  totalLeads: number;
  newCount: number;
  contactedCount: number;
  demoScheduledCount: number;
  enrolledCount: number;
  closedCount: number;
  activePipelineCount: number;
  contactEngagementRatePercent: number;
  demoBookingRatePercent: number;
  enrollmentConversionRatePercent: number;
  sourceAttribution: EnquirySourceSummary[];
  classDemand: EnquiryClassDemandRow[];
}

export function computeEnquiryFunnelAnalytics(
  enquiries: AdmissionEnquiry[]
): EnquiryFunnelAnalyticsReport {
  const totalLeads = enquiries.length;
  let newCount = 0;
  let contactedCount = 0;
  let demoScheduledCount = 0;
  let enrolledCount = 0;
  let closedCount = 0;

  const sourceMap = new Map<
    string,
    { total: number; enrolled: number; active: number }
  >();
  const classMap = new Map<string, { total: number; enrolled: number }>();

  for (const e of enquiries) {
    if (e.status === "new") newCount += 1;
    else if (e.status === "contacted") contactedCount += 1;
    else if (e.status === "demo_scheduled") demoScheduledCount += 1;
    else if (e.status === "enrolled") enrolledCount += 1;
    else if (e.status === "closed") closedCount += 1;

    const bracketMatch = (e.message || "").match(/^\[([^\]]+)\]/);
    const rawSource = (
      bracketMatch?.[1] ||
      (e as any).source ||
      e.source_page ||
      "Walk-in / Campus Visit"
    ).trim();
    const normSource =
      rawSource === "public_website" || rawSource === "/" || rawSource === "/courses" || rawSource === "/contact"
        ? "Public Website Enquiry"
        : rawSource === "/enquiries"
        ? "Walk-in / Campus Visit"
        : rawSource;
    const sCur = sourceMap.get(normSource) || { total: 0, enrolled: 0, active: 0 };
    sCur.total += 1;
    if (e.status === "enrolled") sCur.enrolled += 1;
    if (e.status === "new" || e.status === "contacted" || e.status === "demo_scheduled") {
      sCur.active += 1;
    }
    sourceMap.set(normSource, sCur);

    const cls = (e.class_level || "General").trim();
    const cCur = classMap.get(cls) || { total: 0, enrolled: 0 };
    cCur.total += 1;
    if (e.status === "enrolled") cCur.enrolled += 1;
    classMap.set(cls, cCur);
  }

  const activePipelineCount = newCount + contactedCount + demoScheduledCount;
  const engagedCount = contactedCount + demoScheduledCount + enrolledCount;
  const demoOrEnrolledCount = demoScheduledCount + enrolledCount;

  const contactEngagementRatePercent =
    totalLeads > 0 ? Math.round((engagedCount / totalLeads) * 1000) / 10 : 0;
  const demoBookingRatePercent =
    totalLeads > 0 ? Math.round((demoOrEnrolledCount / totalLeads) * 1000) / 10 : 0;
  const enrollmentConversionRatePercent =
    totalLeads > 0 ? Math.round((enrolledCount / totalLeads) * 1000) / 10 : 0;

  const sourceAttribution: EnquirySourceSummary[] = Array.from(sourceMap.entries())
    .map(([source, v]) => ({
      source,
      totalLeads: v.total,
      enrolledCount: v.enrolled,
      activePipelineCount: v.active,
      conversionRatePercent:
        v.total > 0 ? Math.round((v.enrolled / v.total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.totalLeads - a.totalLeads);

  const classDemand: EnquiryClassDemandRow[] = Array.from(classMap.entries())
    .map(([classLevel, v]) => ({
      classLevel,
      totalLeads: v.total,
      enrolledCount: v.enrolled,
    }))
    .sort((a, b) => b.totalLeads - a.totalLeads);

  return {
    totalLeads,
    newCount,
    contactedCount,
    demoScheduledCount,
    enrolledCount,
    closedCount,
    activePipelineCount,
    contactEngagementRatePercent,
    demoBookingRatePercent,
    enrollmentConversionRatePercent,
    sourceAttribution,
    classDemand,
  };
}
