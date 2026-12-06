import React from "react";
import {
  TrendingUp,
  TrendingDown,
  IndianRupee,
  Wallet,
  AlertCircle,
  ArrowUpRight,
} from "lucide-react";
import type { FinancialDashboardSummary } from "../../types/finance";

interface FinancialSummaryCardsProps {
  summary: FinancialDashboardSummary;
}

export const FinancialSummaryCards: React.FC<FinancialSummaryCardsProps> = ({ summary }) => {
  const collectionRate =
    summary.total_fees_billed > 0
      ? Math.round((summary.total_fees_collected / summary.total_fees_billed) * 100)
      : 0;

  const isSurplus = summary.net_operating_surplus >= 0;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 font-sans">
      {/* 1. Actual Fees Collected */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm transition-all duration-200 ease-out hover:scale-[1.02] hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Fees Collected
          </span>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <IndianRupee size={19} />
          </div>
        </div>
        <div className="flex items-baseline gap-2.5">
          <span className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 font-display tabular-nums">
            ₹{summary.total_fees_collected.toLocaleString("en-IN")}
          </span>
          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800 px-2 py-0.5 rounded-full tabular-nums">
            <ArrowUpRight size={12} className="mr-0.5" />
            {collectionRate}%
          </span>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 mt-2 tabular-nums">
          Total billed: ₹{summary.total_fees_billed.toLocaleString("en-IN")}
        </div>
      </div>

      {/* 2. Outstanding Student Dues */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm transition-all duration-200 ease-out hover:scale-[1.02] hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Outstanding Dues
          </span>
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <AlertCircle size={19} />
          </div>
        </div>
        <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 font-display tabular-nums">
          ₹{summary.outstanding_dues.toLocaleString("en-IN")}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
          Uncollected student installment balances
        </div>
      </div>

      {/* 3. Direct Other Income */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm transition-all duration-200 ease-out hover:scale-[1.02] hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Direct Incomes
          </span>
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Wallet size={19} />
          </div>
        </div>
        <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 font-display tabular-nums">
          ₹{summary.total_other_income.toLocaleString("en-IN")}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
          Study materials, registration &amp; other income
        </div>
      </div>

      {/* 4. Total Institute Expenses */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm transition-all duration-200 ease-out hover:scale-[1.02] hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Institute Expenses
          </span>
          <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <TrendingDown size={19} />
          </div>
        </div>
        <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 font-display tabular-nums">
          ₹{summary.total_expenses.toLocaleString("en-IN")}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
          Rent, utilities, maintenance &amp; payroll vouchers
        </div>
      </div>

      {/* 5. Faculty Payroll Outflow */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm transition-all duration-200 ease-out hover:scale-[1.02] hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Teacher Payroll Paid
          </span>
          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center">
            <Wallet size={19} />
          </div>
        </div>
        <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 font-display tabular-nums">
          ₹{summary.total_teacher_salaries_paid.toLocaleString("en-IN")}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
          Faculty salaries &amp; lecture fees settled
        </div>
      </div>

      {/* 6. Net Operating Result */}
      <div
        className={`rounded-2xl border p-5 shadow-sm transition-all duration-200 ease-out hover:scale-[1.02] hover:shadow-md ${
          isSurplus
            ? "bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/80"
            : "bg-rose-50/70 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/80"
        }`}
      >
        <div className="flex items-center justify-between mb-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Net Operating Result
          </span>
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center ${
              isSurplus ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"
            }`}
          >
            {isSurplus ? <TrendingUp size={19} /> : <TrendingDown size={19} />}
          </div>
        </div>
        <div
          className={`text-2xl font-extrabold font-display tabular-nums ${
            isSurplus ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
          }`}
        >
          {isSurplus ? "+" : "-"}₹
          {Math.abs(summary.net_operating_surplus).toLocaleString("en-IN")}
        </div>
        <div className="text-xs text-slate-600 dark:text-slate-300 mt-2 font-medium">
          {isSurplus
            ? "Net surplus after recorded expenses"
            : "Operating deficit (expenses exceed revenue)"}
        </div>
      </div>
    </div>
  );
};
