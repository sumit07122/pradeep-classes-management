import React, { useState, useEffect, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Receipt,
  Briefcase,
  ArrowUpRight,
  PlusCircle,
  Layers,
  Users,
  BarChart3,
  CreditCard,
  IndianRupee,
  MessageSquare,
  Calendar,
  Wallet,
  AlertTriangle,
  History,
  Sliders,
  Sparkles,
  Printer,
} from "lucide-react";
import { computeFinancialAnalytics } from "../utils/phase6Analytics";
import { printExecutiveFinancialReportPdf } from "../utils/pdfReportGenerator";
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
import { FinanceDeskSettingsPanel } from "../components/finance/FinanceDeskSettingsPanel";
import { FinanceDefaultersWatchlist } from "../components/finance/FinanceDefaultersWatchlist";
import { FinanceUnifiedLedger } from "../components/finance/FinanceUnifiedLedger";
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
import {
  getQueryCache,
  setQueryCache,
  invalidateQueryCache,
  invalidateFinanceCache,
} from "../utils/queryCache";
import { useAuth } from "../hooks/useAuth";
import {
  getRoleSpecification,
  getFinanceSettings,
  saveFinanceSettings,
  type FinanceDeskSettings,
} from "../utils/roleCapabilities";
import { settingsService } from "../services/settingsService";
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
  const requestSeqRef = useRef(0);
  const fetchLockRef = useRef(false);
  const pendingForceRefreshRef = useRef(false);
  const prefsLockRef = useRef(false);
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

  const handleSaveFinancePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prefsLockRef.current) return;
    prefsLockRef.current = true;
    try {
      setError(null);
      const saved = saveFinanceSettings(financePrefs);
      setFinancePrefs(saved);
      await settingsService.syncWorkspacePreferences();
      setNotice(
        `Finance & Billing settings saved (Receipt Prefix: ${saved.receiptPrefix}, UPI: ${saved.instituteUpiId}, Default Mode: ${saved.defaultPaymentMode.toUpperCase()}).`
      );
    } catch (err: any) {
      setError(err?.message || "Saved locally, but remote settings sync failed.");
    } finally {
      prefsLockRef.current = false;
    }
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
    const cacheKey = `finance:${startDate || "all"}:${endDate || "open"}`;

    if (forceRefresh) {
      // Immediately purge the 60s queryCache on mutations so subsequent reads never see stale data
      invalidateFinanceCache();
      invalidateQueryCache(cacheKey);
    } else {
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

    // Acquire try/finally execution lock to prevent overlapping concurrent fetches from racing
    if (fetchLockRef.current && forceRefresh) {
      pendingForceRefreshRef.current = true;
      return;
    }

    fetchLockRef.current = true;
    const reqId = ++requestSeqRef.current;

    try {
      if (!hasLoadedOnceRef.current) {
        setIsLoading(true);
      }
      setError(null);
      const filters = {
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      };
      const [dashSummary, incomes, expenses, payments, feeRes, payrollOutcome] = await Promise.all([
        getFinancialDashboard(filters.startDate, filters.endDate),
        getIncomes(filters),
        getExpenses(filters),
        getRecentFeePayments({ ...filters, limit: 300 }),
        feesService.getFeeRecords({ status: "all", limit: 400 }),
        getTeacherPayrolls(currentMonthStr)
          .then((data) => ({ data, error: null as string | null }))
          .catch((e: any) => ({ data: [] as TeacherPayroll[], error: e?.message || "Failed to load payroll snapshot" })),
      ]);
      if (reqId !== requestSeqRef.current) return;
      if (feeRes.error) {
        throw new Error(feeRes.error);
      }
      if (payrollOutcome.error) {
        setError(payrollOutcome.error);
      }
      const nextFeeRecords = feeRes.data || [];
      const payrolls = payrollOutcome.data;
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
      if (reqId !== requestSeqRef.current) return;
      console.error("Error loading financial dashboard:", err);
      setError(err.message || "Failed to load financial records");
    } finally {
      fetchLockRef.current = false;
      if (reqId === requestSeqRef.current) {
        hasLoadedOnceRef.current = true;
        setIsLoading(false);
      }
      if (pendingForceRefreshRef.current) {
        pendingForceRefreshRef.current = false;
        void loadData(true);
      }
    }
  };

  const handleMutationSuccess = () => {
    invalidateFinanceCache();
    void loadData(true);
  };

  useEffect(() => {
    loadData();
  }, [startDate, endDate]);

  useEffect(() => {
    const onRefresh = () => {
      handleMutationSuccess();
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

  const handlePrintExecutivePdf = () => {
    const analytics = computeFinancialAnalytics({
      feeRecords,
      incomes: allIncomes,
      expenses: allExpenses,
      feePayments,
    });
    printExecutiveFinancialReportPdf({
      analytics,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    });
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
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope'] tracking-tight">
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
            className="min-h-[40px] sm:min-h-0 sm:h-9 px-3.5 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1.5 shadow-sm transition active:scale-95 whitespace-nowrap"
          >
            <IndianRupee size={13} />
            <span>Collect Fee</span>
          </button>
          <button
            type="button"
            onClick={() => setIsBatchInvoiceOpen(true)}
            className="min-h-[40px] sm:min-h-0 sm:h-9 px-3.5 rounded-xl text-xs font-bold bg-white dark:bg-[#111c2e] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap"
          >
            <Sparkles size={13} className="text-indigo-600 dark:text-indigo-400" />
            <span>Batch Billing</span>
          </button>
          <button
            type="button"
            onClick={() => setIsFeeStructuresOpen(true)}
            className="min-h-[40px] sm:min-h-0 sm:h-9 px-3.5 rounded-xl text-xs font-bold bg-white dark:bg-[#111c2e] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap"
          >
            <Layers size={13} className="text-blue-600 dark:text-blue-400" />
            <span>Fee Plans</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenReminder(defaulterRecords.allUnpaid)}
            className="min-h-[40px] sm:min-h-0 sm:h-9 px-3.5 rounded-xl text-xs font-bold bg-white dark:bg-[#111c2e] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap"
          >
            <MessageSquare size={13} className="text-emerald-600 dark:text-emerald-400" />
            <span>Due Reminders ({defaulterRecords.pendingCount})</span>
          </button>
          <button
            type="button"
            onClick={handlePrintExecutivePdf}
            className="min-h-[40px] sm:min-h-0 sm:h-9 px-3.5 rounded-xl text-xs font-bold bg-white dark:bg-[#111c2e] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap cursor-pointer"
          >
            <Printer size={13} className="text-[#16466f] dark:text-blue-400" />
            <span>Executive PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setIsFinanceSettingsOpen((v) => !v)}
            className={`min-h-[40px] sm:min-h-0 sm:h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap ${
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
        <FinanceDeskSettingsPanel
          financePrefs={financePrefs}
          onChange={setFinancePrefs}
          onSave={handleSaveFinancePrefs}
          onOpenFeeStructures={() => setIsFeeStructuresOpen(true)}
          onExportStatement={handleExportStatement}
        />
      )}

      {/* Finance Module Onboarding & Real Data Hub Checklist */}
      <div className="bg-gradient-to-r from-emerald-900 via-emerald-800 to-[#102f50] dark:from-emerald-950 dark:via-slate-950 dark:to-blue-950 rounded-2xl p-5 text-white shadow-md border border-emerald-500/30">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-400/20 border border-emerald-300/40 text-[11px] font-extrabold text-emerald-300 tracking-wide">
              <Sparkles size={12} /> FINANCE MODULE ONBOARDING &amp; REAL DATA HUB
            </span>
            <h2 className="text-base sm:text-lg font-extrabold text-white mt-1 font-['Manrope']">
              Complete Your Institute Finance Setup in 3 Easy Steps
            </h2>
            <p className="text-xs text-slate-200 mt-0.5 leading-relaxed max-w-2xl">
              Follow this interactive checklist to initialize fee structures, log cash receipts, track operational expenses, and unlock real-time profit &amp; loss analytics.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
          <div className="p-3.5 rounded-xl bg-white/10 dark:bg-black/20 border border-white/15 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <span className="w-5 h-5 rounded-full bg-amber-400 text-slate-900 font-extrabold flex items-center justify-center text-[10px]">1</span>
                <span>Configure Fee Plans</span>
              </div>
              <p className="text-[11px] text-slate-200 mt-1 leading-relaxed">
                Define course tuition rates, installments, and packages for batches.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsFeeStructuresOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white text-slate-900 hover:bg-slate-100 text-xs font-extrabold transition active:scale-95"
            >
              <span>Manage Fee Plans</span>
              <ArrowUpRight size={13} />
            </button>
          </div>

          <div className="p-3.5 rounded-xl bg-white/10 dark:bg-black/20 border border-white/15 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <span className="w-5 h-5 rounded-full bg-amber-400 text-slate-900 font-extrabold flex items-center justify-center text-[10px]">2</span>
                <span>Record Incomes &amp; Expenses</span>
              </div>
              <p className="text-[11px] text-slate-200 mt-1 leading-relaxed">
                Log miscellaneous institute receipts and operational expense vouchers.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsIncomeModalOpen(true)}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-extrabold transition active:scale-95"
              >
                <PlusCircle size={12} /> Income
              </button>
              <button
                type="button"
                onClick={() => setIsExpenseModalOpen(true)}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold transition active:scale-95"
              >
                <PlusCircle size={12} /> Expense
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-white/10 dark:bg-black/20 border border-white/15 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <span className="w-5 h-5 rounded-full bg-amber-400 text-slate-900 font-extrabold flex items-center justify-center text-[10px]">3</span>
                <span>Collect Student Fees</span>
              </div>
              <p className="text-[11px] text-slate-200 mt-1 leading-relaxed">
                Issue digital fee receipts and track real-time collection recovery rates.
              </p>
            </div>
            <button
              type="button"
              onClick={handleQuickCollectFee}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-amber-400 text-slate-900 hover:bg-amber-300 text-xs font-extrabold transition active:scale-95"
            >
              <IndianRupee size={13} />
              <span>Collect Fee Now</span>
            </button>
          </div>
        </div>
      </div>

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
                iconBgClass: "bg-emerald-50 dark:bg-emerald-950/50",
                iconColorClass: "text-emerald-700 dark:text-emerald-300",
                onClick: () => setIsCreateInvoiceOpen(true),
              },
              {
                id: "add-income",
                label: "Add Income",
                icon: PlusCircle,
                iconBgClass: "bg-blue-50 dark:bg-blue-950/50",
                iconColorClass: "text-blue-700 dark:text-blue-300",
                onClick: () => setIsIncomeModalOpen(true),
              },
              {
                id: "add-expense",
                label: "Add Expense",
                icon: Receipt,
                iconBgClass: "bg-rose-50 dark:bg-rose-950/50",
                iconColorClass: "text-rose-700 dark:text-rose-300",
                onClick: () => setIsExpenseModalOpen(true),
              },
              {
                id: "past-fee",
                label: "Past Fee",
                icon: History,
                iconBgClass: "bg-amber-50 dark:bg-amber-950/50",
                iconColorClass: "text-amber-700 dark:text-amber-300",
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
                iconBgClass: "bg-indigo-50 dark:bg-indigo-950/50",
                iconColorClass: "text-indigo-700 dark:text-indigo-300",
                onClick: () => switchFinanceDesk("cash_profit"),
              },
              {
                id: "sales-leads",
                label: "Sales & Leads",
                icon: Users,
                iconBgClass: "bg-sky-50 dark:bg-sky-950/50",
                iconColorClass: "text-sky-700 dark:text-sky-300",
                onClick: () => switchFinanceDesk("sales_leads"),
              },
              {
                id: "stock-ops",
                label: "Stock Ops",
                icon: Layers,
                iconBgClass: "bg-purple-50 dark:bg-purple-950/50",
                iconColorClass: "text-purple-700 dark:text-purple-300",
                onClick: () => switchFinanceDesk("stock_ops"),
              },
              {
                id: "payroll",
                label: "Payroll",
                icon: Briefcase,
                iconBgClass: "bg-teal-50 dark:bg-teal-950/50",
                iconColorClass: "text-teal-700 dark:text-teal-300",
                badgeCount: payrollSnapshot.pendingCount,
                onClick: () => navigate("/payroll"),
              },
            ]}
          />
        </div>
      </div>

      {/* Finance, Accounts & Dedicated Ledgers Hub */}
      <section className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope'] flex items-center gap-2">
              <IndianRupee size={16} className="text-emerald-600 dark:text-emerald-400" />
              <span>Finance, Accounts &amp; Dedicated Ledgers</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Centralized accounting ledgers, P&amp;L analytics, counter collections, vouchers, and faculty payroll registers
            </p>
          </div>
          <Badge variant="green" size="sm">
            8 Dedicated Ledgers
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              id: "fin-overview",
              label: "Finance Overview & P&L",
              desc: "Net surplus, revenue vs expense trends, and collection rate",
              badge: "P&L",
              icon: BarChart3,
              active: deskView === "overview",
              onClick: () => switchFinanceDesk("overview"),
            },
            {
              id: "fin-cash-profit",
              label: "Cash & Profit Desk",
              desc: "Counter cash drawer, UPI settlements, and net profit margin",
              badge: "Desk",
              icon: Wallet,
              active: deskView === "cash_profit",
              onClick: () => switchFinanceDesk("cash_profit"),
            },
            {
              id: "fin-sales-leads",
              label: "Sales & Leads CRM",
              desc: "Enquiry funnel conversion value and projected fee revenue",
              badge: "CRM",
              icon: Users,
              active: deskView === "sales_leads",
              onClick: () => switchFinanceDesk("sales_leads"),
            },
            {
              id: "fin-stock-ops",
              label: "Stock & Campus Ops",
              desc: "Study material inventory, uniform kits, and asset ledger",
              badge: "Ops",
              icon: Layers,
              active: deskView === "stock_ops",
              onClick: () => switchFinanceDesk("stock_ops"),
            },
            {
              id: "fin-fee-records",
              label: "Fee Records & Collections",
              desc: "Student invoices, partial installments, and receipt printing",
              badge: "Ledger",
              icon: IndianRupee,
              active: false,
              onClick: () => navigate("/fees"),
            },
            {
              id: "fin-expenses",
              label: "Expense & Income Ledger",
              desc: "Day-to-day operational vouchers, rent, and miscellaneous income",
              badge: "Vouchers",
              icon: Receipt,
              active: false,
              onClick: () => navigate("/expenses"),
            },
            {
              id: "fin-payroll",
              label: "Teacher Payroll",
              desc: "Monthly faculty remuneration, per-lecture payouts, and payslips",
              badge: payrollSnapshot.pendingCount > 0 ? `${payrollSnapshot.pendingCount} Due` : "Salaries",
              icon: Briefcase,
              active: false,
              onClick: () => navigate("/payroll"),
            },
            {
              id: "fin-reports",
              label: "Export & Data Hub",
              desc: "Download audited CSV statements for fees, expenses, and attendance",
              badge: "CSV",
              icon: Printer,
              active: false,
              onClick: () => navigate("/reports"),
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`group text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${
                  item.active
                    ? "bg-[#16466f]/5 dark:bg-blue-950/40 border-[#16466f] dark:border-blue-500 shadow-xs"
                    : "bg-slate-50/70 dark:bg-[#0f172a] border-slate-200/80 dark:border-slate-800 hover:border-[#16466f]/50 dark:hover:border-blue-500/50 hover:bg-white dark:hover:bg-[#152238]"
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition ${
                    item.active
                      ? "bg-[#16466f] dark:bg-blue-600 text-white"
                      : "bg-white dark:bg-slate-800 text-[#16466f] dark:text-blue-400 border border-slate-200/80 dark:border-slate-700 group-hover:bg-[#16466f] group-hover:text-white dark:group-hover:bg-blue-600"
                  }`}
                >
                  <Icon size={17} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                      {item.label}
                    </span>
                    <span className="px-1.5 py-0.5 text-[9px] font-extrabold uppercase rounded bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 shrink-0">
                      {item.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-snug">
                    {item.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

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
                const val = e.target.value;
                setPeriodPreset("custom");
                setStartDate(val);
                if (val && endDate && val > endDate) setEndDate(val);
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
                const val = e.target.value;
                setPeriodPreset("custom");
                setEndDate(val);
                if (val && startDate && val < startDate) setStartDate(val);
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
          <FinanceDefaultersWatchlist
            duesTab={duesTab}
            onChangeDuesTab={setDuesTab}
            defaulterRecords={defaulterRecords}
            todayCounter={todayCounter}
            payrollSnapshot={payrollSnapshot}
            todayStr={todayStr}
            currentMonthStr={currentMonthStr}
            onCollect={(rec) => setCollectTarget(rec)}
            onOpenBatchInvoice={() => setIsBatchInvoiceOpen(true)}
            onOpenReminder={handleOpenReminder}
          />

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
          <FinanceUnifiedLedger
            ledgerTab={ledgerTab}
            onChangeLedgerTab={setLedgerTab}
            entries={sortedLedgerRows}
            counts={{
              fees: recentPayments.length,
              incomes: recentIncomes.length,
              expenses: recentExpenses.length,
            }}
          />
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
          onDataMutated={handleMutationSuccess}
        />
      )}

      {/* Action Modals */}
      <IncomeModal
        isOpen={isIncomeModalOpen}
        onClose={() => setIsIncomeModalOpen(false)}
        onSuccess={handleMutationSuccess}
      />

      <ExpenseModal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
        onSuccess={handleMutationSuccess}
      />

      <HistoricalFeeModal
        isOpen={isHistoricalModalOpen}
        onClose={() => setIsHistoricalModalOpen(false)}
        onSuccess={() => {
          setIsHistoricalModalOpen(false);
          setNotice("Past / historical fee payment recorded successfully.");
          handleMutationSuccess();
        }}
      />

      <FeeStructuresModal
        isOpen={isFeeStructuresOpen}
        onClose={() => setIsFeeStructuresOpen(false)}
        onStructuresUpdated={handleMutationSuccess}
      />

      <CreateInvoiceModal
        isOpen={isCreateInvoiceOpen}
        onClose={() => setIsCreateInvoiceOpen(false)}
        onSuccess={handleMutationSuccess}
      />

      <BatchInvoiceModal
        isOpen={isBatchInvoiceOpen}
        onClose={() => setIsBatchInvoiceOpen(false)}
        onInvoicesGenerated={handleMutationSuccess}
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
          handleMutationSuccess();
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
export default FinanceDashboard;