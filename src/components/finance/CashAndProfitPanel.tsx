import React, { useMemo } from "react";
import {
  Banknote,
  Building2,
  IndianRupee,
  PiggyBank,
  Smartphone,
  TrendingUp,
  ArrowDownRight,
  ArrowUpRight,
} from "lucide-react";
import { Button, Badge } from "../common";
import type {
  FinancialDashboardSummary,
  InstituteExpense,
  InstituteIncome,
  RecentFeePaymentRow,
} from "../../types/finance";
import type { FeeRecord } from "../../types/fees";

interface CashAndProfitPanelProps {
  summary: FinancialDashboardSummary | null;
  feePayments: RecentFeePaymentRow[];
  incomes: InstituteIncome[];
  expenses: InstituteExpense[];
  feeRecords: FeeRecord[];
  onExportStatement?: () => void;
  onOpenIncomeModal: () => void;
  onOpenExpenseModal: () => void;
}

export const CashAndProfitPanel: React.FC<CashAndProfitPanelProps> = ({
  summary,
  feePayments,
  incomes,
  expenses,
  feeRecords,
  onOpenIncomeModal,
  onOpenExpenseModal,
}) => {
  const analytics = useMemo(() => {
    let cashInFees = 0;
    let upiInFees = 0;
    let bankInFees = 0;

    feePayments
      .filter((p) => !p.is_reversal)
      .forEach((p) => {
        const mode = (p.payment_mode || "").toLowerCase();
        const amt = Number(p.amount) || 0;
        if (mode === "cash") cashInFees += amt;
        else if (mode === "upi") upiInFees += amt;
        else bankInFees += amt;
      });

    const sampledFeesTotal = cashInFees + upiInFees + bankInFees;
    const summaryFeesTotal = Number(summary?.total_fees_collected ?? sampledFeesTotal) || 0;
    if (summaryFeesTotal > sampledFeesTotal && sampledFeesTotal > 0) {
      const scale = summaryFeesTotal / sampledFeesTotal;
      cashInFees = Math.round(cashInFees * scale);
      upiInFees = Math.round(upiInFees * scale);
      bankInFees = Math.max(0, summaryFeesTotal - cashInFees - upiInFees);
    }

    let cashDirectIn = 0;
    let upiDirectIn = 0;
    let bankDirectIn = 0;

    incomes
      .filter((i) => i.status !== "reversed")
      .forEach((i) => {
        const mode = (i.payment_method || "").toLowerCase();
        const amt = Number(i.amount) || 0;
        if (mode === "cash") cashDirectIn += amt;
        else if (mode === "upi") upiDirectIn += amt;
        else bankDirectIn += amt;
      });

    let cashOut = 0;
    let digitalOut = 0;

    expenses
      .filter((e) => e.status !== "reversed")
      .forEach((e) => {
        const mode = (e.payment_method || "").toLowerCase();
        const amt = Number(e.amount) || 0;
        if (mode === "cash") cashOut += amt;
        else digitalOut += amt;
      });

    const totalCashIn = cashInFees + cashDirectIn;
    const totalUpiIn = upiInFees + upiDirectIn;
    const totalBankIn = bankInFees + bankDirectIn;
    const netCashCounter = totalCashIn - cashOut;
    const netBankAndUpi = totalUpiIn + totalBankIn - digitalOut;

    const grossInflow =
      (summary?.total_fees_collected ?? cashInFees + upiInFees + bankInFees) +
      (summary?.total_other_income ?? cashDirectIn + upiDirectIn + bankDirectIn);
    const totalOutflow = summary?.total_expenses ?? cashOut + digitalOut;
    const netProfit = summary?.net_operating_surplus ?? grossInflow - totalOutflow;
    const profitMargin = grossInflow > 0 ? Math.round((netProfit / grossInflow) * 100) : 0;

    // Daily Closing Register grouped by date
    const dailyMap: Record<
      string,
      { date: string; cashIn: number; digitalIn: number; out: number; txCount: number }
    > = {};

    const ensureDay = (d: string) => {
      if (!dailyMap[d]) {
        dailyMap[d] = { date: d, cashIn: 0, digitalIn: 0, out: 0, txCount: 0 };
      }
      return dailyMap[d];
    };

    feePayments
      .filter((p) => !p.is_reversal)
      .forEach((p) => {
        const day = ensureDay(p.payment_date.slice(0, 10));
        const amt = Number(p.amount) || 0;
        if ((p.payment_mode || "").toLowerCase() === "cash") day.cashIn += amt;
        else day.digitalIn += amt;
        day.txCount += 1;
      });

    incomes
      .filter((i) => i.status !== "reversed")
      .forEach((i) => {
        const day = ensureDay(i.income_date.slice(0, 10));
        const amt = Number(i.amount) || 0;
        if ((i.payment_method || "").toLowerCase() === "cash") day.cashIn += amt;
        else day.digitalIn += amt;
        day.txCount += 1;
      });

    expenses
      .filter((e) => e.status !== "reversed")
      .forEach((e) => {
        const day = ensureDay(e.expense_date.slice(0, 10));
        day.out += Number(e.amount) || 0;
        day.txCount += 1;
      });

    const dailyRows = Object.values(dailyMap)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 14);

    // Batch-wise Fee & Recovery Table
    const batchMap: Record<
      string,
      { batch: string; students: Set<string>; billed: number; collected: number; pending: number }
    > = {};
    feeRecords.forEach((r) => {
      const bName = (r.batch_name || "Unassigned").replace(/^Btach\b/i, "Batch");
      if (!batchMap[bName]) {
        batchMap[bName] = {
          batch: bName,
          students: new Set(),
          billed: 0,
          collected: 0,
          pending: 0,
        };
      }
      batchMap[bName].students.add(r.student_id);
      batchMap[bName].billed += Number(r.amount) || 0;
      batchMap[bName].collected += Number(r.paid_amount) || 0;
      batchMap[bName].pending += Number(r.balance_due) || 0;
    });

    const batchRows = Object.values(batchMap).sort((a, b) => b.collected - a.collected);

    return {
      totalCashIn,
      cashOut,
      netCashCounter,
      totalUpiIn,
      totalBankIn,
      digitalOut,
      netBankAndUpi,
      grossInflow,
      totalOutflow,
      netProfit,
      profitMargin,
      dailyRows,
      batchRows,
    };
  }, [summary, feePayments, incomes, expenses, feeRecords]);

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-[#102f50] font-['Manrope'] flex items-center gap-2">
            <PiggyBank size={18} className="text-emerald-600" />
            Pradeep Classes — Cash Counter &amp; Profit Collections
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Daily physical cash drawer tally, UPI/Bank settlement balances, net operating profit, and batch-wise recovery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={onOpenIncomeModal}>
            + Cash/UPI Inflow
          </Button>
          <Button variant="outline" size="sm" onClick={onOpenExpenseModal}>
            − Cash/Bank Payout
          </Button>
        </div>
      </div>

      {/* 4 Cash & Profit KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Net Cash-in-Hand Drawer
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <Banknote size={18} />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
            ₹{analytics.netCashCounter.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1.5 flex items-center justify-between">
            <span>Cash In: ₹{analytics.totalCashIn.toLocaleString("en-IN")}</span>
            <span>Out: ₹{analytics.cashOut.toLocaleString("en-IN")}</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              UPI / QR &amp; Bank Net
            </span>
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center">
              <Smartphone size={18} />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
            ₹{analytics.netBankAndUpi.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1.5 flex items-center justify-between">
            <span>UPI: ₹{analytics.totalUpiIn.toLocaleString("en-IN")}</span>
            <span>Bank: ₹{analytics.totalBankIn.toLocaleString("en-IN")}</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Period Collections
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <IndianRupee size={18} />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 tabular-nums">
            ₹{analytics.grossInflow.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1.5">
            Total Outflow: ₹{analytics.totalOutflow.toLocaleString("en-IN")}
          </div>
        </div>

        <div className="bg-gradient-to-br from-[#102f50] to-[#16466f] text-white rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Net Operating Profit
            </span>
            <TrendingUp size={18} className="text-emerald-300" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold tabular-nums">
              {analytics.netProfit < 0 ? "-" : ""}₹
              {Math.abs(analytics.netProfit).toLocaleString("en-IN")}
            </span>
            <Badge
              variant={analytics.netProfit >= 0 ? "success" : "danger"}
              size="sm"
            >
              {analytics.profitMargin}% margin
            </Badge>
          </div>
          <div className="text-[11px] text-slate-300 mt-1.5">
            After faculty payroll &amp; operational expenses
          </div>
        </div>
      </div>

      {/* Split Tables: Daily Closing Register & Batch-Wise Profitability */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Daily Cash & Collection Closing */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 font-['Manrope']">
                Daily Closing Collection Register
              </h3>
              <p className="text-[11px] text-slate-500">
                Day-wise Cash counter, UPI/Bank inflows, and net surplus
              </p>
            </div>
            <Building2 size={16} className="text-slate-400" />
          </div>

          {analytics.dailyRows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No fee collections, incomes, or expenses recorded in this period.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4 text-right">Cash In</th>
                    <th className="py-2.5 px-4 text-right">UPI / Bank In</th>
                    <th className="py-2.5 px-4 text-right">Outflow</th>
                    <th className="py-2.5 px-4 text-right">Day Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.dailyRows.map((d) => {
                    const net = d.cashIn + d.digitalIn - d.out;
                    return (
                      <tr key={d.date} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono font-semibold text-slate-700 whitespace-nowrap">
                          {new Date(d.date).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-amber-700 tabular-nums">
                          ₹{d.cashIn.toLocaleString("en-IN")}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-sky-700 tabular-nums">
                          ₹{d.digitalIn.toLocaleString("en-IN")}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-rose-600 tabular-nums">
                          {d.out > 0 ? `-₹${d.out.toLocaleString("en-IN")}` : "₹0"}
                        </td>
                        <td className="py-2.5 px-4 text-right font-extrabold tabular-nums">
                          <span
                            className={`inline-flex items-center gap-0.5 ${
                              net >= 0 ? "text-emerald-700" : "text-rose-700"
                            }`}
                          >
                            {net >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                            ₹{Math.abs(net).toLocaleString("en-IN")}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Batch-Wise Collection Efficiency */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 font-['Manrope']">
                Batch-Wise Collection Breakdown
              </h3>
              <p className="text-[11px] text-slate-500">
                Tuition fee realization &amp; pending balances across Pradeep Classes batches
              </p>
            </div>
            <IndianRupee size={16} className="text-slate-400" />
          </div>

          {analytics.batchRows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No active invoices in this launch period yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4">Batch</th>
                    <th className="py-2.5 px-4 text-right">Billed</th>
                    <th className="py-2.5 px-4 text-right">Collected</th>
                    <th className="py-2.5 px-4 text-right">Pending</th>
                    <th className="py-2.5 px-4 text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.batchRows.map((b) => {
                    const pct = b.billed > 0 ? Math.round((b.collected / b.billed) * 100) : 0;
                    return (
                      <tr key={b.batch} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-bold text-slate-800">{b.batch}</td>
                        <td className="py-2.5 px-4 text-right text-slate-600 tabular-nums">
                          ₹{b.billed.toLocaleString("en-IN")}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-emerald-700 tabular-nums">
                          ₹{b.collected.toLocaleString("en-IN")}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-amber-700 tabular-nums">
                          ₹{b.pending.toLocaleString("en-IN")}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <Badge variant={pct >= 75 ? "success" : pct >= 40 ? "warning" : "neutral"} size="sm">
                            {pct}%
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
