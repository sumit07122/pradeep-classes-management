export type LedgerTabFilter = "all" | "fees" | "incomes" | "expenses";

export interface FeeTotalsResult {
  grossAmount: number;
  concession: number;
  netAmount: number;
  paidAmount: number;
  balanceDue: number;
}

export function computeNetFeeTotals(row: {
  amount?: number | string | null;
  paid_amount?: number | string | null;
  discount_amount?: number | string | null;
  concession_amount?: number | string | null;
}): FeeTotalsResult {
  const grossAmount = Math.max(0, Number(row.amount || 0));
  const concession = Math.max(
    0,
    Number(row.discount_amount || 0),
    Number(row.concession_amount || 0)
  );
  const netAmount = Math.max(0, grossAmount - concession);
  const paidAmount = Math.max(0, Number(row.paid_amount || 0));
  const balanceDue = Math.max(0, netAmount - paidAmount);
  return {
    grossAmount,
    concession,
    netAmount,
    paidAmount,
    balanceDue,
  };
}

export interface UnifiedLedgerEntry {
  id: string;
  kind: "fee" | "income" | "expense";
  direction: "in" | "out";
  sortDate: string;
  sortTimestamp: number;
  title: string;
  subtitle: string;
  categoryLabel: string;
  modeOrParty: string;
  amount: number;
  statusLabel: string;
  isReversed: boolean;
}

export function buildUnifiedLedgerEntries(
  recentPayments: any[] = [],
  recentIncomes: any[] = [],
  recentExpenses: any[] = [],
  tab: LedgerTabFilter = "all"
): UnifiedLedgerEntry[] {
  const entries: UnifiedLedgerEntry[] = [];

  if (tab === "all" || tab === "fees") {
    for (const fp of recentPayments) {
      const sortDate = String(fp.payment_date || fp.created_at || "").slice(0, 10);
      const sortTimestamp = fp.created_at ? Date.parse(fp.created_at) || 0 : Date.parse(sortDate) || 0;
      const isReversal = Boolean(fp.is_reversal);
      const studentName = fp.student_name || (fp.students as any)?.full_name || "Student";
      const admPart = fp.admission_no ? ` (${fp.admission_no})` : "";
      const receiptPart = fp.receipt_no ? ` — Receipt ${fp.receipt_no}` : "";
      entries.push({
        id: `fp-${fp.id}`,
        kind: "fee",
        direction: isReversal ? "out" : "in",
        sortDate,
        sortTimestamp,
        title: `${studentName}${admPart}`,
        subtitle: receiptPart ? `Receipt ${fp.receipt_no}` : "Tuition Fee",
        categoryLabel: isReversal ? "Fee Reversal" : "Tuition Fee",
        modeOrParty: String(fp.payment_mode || "cash").replace(/_/g, " ").toUpperCase(),
        amount: Math.abs(Number(fp.amount || 0)),
        statusLabel: isReversal ? "Reversed" : "Collected",
        isReversed: isReversal,
      });
    }
  }

  if (tab === "all" || tab === "incomes") {
    for (const inc of recentIncomes) {
      const sortDate = String(inc.income_date || inc.created_at || "").slice(0, 10);
      const sortTimestamp = inc.created_at ? Date.parse(inc.created_at) || 0 : Date.parse(sortDate) || 0;
      const isReversed = inc.status === "reversed";
      const sourceLabel = String(inc.source_type || inc.source || "Direct Income").replace(/_/g, " ");
      entries.push({
        id: `inc-${inc.id}`,
        kind: "income",
        direction: isReversed ? "out" : "in",
        sortDate,
        sortTimestamp,
        title: inc.description || sourceLabel,
        subtitle: inc.transaction_reference || "Direct income",
        categoryLabel: sourceLabel,
        modeOrParty: String(inc.payment_method || inc.payment_mode || "cash").replace(/_/g, " ").toUpperCase(),
        amount: Math.abs(Number(inc.amount || 0)),
        statusLabel: inc.status || "Completed",
        isReversed,
      });
    }
  }

  if (tab === "all" || tab === "expenses") {
    for (const exp of recentExpenses) {
      const sortDate = String(exp.expense_date || exp.created_at || "").slice(0, 10);
      const sortTimestamp = exp.created_at ? Date.parse(exp.created_at) || 0 : Date.parse(sortDate) || 0;
      const isReversed = exp.status === "reversed";
      const vendorPrefix = exp.vendor_name ? `${exp.vendor_name} — ` : "";
      entries.push({
        id: `exp-${exp.id}`,
        kind: "expense",
        direction: "out",
        sortDate,
        sortTimestamp,
        title: `${vendorPrefix}${exp.description || exp.title || "Operational expense"}`,
        subtitle: exp.vendor_name || exp.paid_to || "Institute Expense",
        categoryLabel: String(exp.category || "Expense").replace(/_/g, " "),
        modeOrParty: String(exp.payment_method || exp.payment_mode || "cash").replace(/_/g, " ").toUpperCase(),
        amount: Math.abs(Number(exp.amount || 0)),
        statusLabel: exp.status || "Approved",
        isReversed,
      });
    }
  }

  return entries.sort((a, b) => {
    if (b.sortDate !== a.sortDate) {
      return b.sortDate.localeCompare(a.sortDate);
    }
    return b.sortTimestamp - a.sortTimestamp;
  });
}

