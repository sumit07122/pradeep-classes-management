import React, { useState, useEffect, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Receipt,
  Briefcase,
  ArrowUpRight,
  ArrowDownRight,
  PlusCircle,
  Layers,
  Users,
  BarChart3,
  CreditCard,
  IndianRupee,
  Clock,
  MessageSquare,
  Calendar,
  Wallet,
  CheckCircle2,
  AlertTriangle,
  History,
  Sliders,
  FileSpreadsheet,
  KeyRound,
  Sparkles,
} from "lucide-react";
import { Button, Badge, AlertNotice } from "../components/common";
import { DualKpiRow, LauncherSectionCard, BentoSkeleton } from "../components/hub";
import { FinancialSummaryCards } from "../components/finance/FinancialSummaryCards";
import { CashFlowChart } from "../components/finance/CashFlowChart";
import { ExpenseCategoryPie } from "../components/finance/ExpenseCategoryPie";
import { IncomeModal } from "../components/finance/IncomeModal";
import { ExpenseModal } from "../components/finance/ExpenseModal";
import { CashAndProfitPanel } from "../components/finance/CashAndProfitPanel";
import { SalesAndLeadsPanel } from "../components/finance/SalesAndLeadsPanel";
import { StockAndOperationsPanel } from "../components/finance/StockAndOperationsPanel";
import {
  FeeStructuresModal,
  CollectFeeModal,
  CreateInvoiceModal,
  BatchInvoiceModal,
  PrintableReceiptModal,
} from "../components/fees";
import { HistoricalFeeModal } from "../components/fees/HistoricalFeeModal";
import {
  WhatsAppNotificationModal,
  type NotificationTarget,
} from "../components/whatsapp/WhatsAppNotificationModal";
import {
  getFinancialDashboard,
  getIncomes,
  getExpenses,
  getRecentFeePayments,
  getTeacherPayrolls,
  exportFinancialStatementCsv,
} from "../services/financeService";
import { feesService } from "../services/feesService";
import { buildUnifiedLedgerEntries } from "../utils/financeHelpers";
import { getQueryCache, setQueryCache } from "../utils/queryCache";
import { useAuth } from "../hooks/useAuth";
import {
  getRoleSpecification,
  getFinanceSettings,
  saveFinanceSettings,
  type FinanceDeskSettings,
} from "../utils/roleCapabilities";
import type {
  FinancialDashboardSummary,
  InstituteIncome,
  InstituteExpense,
  RecentFeePaymentRow,
  TeacherPayroll,
} from "../types/finance";
import type { FeeRecord } from "../types/fees";

type PeriodPreset = "all" | "today" | "this_month" | "last_30" | "include_past" | "session" | "custom";

export interface FinanceDashboardProps {
  initialView?: "overview" | "cash_profit" | "sales_leads" | "stock_ops";
}

