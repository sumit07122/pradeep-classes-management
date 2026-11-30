import React, { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { 
  Receipt, 
  Briefcase, 
  RefreshCw, 
  ArrowUpRight, 
  ArrowDownRight,
  TrendingUp,
  PlusCircle,
  Layers,
  Users,
  BarChart3,
  CreditCard,
} from "lucide-react";
import { Button } from "../components/common";
import { FinancialSummaryCards } from "../components/finance/FinancialSummaryCards";
import { CashFlowChart } from "../components/finance/CashFlowChart";
import { ExpenseCategoryPie } from "../components/finance/ExpenseCategoryPie";
import { IncomeModal } from "../components/finance/IncomeModal";
import { ExpenseModal } from "../components/finance/ExpenseModal";
import { FeeStructuresModal } from "../components/fees/FeeStructuresModal";
import { getFinancialDashboard, getIncomes, getExpenses } from "../services/financeService";
import { feesService } from "../services/feesService";
import type { FinancialDashboardSummary, InstituteIncome, InstituteExpense } from "../types/finance";
import type { FeeRecord } from "../types/fees";

export const FinanceDashboard: React.FC = () => {
  const [summary, setSummary] = useState<FinancialDashboardSummary | null>(null);
  const [recentIncomes, setRecentIncomes] = useState<InstituteIncome[]>([]);
  const [recentExpenses, setRecentExpenses] = useState<InstituteExpense[]>([]);
  const [feeRecords, setFeeRecords] = useState<FeeRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"all" | "incomes" | "expenses">("all");
  
  // Date range filter
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");

  // Modals
  const [isIncomeModalOpen, setIsIncomeModalOpen] = useState(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isFeeStructuresOpen, setIsFeeStructuresOpen] = useState(false);

  const loadData = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const [dashSummary, incomes, expenses, feeRes] = await Promise.all([
        getFinancialDashboard(startDate || undefined, endDate || undefined),
        getIncomes(),
        getExpenses(),
        feesService.getFeeRecords({ status: "all" }),
      ]);
      setSummary(dashSummary);
      setRecentIncomes(incomes.slice(0, 10));
      setRecentExpenses(expenses.slice(0, 10));
      setFeeRecords(feeRes.data || []);
    } catch (err: any) {
      console.error("Error loading financial dashboard:", err);
      setError(err.message || "Failed to load financial records");
    } finally {
      setIsLoading(false);
    }
  };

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

  const paymentChannelAnalytics = useMemo(() => {
    const channels = { cash: 0, upi: 0, bank_transfer: 0, other: 0 };
    let totalCollected = 0;
    let totalBilled = 0;
    feeRecords.forEach((r) => {
      const paid = Number(r.paid_amount) || 0;
      const due = Number(r.balance_due) || 0;
      totalCollected += paid;
      totalBilled += paid + due;
      if (paid > 0) {
        const mode = (r.payment_mode || "").toLowerCase();
        if (mode === "cash") channels.cash += paid;
        else if (mode === "upi") channels.upi += paid;
        else if (mode === "bank_transfer") channels.bank_transfer += paid;
        else channels.other += paid;
      }
    });
    const recoveryPct = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;
    return { channels, totalCollected, totalBilled, recoveryPct };
  }, [feeRecords]);

  useEffect(() => {
    loadData();
  }, [startDate, endDate]);

  return (
    <div className="space-y-6 pb-12 font-['Inter']">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-[#102f50] text-amber-400">
              <TrendingUp size={20} />
            </span>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight font-['Manrope']">
              Institute Finance & Business Analytics
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Real-time operating income, expense audits, and teacher payroll oversight for Pradeep Classes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-xs">
            <span className="text-[11px] font-semibold text-slate-400">From:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-transparent text-xs text-slate-700 focus:outline-none font-mono"
            />
            <span className="text-[11px] font-semibold text-slate-400 ml-1">To:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-transparent text-xs text-slate-700 focus:outline-none font-mono"
            />
            {(startDate || endDate) && (
              <button
                onClick={() => {
                  setStartDate("");
                  setEndDate("");
                }}
                className="text-[10px] text-slate-400 hover:text-slate-700 font-bold ml-1"
                title="Clear date filter"
              >
                ✕
              </button>
            )}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={loadData}
            disabled={isLoading}
            className="text-xs text-slate-600 border-slate-200 hover:bg-slate-50"
          >
            <RefreshCw size={14} className={`mr-1.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsIncomeModalOpen(true)}
            className="text-xs text-emerald-700 border-emerald-300 hover:bg-emerald-50"
          >
            <PlusCircle size={14} className="mr-1.5 text-emerald-600" />
            Record Income
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsExpenseModalOpen(true)}
            className="text-xs text-rose-700 border-rose-300 hover:bg-rose-50"
          >
            <PlusCircle size={14} className="mr-1.5 text-rose-600" />
            Record Expense
          </Button>

          <Link to="/finance/expenses">
            <Button variant="outline" size="sm" className="text-xs text-slate-700 border-slate-300 hover:bg-slate-50">
              <Receipt size={14} className="mr-1.5 text-slate-500" />
              Expense Ledger
            </Button>
          </Link>

          <Link to="/finance/payroll">
            <Button size="sm" className="text-xs bg-[#102f50] hover:bg-[#163a60] text-white">
              <Briefcase size={14} className="mr-1.5 text-amber-300" />
              Teacher Payroll
            </Button>
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={loadData} className="text-xs text-rose-700 border-rose-300">
            Retry
          </Button>
        </div>
      )}

      {/* Financial KPI Cards */}
      {summary && <FinancialSummaryCards summary={summary} />}

      {/* Quick Finance & Fee Management Hub */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          to="/fees"
          className="bg-white rounded-xl border border-slate-200/90 hover:border-[#16466f] p-4 shadow-xs transition group flex items-center justify-between"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#102f50] text-amber-300 flex items-center justify-center shrink-0">
              <Users size={18} />
            </div>
            <div>
              <div className="text-xs font-extrabold text-slate-900 group-hover:text-[#16466f]">
                Student Custom Fees
              </div>
              <div className="text-[11px] text-slate-500">Set, edit &amp; collect student fees</div>
            </div>
          </div>
          <ArrowUpRight size={15} className="text-slate-400 group-hover:text-[#16466f]" />
        </Link>

        <button
          type="button"
          onClick={() => setIsFeeStructuresOpen(true)}
          className="text-left bg-white rounded-xl border border-slate-200/90 hover:border-amber-400 p-4 shadow-xs transition group flex items-center justify-between cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Layers size={18} />
            </div>
            <div>
              <div className="text-xs font-extrabold text-slate-900 group-hover:text-amber-800">
                Course Fee Plans
              </div>
              <div className="text-[11px] text-slate-500">Manage course &amp; batch fee rates</div>
            </div>
          </div>
          <ArrowUpRight size={15} className="text-slate-400 group-hover:text-amber-700" />
        </button>

        <Link
          to="/finance/payroll"
          className="bg-white rounded-xl border border-slate-200/90 hover:border-emerald-400 p-4 shadow-xs transition group flex items-center justify-between"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Briefcase size={18} />
            </div>
            <div>
              <div className="text-xs font-extrabold text-slate-900 group-hover:text-emerald-800">
                Teacher Payroll
              </div>
              <div className="text-[11px] text-slate-500">Salaries, payouts &amp; slips</div>
            </div>
          </div>
          <ArrowUpRight size={15} className="text-slate-400 group-hover:text-emerald-700" />
        </Link>

        <Link
          to="/finance/expenses"
          className="bg-white rounded-xl border border-slate-200/90 hover:border-rose-400 p-4 shadow-xs transition group flex items-center justify-between"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
              <Receipt size={18} />
            </div>
            <div>
              <div className="text-xs font-extrabold text-slate-900 group-hover:text-rose-800">
                Expense Ledger
              </div>
              <div className="text-[11px] text-slate-500">Vouchers, rent &amp; utilities</div>
            </div>
          </div>
          <ArrowUpRight size={15} className="text-slate-400 group-hover:text-rose-700" />
        </Link>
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
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 font-['Manrope'] flex items-center gap-2">
                <BarChart3 size={17} className="text-[#16466f]" />
                Batch-Wise Fee Collection vs Pending Dues
              </h3>
              <p className="text-xs text-slate-500">
                Collected tuition vs outstanding balance across active batches
              </p>
            </div>
            <Link to="/fees" className="text-xs font-bold text-[#16466f] hover:underline">
              Open Fee Ledger →
            </Link>
          </div>

          {batchFeeAnalytics.rows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 italic">
              No batch fee invoices issued yet. Open Student Custom Fees or Course Fee Plans to start billing.
            </div>
          ) : (
            <div className="space-y-3.5">
              {batchFeeAnalytics.rows.map((row) => {
                const collectedPct = Math.round((row.collected / batchFeeAnalytics.maxVal) * 100);
                const pendingPct = Math.round((row.pending / batchFeeAnalytics.maxVal) * 100);
                return (
                  <div key={row.batchName} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800">{row.batchName}</span>
                      <span className="font-mono text-[11px] text-slate-600">
                        <b className="text-emerald-700">₹{row.collected.toLocaleString("en-IN")}</b>
                        {" / "}
                        <b className="text-rose-600">₹{row.pending.toLocaleString("en-IN")} due</b>
                      </span>
                    </div>
                    <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex">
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
              <div className="flex items-center gap-4 pt-2 text-[11px] text-slate-500">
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
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 font-['Manrope'] flex items-center gap-2">
                <CreditCard size={17} className="text-[#16466f]" />
                Settlement Channels
              </h3>
              <p className="text-xs text-slate-500">Fee recovery &amp; mode distribution</p>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700">
              {paymentChannelAnalytics.recoveryPct}% Recovered
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-semibold text-slate-600">
              <span>Overall Fee Recovery</span>
              <span className="font-mono text-slate-900">
                ₹{paymentChannelAnalytics.totalCollected.toLocaleString("en-IN")} / ₹{paymentChannelAnalytics.totalBilled.toLocaleString("en-IN")}
              </span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="bg-[#16466f] h-full rounded-full transition-all"
                style={{ width: `${paymentChannelAnalytics.recoveryPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-1 text-xs">
            {[
              { label: "UPI / QR Code", amount: paymentChannelAnalytics.channels.upi, color: "bg-blue-500" },
              { label: "Cash Counter", amount: paymentChannelAnalytics.channels.cash, color: "bg-emerald-500" },
              { label: "Bank / IMPS", amount: paymentChannelAnalytics.channels.bank_transfer, color: "bg-purple-500" },
            ].map((ch) => {
              const share =
                paymentChannelAnalytics.totalCollected > 0
                  ? Math.round((ch.amount / paymentChannelAnalytics.totalCollected) * 100)
                  : 0;
              return (
                <div key={ch.label} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">{ch.label}</span>
                    <span className="font-mono font-bold text-slate-900">
                      ₹{ch.amount.toLocaleString("en-IN")} ({share}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className={`${ch.color} h-full rounded-full`} style={{ width: `${share}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recent Ledger Transactions */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h3 className="text-base font-bold text-slate-900 font-['Manrope']">Recent Ledger Transactions</h3>
            <p className="text-xs text-slate-500">Latest recorded income inflows and operational outflows</p>
          </div>

          <div className="flex rounded-lg bg-slate-100 p-1 border border-slate-200 text-xs font-semibold">
            <button
              onClick={() => setActiveTab("all")}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                activeTab === "all" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              All Recent
            </button>
            <button
              onClick={() => setActiveTab("incomes")}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                activeTab === "incomes" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Incomes
            </button>
            <button
              onClick={() => setActiveTab("expenses")}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                activeTab === "expenses" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Expenses
            </button>
          </div>
        </div>

        {/* Transactions Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Type / Category</th>
                <th className="py-3 px-4">Description / Payee</th>
                <th className="py-3 px-4">Payment Method</th>
                <th className="py-3 px-4 text-right">Amount (₹)</th>
                <th className="py-3 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {/* Combine or filter rows */}
              {activeTab !== "expenses" &&
                recentIncomes.map((inc) => (
                  <tr key={inc.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-4 font-mono text-slate-600">{inc.income_date}</td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700">
                        <ArrowUpRight size={12} />
                        {inc.source_type.replace("_", " ")}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-800 font-medium">
                      {inc.description || "Direct income"}
                    </td>
                    <td className="py-3 px-4 uppercase text-slate-500 font-mono text-[11px]">
                      {inc.payment_method.replace("_", " ")}
                    </td>
                    <td className="py-3 px-4 text-right font-extrabold text-emerald-600 font-mono">
                      +₹{Number(inc.amount).toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 uppercase">
                        {inc.status}
                      </span>
                    </td>
                  </tr>
                ))}

              {activeTab !== "incomes" &&
                recentExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-4 font-mono text-slate-600">{exp.expense_date}</td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-rose-50 text-rose-700">
                        <ArrowDownRight size={12} />
                        {exp.category.replace("_", " ")}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-800 font-medium">
                      {exp.vendor_name ? `${exp.vendor_name} — ` : ""}
                      {exp.description || "Operational expense"}
                    </td>
                    <td className="py-3 px-4 uppercase text-slate-500 font-mono text-[11px]">
                      {exp.payment_method.replace("_", " ")}
                    </td>
                    <td className="py-3 px-4 text-right font-extrabold text-rose-600 font-mono">
                      -₹{Number(exp.amount).toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        exp.status === "approved" ? "bg-slate-100 text-slate-700" : "bg-rose-100 text-rose-800"
                      }`}>
                        {exp.status}
                      </span>
                    </td>
                  </tr>
                ))}

              {recentIncomes.length === 0 && recentExpenses.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No transactions recorded in this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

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

      <FeeStructuresModal
        isOpen={isFeeStructuresOpen}
        onClose={() => setIsFeeStructuresOpen(false)}
        onStructuresUpdated={loadData}
      />
    </div>
  );
};