const TEACHER_ALLOWED_PREFIXES = [
  "/dashboard",
  "/batches",
  "/attendance",
  "/academics",
  "/diary",
  "/timetable",
  "/materials",
  "/announcements",
  "/settings",
  "/menu",
];

const STUDENT_ALLOWED_PREFIXES = [
  "/portal",
  "/diary",
  "/timetable",
  "/materials",
  "/announcements",
  "/settings",
  "/menu",
];

const ACCOUNTANT_ALLOWED_PREFIXES = [
  "/finance",
  "/fees",
  "/reports",
  "/settings",
  "/menu",
];

const MANAGER_ALLOWED_PREFIXES = [
  "/dashboard",
  "/students",
  "/enquiries",
  "/teachers",
  "/batches",
  "/attendance",
  "/academics",
  "/diary",
  "/timetable",
  "/materials",
  "/announcements",
  "/reports",
  "/settings",
  "/menu",
];

export function resolveWorkspacePath(
  role: string | null | undefined,
  from?: string
): string {
  const safeFrom =
    from &&
    from !== "/" &&
    from !== "/login" &&
    from !== "/unauthorized" &&
    from !== "/config-error"
      ? from
      : "";

  if (role === "student") {
    return safeFrom && STUDENT_ALLOWED_PREFIXES.some((p) => safeFrom.startsWith(p))
      ? safeFrom
      : "/portal";
  }

  if (role === "accountant" || role === "finance_officer") {
    return safeFrom && ACCOUNTANT_ALLOWED_PREFIXES.some((p) => safeFrom.startsWith(p))
      ? safeFrom
      : "/finance";
  }

  if (role === "teacher") {
    return safeFrom && TEACHER_ALLOWED_PREFIXES.some((p) => safeFrom.startsWith(p))
      ? safeFrom
      : "/dashboard";
  }

  if (role === "manager") {
    return safeFrom && MANAGER_ALLOWED_PREFIXES.some((p) => safeFrom.startsWith(p))
      ? safeFrom
      : "/dashboard";
  }

  if (role === "admin") {
    if (safeFrom && !safeFrom.startsWith("/portal") && !safeFrom.startsWith("/migration")) {
      return safeFrom;
    }
    return "/dashboard";
  }

  // Unknown or unprovisioned role fails closed
  return "/unauthorized";
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value?: string | null): boolean {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

export function sanitizeOptionalUuid(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return UUID_REGEX.test(trimmed) ? trimmed : null;
}