export const FinanceDashboard: React.FC<FinanceDashboardProps> = ({
  initialView = "overview",
}) => {
  const { role, user } = useAuth();
  const navigate = useNavigate();
  const hasLoadedOnceRef = useRef(false);
  const roleSpec = getRoleSpecification(role === "accountant" ? "accountant" : role);
  const [financePrefs, setFinancePrefs] = useState<FinanceDeskSettings>(() => getFinanceSettings());
  const [isFinanceSettingsOpen, setIsFinanceSettingsOpen] = useState(false);

  const [summary, setSummary] = useState<FinancialDashboardSummary | null>(null);
  const [allIncomes, setAllIncomes] = useState<InstituteIncome[]>([]);
  const [allExpenses, setAllExpenses] = useState<InstituteExpense[]>([]);
  const [feePayments, setFeePayments] = useState<RecentFeePaymentRow[]>([]);
  const [feeRecords, setFeeRecords] = useState<FeeRecord[]>([]);
  const [currentMonthPayrolls, setCurrentMonthPayrolls] = useState<TeacherPayroll[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [deskView, setDeskView] = useState<
    "overview" | "cash_profit" | "sales_leads" | "stock_ops"
  >(initialView);

  useEffect(() => {
    setDeskView(initialView);
  }, [initialView]);

  const switchFinanceDesk = (
    target: "overview" | "cash_profit" | "sales_leads" | "stock_ops"
  ) => {
    setDeskView(target);
    const routeMap = {
      overview: "/finance",
      cash_profit: "/finance/cash-profit",
      sales_leads: "/finance/sales-leads",
      stock_ops: "/finance/stock-ops",
    } as const;
    navigate(routeMap[target]);
  };
  const [ledgerTab, setLedgerTab] = useState<"all" | "fees" | "incomes" | "expenses">("all");
  const [duesTab, setDuesTab] = useState<"overdue" | "pending">("overdue");

  // Date range & quick presets
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>("all");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");

  // Modals
  const [isIncomeModalOpen, setIsIncomeModalOpen] = useState(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isHistoricalModalOpen, setIsHistoricalModalOpen] = useState(false);
  const [isFeeStructuresOpen, setIsFeeStructuresOpen] = useState(false);
  const [isCreateInvoiceOpen, setIsCreateInvoiceOpen] = useState(false);
  const [isBatchInvoiceOpen, setIsBatchInvoiceOpen] = useState(false);
  const [collectTarget, setCollectTarget] = useState<FeeRecord | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<any | null>(null);
  const [whatsappData, setWhatsappData] = useState<{
    isOpen: boolean;
    targets: NotificationTarget[];
  }>({ isOpen: false, targets: [] });

  const todayStr = new Date().toLocaleDateString("en-CA");
  const currentMonthStr = todayStr.slice(0, 7);

  const handleSaveFinancePrefs = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveFinanceSettings(financePrefs);
    setFinancePrefs(saved);
    setNotice(
      `Finance & Billing settings saved (Receipt Prefix: ${saved.receiptPrefix}, UPI: ${saved.instituteUpiId}, Default Mode: ${saved.defaultPaymentMode.toUpperCase()}).`
    );
  };

  const applyPreset = (preset: PeriodPreset) => {
    setPeriodPreset(preset);
    const now = new Date();
    if (preset === "all") {
      setStartDate("");
      setEndDate("");
    } else if (preset === "include_past") {
      setStartDate("2025-04-01");
      setEndDate(todayStr);
    } else if (preset === "today") {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (preset === "this_month") {
      const mStart = new Date(now.getFullYear(), now.getMonth(), 1).toLocaleDateString("en-CA");
      setStartDate(mStart);
      setEndDate(todayStr);
    } else if (preset === "last_30") {
      const d = new Date();
      d.setDate(d.getDate() - 29);
      setStartDate(d.toLocaleDateString("en-CA"));
      setEndDate(todayStr);
    } else if (preset === "session") {
      setStartDate("2026-04-01");
      setEndDate("2027-03-31");
    }
  };

  const loadData = async (forceRefresh = false) => {
    const cacheKey = `finance:${startDate || "2026-12-02"}:${endDate || "open"}`;
    if (!forceRefresh) {
      const cached = getQueryCache<any>(cacheKey);
      if (cached?.data) {
        const d = cached.data;
        setSummary(d.summary);
        setAllIncomes(d.allIncomes);
        setAllExpenses(d.allExpenses);
        setFeePayments(d.feePayments);
        setFeeRecords(d.feeRecords);
        setCurrentMonthPayrolls(d.currentMonthPayrolls);
        hasLoadedOnceRef.current = true;
        setIsLoading(false);
        if (cached.isFresh) return;
      }
    }

    try {
      if (!hasLoadedOnceRef.current) {
        setIsLoading(true);
      }
      setError(null);
      const filters = {
        startDate: startDate || "2026-12-02",
        endDate: endDate || undefined,
      };
      const [dashSummary, incomes, expenses, payments, feeRes, payrolls] = await Promise.all([
        getFinancialDashboard(filters.startDate, filters.endDate),
        getIncomes(filters),
        getExpenses(filters),
        getRecentFeePayments({ ...filters, limit: 150 }),
        feesService.getFeeRecords({ status: "all" }),
        getTeacherPayrolls(currentMonthStr).catch(() => []),
      ]);
      const nextFeeRecords = feeRes.data || [];
      setSummary(dashSummary);
      setAllIncomes(incomes);
      setAllExpenses(expenses);
      setFeePayments(payments);
      setFeeRecords(nextFeeRecords);
      setCurrentMonthPayrolls(payrolls);
      setQueryCache(cacheKey, {
        summary: dashSummary,
        allIncomes: incomes,
        allExpenses: expenses,
        feePayments: payments,
        feeRecords: nextFeeRecords,
        currentMonthPayrolls: payrolls,
      });
    } catch (err: any) {
      console.error("Error loading financial dashboard:", err);
      setError(err.message || "Failed to load financial records");
    } finally {
      hasLoadedOnceRef.current = true;
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [startDate, endDate]);

  useEffect(() => {
    const onRefresh = () => {
      loadData(true);
    };
    window.addEventListener("pc:refresh", onRefresh);
    return () => window.removeEventListener("pc:refresh", onRefresh);
  }, [startDate, endDate]);

  // Batch-wise Fee Collection vs Pending Dues
  const batchFeeAnalytics = useMemo(() => {
    const map: Record<string, { batchName: string; collected: number; pending: number; total: number }> = {};
    feeRecords.forEach((r) => {
      const bName = r.batch_name || "Unassigned";
      if (!map[bName]) {
        map[bName] = { batchName: bName, collected: 0, pending: 0, total: 0 };
      }
      const paid = Number(r.paid_amount) || 0;
      const due = Number(r.balance_due) || 0;
      map[bName].collected += paid;
      map[bName].pending += due;
      map[bName].total += paid + due;
    });
    const rows = Object.values(map).sort((a, b) => b.total - a.total);
    const maxVal = Math.max(1, ...rows.map((x) => x.total));
    return { rows, maxVal };
  }, [feeRecords]);

  // Period Payment Channels (combining summary incomes_by_method + feeRecords recovery rate)
  const paymentChannelAnalytics = useMemo(() => {
    const channels = { cash: 0, upi: 0, bank_transfer: 0, other: 0 };
    const totalBilled = summary?.total_fees_billed ?? feeRecords.reduce((s, r) => s + Number(r.amount || 0), 0);
    const totalFeesCollected = summary?.total_fees_collected ?? feeRecords.reduce((s, r) => s + Number(r.paid_amount || 0), 0);

    if (summary?.incomes_by_method && summary.incomes_by_method.length > 0) {
      summary.incomes_by_method.forEach((m) => {
        const mode = (m.method || "").toLowerCase();
        const amt = Number(m.amount) || 0;
        if (mode === "cash") channels.cash += amt;
        else if (mode === "upi") channels.upi += amt;
        else if (mode === "bank_transfer") channels.bank_transfer += amt;
        else channels.other += amt;
      });
    } else {
      feePayments
        .filter((p) => !p.is_reversal)
        .forEach((p) => {
          const mode = (p.payment_mode || "").toLowerCase();
          if (mode === "cash") channels.cash += p.amount;
          else if (mode === "upi") channels.upi += p.amount;
          else if (mode === "bank_transfer") channels.bank_transfer += p.amount;
          else channels.other += p.amount;
        });
    }

    const totalChannelInflow = channels.cash + channels.upi + channels.bank_transfer + channels.other;
    const recoveryPct = totalBilled > 0 ? Math.min(100, Math.round((totalFeesCollected / totalBilled) * 100)) : 0;
    return { channels, totalFeesCollected, totalBilled, totalChannelInflow, recoveryPct };
  }, [summary, feeRecords, feePayments]);

  // Today's Cash Counter Reconciliation
  const todayCounter = useMemo(() => {
    let cash = 0;
    let upi = 0;
    let bank = 0;
    let other = 0;
    let txnCount = 0;

    feePayments.forEach((p) => {
      if (!p.is_reversal && p.payment_date === todayStr) {
        txnCount += 1;
        const m = (p.payment_mode || "").toLowerCase();
        if (m === "cash") cash += p.amount;
        else if (m === "upi") upi += p.amount;
        else if (m === "bank_transfer") bank += p.amount;
        else other += p.amount;
      }
    });

    allIncomes.forEach((inc) => {
      if (inc.status === "completed" && inc.income_date === todayStr && inc.source_type !== "student_fee") {
        txnCount += 1;
        const m = (inc.payment_method || "").toLowerCase();
        const amt = Number(inc.amount) || 0;
        if (m === "cash") cash += amt;
        else if (m === "upi") upi += amt;
        else if (m === "bank_transfer") bank += amt;
        else other += amt;
      }
    });

    const todayExpenses = allExpenses
      .filter((e) => e.status === "approved" && e.expense_date === todayStr)
      .reduce((s, e) => s + Number(e.amount || 0), 0);

    const totalInflow = cash + upi + bank + other;
    return {
      cash,
      upi,
      bank,
      other,
      totalInflow,
      todayExpenses,
      netDrawer: totalInflow - todayExpenses,
      txnCount,
    };
  }, [feePayments, allIncomes, allExpenses, todayStr]);

  // Overdue & Pending Fee Defaulters Watchlist
  const defaulterRecords = useMemo(() => {
    const unpaid = feeRecords.filter((r) => r.balance_due > 0 && r.status !== "paid");
    const overdue = unpaid.filter((r) => r.status === "overdue" || (r.due_date && r.due_date < todayStr));
    return {
      overdueCount: overdue.length,
      pendingCount: unpaid.length,
      list: (duesTab === "overdue" ? overdue : unpaid)
        .slice()
        .sort((a, b) => (a.due_date || "").localeCompare(b.due_date || ""))
        .slice(0, 8),
      allUnpaid: unpaid,
    };
  }, [feeRecords, duesTab, todayStr]);

  // Monthly Payroll Snapshot
  const payrollSnapshot = useMemo(() => {
    const pending = currentMonthPayrolls.filter((p) => p.status === "pending");
    const paid = currentMonthPayrolls.filter((p) => p.status === "paid");
    return {
      pendingCount: pending.length,
      pendingAmount: pending.reduce((s, p) => s + Number(p.net_amount || 0), 0),
      paidCount: paid.length,
      paidAmount: paid.reduce((s, p) => s + Number(p.net_amount || 0), 0),
    };
  }, [currentMonthPayrolls]);

  const handleOpenReminder = (targets: FeeRecord[]) => {
    if (targets.length === 0) {
      setNotice("No unpaid or overdue fee records to remind right now.");
      return;
    }
    setWhatsappData({
      isOpen: true,
      targets: targets.map((r) => ({
        student_id: r.student_id,
        student_name: r.student_name || "Student",
        batch_name: r.batch_name,
        amount_due: r.balance_due,
        fee_title: r.title,
        phone: r.student_phone,
        parent_name: r.parent_name,
        parent_phone: r.parent_phone,
        record_id: r.id,
      })),
    });
  };

  const handleQuickCollectFee = () => {
    const firstPending = feeRecords.find((r) => (Number(r.balance_due) || 0) > 0);
    if (firstPending) {
      setCollectTarget(firstPending);
    } else {
      setIsCreateInvoiceOpen(true);
    }
  };

  const handleExportStatement = () => {
    if (!summary) return;
    exportFinancialStatementCsv({
      summary,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      incomes: allIncomes,
      expenses: allExpenses,
      feePayments,
    });
    setNotice("Financial P&L and transaction statement exported as CSV.");
  };

  const recentIncomes = allIncomes.slice(0, 10);
  const recentExpenses = allExpenses.slice(0, 10);
  const recentPayments = feePayments.slice(0, 10);

  const sortedLedgerRows = useMemo(
    () => buildUnifiedLedgerEntries(recentPayments, recentIncomes, recentExpenses, ledgerTab),
    [recentPayments, recentIncomes, recentExpenses, ledgerTab]
  );

  if (isLoading && !summary) {
    return <BentoSkeleton />;
  }

  return (
    <div className="space-y-5 sm:space-y-6 pb-12 font-sans max-w-7xl mx-auto [overflow-x:clip]">
      {notice && (
        <AlertNotice type="success" message={notice} onDismiss={() => setNotice(null)} />
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadData(true)}
            className="text-xs text-rose-700 border-rose-300 shrink-0"
          >
            Retry
          </Button>
        </div>
      )}

      {/* Finance Role Identity & Quick Command Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-0.5">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
              Finance, Accounts &amp; Fee Desk
            </h1>
            <Badge variant="success" size="sm">
              {role === "accountant" ? "FINANCE OFFICER" : roleSpec.shortBadge}
            </Badge>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {user?.full_name || "Finance Officer"} • Receipt Prefix:{" "}
            <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
              {financePrefs.receiptPrefix}
            </span>{" "}
            • Counter UPI:{" "}
            <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
              {financePrefs.instituteUpiId}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleQuickCollectFee}
            className="min-h-[40px] sm:min-h-0 px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1.5 shadow-sm transition active:scale-95"
          >
            <IndianRupee size={13} />
            <span>Collect Fee</span>
          </button>
          <button
            type="button"
            onClick={() => setIsBatchInvoiceOpen(true)}
            className="min-h-[40px] sm:min-h-0 px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-white dark:bg-[#111c2e] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition active:scale-95"
          >
            <Sparkles size={13} className="text-indigo-600 dark:text-indigo-400" />
            <span>Batch Billing</span>
          </button>
          <button
            type="button"
            onClick={() => setIsFeeStructuresOpen(true)}
            className="min-h-[40px] sm:min-h-0 px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-white dark:bg-[#111c2e] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition active:scale-95"
          >
            <Layers size={13} className="text-blue-600 dark:text-blue-400" />
            <span>Fee Plans</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenReminder(defaulterRecords.allUnpaid)}
            className="min-h-[40px] sm:min-h-0 px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-white dark:bg-[#111c2e] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition active:scale-95"
          >
            <MessageSquare size={13} className="text-emerald-600 dark:text-emerald-400" />
            <span>Due Reminders ({defaulterRecords.pendingCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setIsFinanceSettingsOpen((v) => !v)}
            className={`min-h-[40px] sm:min-h-0 px-3.5 py-1.5 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 transition active:scale-95 ${
              isFinanceSettingsOpen
                ? "bg-[#16466f] text-white border border-[#16466f]"
                : "bg-white dark:bg-[#111c2e] border border-slate-200 dark:border-slate-700 text-[#16466f] dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800"
            }`}
          >
            <Sliders size={13} />
            <span>Finance Settings</span>
          </button>
        </div>
      </div>

      {/* Collapsible Finance Desk Settings & Billing Policy Panel */}
      {isFinanceSettingsOpen && (
        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Sliders size={16} className="text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                  Finance Officer Settings, Billing Rules &amp; Counter Configuration
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Configure receipt numbering, counter UPI handle, opening cash drawer float, late fee rules, and course fee templates.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => setIsFeeStructuresOpen(true)}
                className="px-3 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/50 text-xs font-bold text-[#16466f] dark:text-blue-300 hover:bg-blue-100/70 inline-flex items-center gap-1.5"
              >
                <Layers size={13} />
                <span>Course Fee Templates</span>
              </button>
              <button
                type="button"
                onClick={handleExportStatement}
                className="px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/50 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet size={13} />
                <span>Export P&amp;L CSV</span>
              </button>
              <Link
                to="/settings"
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <KeyRound size={13} />
                <span>Profile &amp; Password</span>
              </Link>
            </div>
          </div>

          <form onSubmit={handleSaveFinancePrefs} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  Official Receipt Prefix
                </label>
                <input
                  type="text"
                  value={financePrefs.receiptPrefix}
                  onChange={(e) =>
                    setFinancePrefs((p) => ({ ...p, receiptPrefix: e.target.value }))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-mono font-bold text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  Default Payment Mode
                </label>
                <select
                  value={financePrefs.defaultPaymentMode}
                  onChange={(e) =>
                    setFinancePrefs((p) => ({
                      ...p,
                      defaultPaymentMode: e.target.value as "cash" | "upi" | "bank_transfer",
                    }))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold text-slate-900 dark:text-slate-100"
                >
                  <option value="upi">UPI QR / Instant</option>
                  <option value="cash">Physical Cash Counter</option>
                  <option value="bank_transfer">NEFT / IMPS Bank</option>
                </select>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  Official Campus UPI ID
                </label>
                <input
                  type="text"
                  value={financePrefs.instituteUpiId}
                  onChange={(e) =>
                    setFinancePrefs((p) => ({ ...p, instituteUpiId: e.target.value }))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-mono font-bold text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  Opening Cash Float (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={financePrefs.cashDrawerOpeningBalance}
                  onChange={(e) =>
                    setFinancePrefs((p) => ({
                      ...p,
                      cashDrawerOpeningBalance: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  Overdue Late Fine (₹/Day)
                </label>
                <input
                  type="number"
                  min={0}
                  value={financePrefs.lateFeePerDay}
                  onChange={(e) =>
                    setFinancePrefs((p) => ({
                      ...p,
                      lateFeePerDay: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={financePrefs.autoReceiptWhatsApp}
                  onChange={(e) =>
                    setFinancePrefs((p) => ({ ...p, autoReceiptWhatsApp: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-[#16466f]"
                />
                <span>Auto-prompt WhatsApp digital receipt dispatch after collecting fees</span>
              </label>

              <Button type="submit" variant="primary" size="sm" icon={<CheckCircle2 size={14} />}>
                Save Finance Settings
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Bento Top Row: KPIs + Quick Actions + Ledgers */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-4 flex flex-col justify-center">
          <DualKpiRow
            left={{
              icon: IndianRupee,
              title: "Fee Recovery Rate",
              valueText: `${
                summary && summary.total_fees_billed > 0
                  ? ((summary.total_fees_collected / summary.total_fees_billed) * 100).toFixed(1)
                  : "0.0"
              }%`,
              progressPercent:
                summary && summary.total_fees_billed > 0
                  ? (summary.total_fees_collected / summary.total_fees_billed) * 100
                  : 0,
              footerLeft: "Collected",
              footerRight: `₹${(summary?.total_fees_collected ?? 0).toLocaleString("en-IN")}`,
              onClick: () => navigate("/fees"),
            }}
            right={{
              icon: Wallet,
              primaryLabel: "Billed",
              primaryValue: `₹${(summary?.total_fees_billed ?? 0).toLocaleString("en-IN")}`,
              secondaryLabel: "Expenses",
              secondaryValue: `₹${(summary?.total_expenses ?? 0).toLocaleString("en-IN")}`,
              dueLabel: "Pending",
              dueValue: `₹${(summary?.outstanding_dues ?? 0).toLocaleString("en-IN")}`,
              ctaLabel: "Collect",
              onCtaClick: handleQuickCollectFee,
            }}
          />
        </div>

        <div className="xl:col-span-4">
          <LauncherSectionCard
            title="Fee Billing & Vouchers"
            icon={CreditCard}
            actionLabel="Batch Billing"
            onActionClick={() => setIsBatchInvoiceOpen(true)}
            items={[
              {
                id: "issue-invoice",
                label: "Issue Fee",
                icon: IndianRupee,
                iconBgClass: "bg-emerald-50",
                iconColorClass: "text-emerald-700",
                onClick: () => setIsCreateInvoiceOpen(true),
              },
              {
                id: "add-income",
                label: "Add Income",
                icon: PlusCircle,
                iconBgClass: "bg-blue-50",
                iconColorClass: "text-blue-700",
                onClick: () => setIsIncomeModalOpen(true),
              },
              {
                id: "add-expense",
                label: "Add Expense",
                icon: Receipt,
                iconBgClass: "bg-rose-50",
                iconColorClass: "text-rose-700",
                onClick: () => setIsExpenseModalOpen(true),
              },
              {
                id: "past-fee",
                label: "Past Fee",
                icon: History,
                iconBgClass: "bg-amber-50",
                iconColorClass: "text-amber-700",
                onClick: () => setIsHistoricalModalOpen(true),
              },
            ]}
          />
        </div>

        <div className="xl:col-span-4">
          <LauncherSectionCard
            title="Ledgers, Plans & Payroll"
            icon={BarChart3}
            actionLabel="Fee Plans"
            onActionClick={() => setIsFeeStructuresOpen(true)}
            items={[
              {
                id: "cash-profit",
                label: "Cash & Profit",
                icon: Wallet,
                iconBgClass: "bg-indigo-50",
                iconColorClass: "text-indigo-700",
                onClick: () => switchFinanceDesk("cash_profit"),
              },
              {
                id: "sales-leads",
                label: "Sales & Leads",
                icon: Users,
                iconBgClass: "bg-sky-50",
                iconColorClass: "text-sky-700",
                onClick: () => switchFinanceDesk("sales_leads"),
              },
              {
                id: "stock-ops",
                label: "Stock Ops",
                icon: Layers,
                iconBgClass: "bg-purple-50",
                iconColorClass: "text-purple-700",
                onClick: () => switchFinanceDesk("stock_ops"),
              },
              {
                id: "payroll",
                label: "Payroll",
                icon: Briefcase,
                iconBgClass: "bg-teal-50",
                iconColorClass: "text-teal-700",
                badgeCount: payrollSnapshot.pendingCount,
                onClick: () => navigate("/finance/payroll"),
              },
            ]}
          />
        </div>
      </div>

      {/* Organized Period Filter Bar */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 px-3 sm:px-4 py-3 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-0.5 -mx-0.5 px-0.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mr-1 shrink-0 hidden sm:inline">
            Period:
          </span>
          {(
            [
              { id: "all", label: "Since Launch" },
              { id: "today", label: "Today" },
              { id: "this_month", label: "This Month" },
              { id: "last_30", label: "Last 30 Days" },
              { id: "include_past", label: "All History" },
              { id: "session", label: "Session 26-27" },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              className={`min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold transition-all active:scale-95 cursor-pointer shrink-0 snap-start ${
                periodPreset === p.id
                  ? "bg-[#102f50] dark:bg-blue-600 text-white shadow-sm"
                  : "bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 text-xs w-full lg:w-auto">
          <div className="min-h-[44px] sm:min-h-0 flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl sm:rounded-lg px-2.5 py-1.5 min-w-0">
            <Calendar size={13} className="text-slate-400 shrink-0 hidden sm:block" />
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">From</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setPeriodPreset("custom");
                setStartDate(e.target.value);
              }}
              className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none tabular-nums min-w-0 w-full"
            />
          </div>

          <div className="min-h-[44px] sm:min-h-0 flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl sm:rounded-lg px-2.5 py-1.5 min-w-0">
            <Calendar size={13} className="text-slate-400 shrink-0 hidden sm:block" />
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">To</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setPeriodPreset("custom");
                setEndDate(e.target.value);
              }}
              className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none tabular-nums min-w-0 w-full"
            />
          </div>

          {(startDate || endDate) && (
            <button
              type="button"
              onClick={() => applyPreset("all")}
              className="col-span-2 sm:col-span-1 min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-200 hover:text-slate-900 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 transition cursor-pointer"
            >
              Reset Dates
            </button>
          )}
        </div>
      </div>

      {/* Pradeep Classes Customized Sub-Dashboards Switcher */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-1.5 shadow-sm grid grid-cols-2 lg:grid-cols-4 gap-1.5">
        {(
          [
            { id: "overview", label: "Overview & P&L", icon: BarChart3 },
            { id: "cash_profit", label: "Cash & Profit", icon: Wallet },
            { id: "sales_leads", label: "Sales & Leads", icon: Users },
            { id: "stock_ops", label: "Stock & Ops", icon: Layers },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = deskView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => switchFinanceDesk(tab.id)}
              className={`w-full min-w-0 min-h-[44px] sm:min-h-0 px-2.5 sm:px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 sm:gap-2 active:scale-[0.98] transition cursor-pointer ${
                active
                  ? "bg-[#102f50] dark:bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <Icon size={15} className={`shrink-0 ${active ? "text-amber-300" : "text-slate-400"}`} />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {deskView === "overview" && (
        <>
      {/* Financial KPI Cards */}
      {summary && <FinancialSummaryCards summary={summary} />}

      {/* Quick Finance & Coaching ERP Hub */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <Link
          to="/fees"
          className="min-h-[68px] bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 hover:border-[#16466f] dark:hover:border-blue-500 p-4 shadow-sm active:scale-[0.99] transition group flex items-center justify-between"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#102f50] text-amber-300 flex items-center justify-center shrink-0">
              <Users size={18} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#16466f] dark:group-hover:text-blue-400 font-display truncate">
                Student Custom Fees
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {defaulterRecords.pendingCount > 0
                  ? `${defaulterRecords.pendingCount} pending dues`
                  : "Set, edit & collect fees"}
              </div>
            </div>
          </div>
          <ArrowUpRight size={15} className="text-slate-400 group-hover:text-[#16466f] dark:group-hover:text-blue-400 shrink-0" />
        </Link>

        <button
          type="button"
          onClick={() => setIsFeeStructuresOpen(true)}
          className="min-h-[68px] text-left bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 hover:border-amber-400 p-4 shadow-sm active:scale-[0.99] transition group flex items-center justify-between cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Layers size={18} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 group-hover:text-amber-800 dark:group-hover:text-amber-300 font-display truncate">
                Course &amp; Batch Fee Plans
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Configure course rates</div>
            </div>
          </div>
          <ArrowUpRight size={15} className="text-slate-400 group-hover:text-amber-700 dark:group-hover:text-amber-300 shrink-0" />
        </button>

        <Link
          to="/finance/payroll"
          className="min-h-[68px] bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 hover:border-emerald-400 p-4 shadow-sm active:scale-[0.99] transition group flex items-center justify-between"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Briefcase size={18} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 group-hover:text-emerald-800 dark:group-hover:text-emerald-300 font-display truncate">
                Teacher Payroll
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {payrollSnapshot.pendingCount > 0
                  ? `${payrollSnapshot.pendingCount} unpaid this month`
                  : "Salaries, payouts & slips"}
              </div>
            </div>
          </div>
          <ArrowUpRight size={15} className="text-slate-400 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 shrink-0" />
        </Link>

        <Link
          to="/finance/expenses"
          className="min-h-[68px] bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 hover:border-rose-400 p-4 shadow-sm active:scale-[0.99] transition group flex items-center justify-between"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
              <Receipt size={18} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 group-hover:text-rose-800 dark:group-hover:text-rose-300 font-display truncate">
                Expense &amp; Income Ledger
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Vouchers, rent &amp; utilities</div>
            </div>
          </div>
          <ArrowUpRight size={15} className="text-slate-400 group-hover:text-rose-700 dark:group-hover:text-rose-300 shrink-0" />
        </Link>
      </div>

      {/* Coaching ERP Operations: Defaulters Watchlist + Today's Cash Counter */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
        {/* Fee Defaulters & Pending Watchlist */}
        <div className="lg:col-span-2 bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display flex items-center gap-2">
                  <Clock size={17} className="text-amber-600 dark:text-amber-400 shrink-0" />
                  Fee Defaulters &amp; Pending Dues Watchlist
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Collect overdue installments or trigger parent WhatsApp reminders in one click
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex rounded-xl sm:rounded-lg bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setDuesTab("overdue")}
                    className={`min-h-[36px] sm:min-h-0 px-3 py-1 rounded-lg sm:rounded-md transition cursor-pointer tabular-nums ${
                      duesTab === "overdue" ? "bg-white dark:bg-[#111c2e] text-rose-700 dark:text-rose-400 shadow-sm" : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    Overdue ({defaulterRecords.overdueCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuesTab("pending")}
                    className={`min-h-[36px] sm:min-h-0 px-3 py-1 rounded-lg sm:rounded-md transition cursor-pointer tabular-nums ${
                      duesTab === "pending" ? "bg-white dark:bg-[#111c2e] text-slate-900 dark:text-slate-100 shadow-sm" : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    All Pending ({defaulterRecords.pendingCount})
                  </button>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsBatchInvoiceOpen(true)}
                  icon={<Users size={13} />}
                >
                  Batch Bill
                </Button>

                {defaulterRecords.allUnpaid.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenReminder(defaulterRecords.allUnpaid)}
                    icon={<MessageSquare size={13} className="text-emerald-600" />}
                    className="border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100"
                  >
                    Remind All
                  </Button>
                )}
              </div>
            </div>

            {defaulterRecords.list.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <CheckCircle2 size={28} className="mx-auto text-emerald-500" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {duesTab === "overdue"
                    ? "No overdue student fee invoices right now."
                    : "All issued fee invoices are fully settled!"}
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  Use Batch Bill or Issue Fee Invoice to generate new student fee dues.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="md:hidden space-y-3">
                  {defaulterRecords.list.map((rec) => {
                    const isOverdue = rec.status === "overdue" || (rec.due_date && rec.due_date < todayStr);
                    return (
                      <div
                        key={rec.id}
                        className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 space-y-2.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-slate-100 truncate">{rec.student_name}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {rec.admission_no} • {rec.batch_name}
                            </div>
                          </div>
                          <span className="font-extrabold text-rose-600 dark:text-rose-400 tabular-nums shrink-0 text-sm">
                            ₹{rec.balance_due.toLocaleString("en-IN")}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-600 dark:text-slate-300 truncate">{rec.title}</span>
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                              isOverdue ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300" : "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                            }`}
                          >
                            Due {rec.due_date}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700">
                          <button
                            type="button"
                            onClick={() => setCollectTarget(rec)}
                            className="flex-1 min-h-[44px] py-2 rounded-xl bg-[#102f50] hover:bg-[#16466f] active:scale-[0.98] text-white text-xs font-bold transition cursor-pointer"
                          >
                            Collect Payment
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenReminder([rec])}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 active:scale-[0.98] text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                          >
                            <MessageSquare size={13} />
                            Remind
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-700 text-[11px]">
                      <tr>
                        <th className="py-2.5 px-3">Student</th>
                        <th className="py-2.5 px-3">Batch &amp; Fee</th>
                        <th className="py-2.5 px-3">Due Date</th>
                        <th className="py-2.5 px-3 text-right">Balance Due</th>
                        <th className="py-2.5 px-3 text-right">Quick Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {defaulterRecords.list.map((rec) => {
                        const isOverdue = rec.status === "overdue" || (rec.due_date && rec.due_date < todayStr);
                        return (
                          <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-slate-900 dark:text-slate-100">{rec.student_name}</div>
                              <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">{rec.admission_no}</div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-slate-700 dark:text-slate-200 truncate max-w-[180px]" title={rec.title}>
                                {rec.title}
                              </div>
                              <div className="text-[11px] text-slate-400 dark:text-slate-500">{rec.batch_name}</div>
                            </td>
                            <td className="py-2.5 px-3 tabular-nums">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  isOverdue ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300" : "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                                }`}
                              >
                                {rec.due_date}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                              ₹{rec.balance_due.toLocaleString("en-IN")}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setCollectTarget(rec)}
                                  className="px-2.5 py-1 rounded-lg bg-[#102f50] hover:bg-[#16466f] text-white text-[11px] font-bold transition cursor-pointer"
                                >
                                  Collect
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenReminder([rec])}
                                  className="p-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 transition cursor-pointer"
                                  title="Send WhatsApp fee reminder"
                                >
                                  <MessageSquare size={12} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <div className="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-400 dark:text-slate-500">Showing top priority balances</span>
            <Link to="/fees" className="min-h-[36px] inline-flex items-center font-bold text-[#16466f] dark:text-blue-400 hover:underline">
              Open Full Fee Ledger →
            </Link>
          </div>
        </div>

        {/* Today's Cash Counter & Payroll Snapshot */}
        <div className="space-y-4 flex flex-col justify-between">
          <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display flex items-center gap-2">
                  <Wallet size={17} className="text-[#16466f] dark:text-blue-400" />
                  Today&apos;s Cash Counter
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Daily cashier closing ({todayStr})
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 dark:bg-blue-950/60 text-[#16466f] dark:text-blue-300 tabular-nums">
                {todayCounter.txnCount} txns
              </span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl p-3.5 border border-slate-200/70 dark:border-slate-700 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">Today&apos;s Total Inflow</span>
              <span className="text-lg font-extrabold text-emerald-700 dark:text-emerald-400 font-display tabular-nums">
                +₹{todayCounter.totalInflow.toLocaleString("en-IN")}
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between items-center py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-300 font-medium">Cash in Counter</span>
                <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  ₹{todayCounter.cash.toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-300 font-medium">UPI / QR Transfers</span>
                <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  ₹{todayCounter.upi.toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-300 font-medium">Bank / IMPS / Card</span>
                <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  ₹{(todayCounter.bank + todayCounter.other).toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-rose-600 dark:text-rose-400 font-medium">Today&apos;s Cash Outflow</span>
                <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                  -₹{todayCounter.todayExpenses.toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex justify-between items-center pt-1.5">
                <span className="font-bold text-slate-800 dark:text-slate-100">Net Counter Balance</span>
                <span
                  className={`font-extrabold text-sm tabular-nums ${
                    todayCounter.netDrawer >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"
                  }`}
                >
                  ₹{todayCounter.netDrawer.toLocaleString("en-IN")}
                </span>
              </div>
            </div>
          </div>

          {/* Monthly Faculty Payroll Status Card */}
          <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-display flex items-center gap-2">
                <Briefcase size={15} className="text-purple-600 dark:text-purple-400" />
                Payroll Status ({currentMonthStr})
              </h4>
              <Link to="/finance/payroll" className="min-h-[36px] inline-flex items-center text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline">
                Manage →
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 p-3">
                <div className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">Pending</div>
                <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 font-display tabular-nums mt-0.5">
                  ₹{payrollSnapshot.pendingAmount.toLocaleString("en-IN")}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {payrollSnapshot.pendingCount} sheets
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 p-3">
                <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Disbursed</div>
                <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 font-display tabular-nums mt-0.5">
                  ₹{payrollSnapshot.paidAmount.toLocaleString("en-IN")}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {payrollSnapshot.paidCount} sheets
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Visual Analytics Charts Row 1: Cash Flow & Expense Breakdown */}
      {summary && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <CashFlowChart trends={summary.monthly_trends || []} />
          </div>
          <div>
            <ExpenseCategoryPie categories={summary.expenses_by_category || []} />
          </div>
        </div>
      )}

      {/* Visual Analytics Charts Row 2: Batch Fee Collection vs Dues & Payment Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display flex items-center gap-2">
                <BarChart3 size={17} className="text-[#16466f] dark:text-blue-400" />
                Batch-Wise Fee Collection vs Pending Dues
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Collected tuition vs outstanding balance across active batches
              </p>
            </div>
            <Link to="/fees" className="min-h-[36px] inline-flex items-center text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline">
              Open Fee Ledger →
            </Link>
          </div>

          {batchFeeAnalytics.rows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">
              No batch fee invoices issued yet. Open Student Custom Fees or Course Fee Plans to start billing.
            </div>
          ) : (
            <div className="space-y-3.5">
              {batchFeeAnalytics.rows.map((row) => {
                const collectedPct = Math.round((row.collected / batchFeeAnalytics.maxVal) * 100);
                const pendingPct = Math.round((row.pending / batchFeeAnalytics.maxVal) * 100);
                return (
                  <div key={row.batchName} className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                      <span className="font-bold text-slate-800 dark:text-slate-100">{row.batchName}</span>
                      <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums font-semibold">
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                          ₹{row.collected.toLocaleString("en-IN")}
                        </span>
                        {" / "}
                        <span className="text-rose-600 dark:text-rose-400 font-bold">
                          ₹{row.pending.toLocaleString("en-IN")} due
                        </span>
                      </span>
                    </div>
                    <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                      <div
                        className="bg-emerald-500 h-full transition-all"
                        style={{ width: `${collectedPct}%` }}
                        title={`Collected: ₹${row.collected.toLocaleString("en-IN")}`}
                      />
                      <div
                        className="bg-rose-400 h-full transition-all"
                        style={{ width: `${pendingPct}%` }}
                        title={`Pending: ₹${row.pending.toLocaleString("en-IN")}`}
                      />
                    </div>
                  </div>
                );
              })}
              <div className="flex items-center gap-4 pt-2 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> Collected
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-400 inline-block" /> Pending Due
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Payment Settlement Channels & Fee Recovery Gauge */}
        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display flex items-center gap-2">
                <CreditCard size={17} className="text-[#16466f] dark:text-blue-400" />
                Settlement Channels
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Fee recovery &amp; mode distribution</p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 tabular-nums">
              {paymentChannelAnalytics.recoveryPct}% Recovered
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
              <span>Overall Fee Recovery</span>
              <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                ₹{paymentChannelAnalytics.totalFeesCollected.toLocaleString("en-IN")} / ₹
                {paymentChannelAnalytics.totalBilled.toLocaleString("en-IN")}
              </span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="bg-[#16466f] dark:bg-blue-500 h-full rounded-full transition-all"
                style={{ width: `${paymentChannelAnalytics.recoveryPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-3 pt-1 text-xs">
            {[
              { label: "UPI / QR Code", amount: paymentChannelAnalytics.channels.upi, color: "bg-blue-500" },
              { label: "Cash Counter", amount: paymentChannelAnalytics.channels.cash, color: "bg-emerald-500" },
              {
                label: "Bank / IMPS / Card",
                amount: paymentChannelAnalytics.channels.bank_transfer + paymentChannelAnalytics.channels.other,
                color: "bg-purple-500",
              },
            ].map((ch) => {
              const denom = paymentChannelAnalytics.totalChannelInflow;
              const share = denom > 0 ? Math.round((ch.amount / denom) * 100) : 0;
              return (
                <div key={ch.label} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{ch.label}</span>
                    <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      ₹{ch.amount.toLocaleString("en-IN")} ({share}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div className={`${ch.color} h-full rounded-full`} style={{ width: `${share}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Unified Recent Ledger Transactions */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display">
              Recent Ledger Transactions
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Chronological view of student fee receipts, direct income inflows, and expense vouchers
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap rounded-xl sm:rounded-lg bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs font-semibold gap-1">
            {(
              [
                { id: "all", label: "All Activity" },
                { id: "fees", label: `Fees (${recentPayments.length})` },
                { id: "incomes", label: `Incomes (${recentIncomes.length})` },
                { id: "expenses", label: `Expenses (${recentExpenses.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setLedgerTab(t.id)}
                className={`min-h-[38px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-lg sm:rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  ledgerTab === t.id
                    ? "bg-white dark:bg-[#111c2e] text-slate-900 dark:text-slate-100 shadow-sm"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile Unified Ledger Cards */}
        <div className="md:hidden space-y-2.5">
          {sortedLedgerRows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">
              No financial transactions recorded in this period.
            </div>
          ) : (
            sortedLedgerRows.map((entry) => {
              const isOut = entry.direction === "out";
              return (
                <div
                  key={entry.id}
                  className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-800/50 space-y-1.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-slate-100 truncate">{entry.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {entry.sortDate} • {entry.modeOrParty}
                      </div>
                    </div>
                    <span
                      className={`font-extrabold tabular-nums shrink-0 ${
                        isOut ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {isOut ? "-" : "+"}₹{entry.amount.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/60 dark:border-slate-700">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold capitalize ${
                        entry.kind === "expense" || entry.isReversed
                          ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                          : entry.kind === "income"
                          ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                          : "bg-blue-50 dark:bg-blue-950/60 text-[#16466f] dark:text-blue-300"
                      }`}
                    >
                      {isOut ? <ArrowDownRight size={11} /> : <ArrowUpRight size={11} />}
                      {entry.categoryLabel}
                    </span>
                    <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                      {entry.statusLabel}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Chronological Ledger Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-700 text-[11px]">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Type / Category</th>
                <th className="py-3 px-4">Description / Payee</th>
                <th className="py-3 px-4">Payment Method</th>
                <th className="py-3 px-4 text-right">Amount (₹)</th>
                <th className="py-3 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sortedLedgerRows.map((entry) => {
                const isOut = entry.direction === "out";
                return (
                  <tr key={entry.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {entry.sortDate}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold capitalize ${
                          entry.kind === "expense" || entry.isReversed
                            ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                            : entry.kind === "income"
                            ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                            : "bg-blue-50 dark:bg-blue-950/60 text-[#16466f] dark:text-blue-300"
                        }`}
                      >
                        {isOut ? <ArrowDownRight size={12} /> : <ArrowUpRight size={12} />}
                        {entry.categoryLabel}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-800 dark:text-slate-100 font-medium">
                      {entry.title}
                      {entry.kind === "fee" && entry.subtitle ? ` — ${entry.subtitle}` : ""}
                    </td>
                    <td className="py-3 px-4 uppercase text-slate-500 dark:text-slate-400 font-semibold text-[11px]">
                      {entry.modeOrParty}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-extrabold tabular-nums whitespace-nowrap ${
                        isOut ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {isOut ? "-" : "+"}₹{entry.amount.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          entry.isReversed
                            ? "bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300"
                            : entry.kind === "expense"
                            ? "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                            : "bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300"
                        }`}
                      >
                        {entry.statusLabel}
                      </span>
                    </td>
                  </tr>
                );
              })}

              {sortedLedgerRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400 dark:text-slate-500">
                    No financial transactions recorded in this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {deskView === "cash_profit" && (
        <CashAndProfitPanel
          summary={summary}
          feePayments={feePayments}
          incomes={allIncomes}
          expenses={allExpenses}
          feeRecords={feeRecords}
          onExportStatement={handleExportStatement}
          onOpenIncomeModal={() => setIsIncomeModalOpen(true)}
          onOpenExpenseModal={() => setIsExpenseModalOpen(true)}
        />
      )}

      {deskView === "sales_leads" && (
        <SalesAndLeadsPanel
          incomes={allIncomes}
          onOpenIncomeModal={() => setIsIncomeModalOpen(true)}
        />
      )}

      {deskView === "stock_ops" && (
        <StockAndOperationsPanel
          expenses={allExpenses}
          onDataMutated={loadData}
        />
      )}

      {/* Action Modals */}
      <IncomeModal
        isOpen={isIncomeModalOpen}
        onClose={() => setIsIncomeModalOpen(false)}
        onSuccess={loadData}
      />

      <ExpenseModal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
        onSuccess={loadData}
      />

      <HistoricalFeeModal
        isOpen={isHistoricalModalOpen}
        onClose={() => setIsHistoricalModalOpen(false)}
        onSuccess={() => {
          setIsHistoricalModalOpen(false);
          setNotice("Past / historical fee payment recorded successfully.");
          loadData();
        }}
      />

      <FeeStructuresModal
        isOpen={isFeeStructuresOpen}
        onClose={() => setIsFeeStructuresOpen(false)}
        onStructuresUpdated={loadData}
      />

      <CreateInvoiceModal
        isOpen={isCreateInvoiceOpen}
        onClose={() => setIsCreateInvoiceOpen(false)}
        onSuccess={loadData}
      />

      <BatchInvoiceModal
        isOpen={isBatchInvoiceOpen}
        onClose={() => setIsBatchInvoiceOpen(false)}
        onInvoicesGenerated={loadData}
      />

      <CollectFeeModal
        isOpen={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        record={collectTarget}
        onSuccess={(receiptData) => {
          setCollectTarget(null);
          setActiveReceipt(receiptData);
          setNotice(
            `Payment of ₹${Number(receiptData.amount_paid).toLocaleString("en-IN")} collected. Receipt: ${receiptData.receipt_no}`
          );
          loadData();
        }}
      />

      <PrintableReceiptModal
        isOpen={Boolean(activeReceipt)}
        onClose={() => setActiveReceipt(null)}
        receipt={activeReceipt}
      />

      <WhatsAppNotificationModal
        isOpen={whatsappData.isOpen}
        onClose={() => setWhatsappData({ isOpen: false, targets: [] })}
        type="fee_reminder"
        targets={whatsappData.targets}
        onSuccess={(count) => {
          setWhatsappData({ isOpen: false, targets: [] });
          setNotice(`Queued ${count} WhatsApp fee reminder(s).`);
        }}
      />
    </div>
  );
};
