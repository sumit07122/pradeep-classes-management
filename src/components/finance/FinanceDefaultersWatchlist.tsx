import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Clock,
  Users,
  MessageSquare,
  CheckCircle2,
  Wallet,
  Briefcase,
  Search,
} from "lucide-react";
import { Button } from "../common";
import type { FeeRecord } from "../../types/fees";

interface TodayCounterSnapshot {
  cash: number;
  upi: number;
  bank: number;
  other: number;
  totalInflow: number;
  todayExpenses: number;
  netDrawer: number;
  txnCount: number;
}

interface PayrollSnapshot {
  pendingCount: number;
  pendingAmount: number;
  paidCount: number;
  paidAmount: number;
}

interface FinanceDefaultersWatchlistProps {
  duesTab: "overdue" | "pending";
  onChangeDuesTab: (tab: "overdue" | "pending") => void;
  defaulterRecords: {
    overdueCount: number;
    pendingCount: number;
    list: FeeRecord[];
    allUnpaid: FeeRecord[];
  };
  todayCounter: TodayCounterSnapshot;
  payrollSnapshot: PayrollSnapshot;
  todayStr: string;
  currentMonthStr: string;
  onCollect: (record: FeeRecord) => void;
  onOpenBatchInvoice: () => void;
  onOpenReminder: (targets: FeeRecord[]) => void;
}

export const FinanceDefaultersWatchlist: React.FC<FinanceDefaultersWatchlistProps> = ({
  duesTab,
  onChangeDuesTab,
  defaulterRecords,
  todayCounter,
  payrollSnapshot,
  todayStr,
  currentMonthStr,
  onCollect,
  onOpenBatchInvoice,
  onOpenReminder,
}) => {
  const [searchQuery, setSearchQuery] = useState("");

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return defaulterRecords.list;
    return defaulterRecords.allUnpaid
      .filter((rec) => {
        const isOverdue =
          rec.status === "overdue" || Boolean(rec.due_date && rec.due_date < todayStr);
        if (duesTab === "overdue" && !isOverdue) return false;
        return (
          (rec.student_name || "").toLowerCase().includes(q) ||
          (rec.admission_no || "").toLowerCase().includes(q) ||
          (rec.batch_name || "").toLowerCase().includes(q) ||
          (rec.title || "").toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [defaulterRecords, duesTab, searchQuery, todayStr]);

  return (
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
                Collect overdue installments or send fee reminders in one click
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex rounded-xl sm:rounded-lg bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => onChangeDuesTab("overdue")}
                  className={`min-h-[36px] sm:min-h-0 px-3 py-1 rounded-lg sm:rounded-md transition cursor-pointer tabular-nums ${
                    duesTab === "overdue"
                      ? "bg-white dark:bg-[#111c2e] text-rose-700 dark:text-rose-400 shadow-sm"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Overdue ({defaulterRecords.overdueCount})
                </button>
                <button
                  type="button"
                  onClick={() => onChangeDuesTab("pending")}
                  className={`min-h-[36px] sm:min-h-0 px-3 py-1 rounded-lg sm:rounded-md transition cursor-pointer tabular-nums ${
                    duesTab === "pending"
                      ? "bg-white dark:bg-[#111c2e] text-slate-900 dark:text-slate-100 shadow-sm"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  All Pending ({defaulterRecords.pendingCount})
                </button>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={onOpenBatchInvoice}
                icon={<Users size={13} />}
              >
                Batch Bill
              </Button>

              {defaulterRecords.allUnpaid.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenReminder(defaulterRecords.allUnpaid)}
                  icon={<MessageSquare size={13} className="text-emerald-600" />}
                  className="border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100"
                >
                  Remind All
                </Button>
              )}
            </div>
          </div>

          {defaulterRecords.allUnpaid.length > 0 && (
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 h-9">
              <Search size={14} className="text-slate-400 shrink-0" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search pending dues by student, admission ID, or batch..."
                aria-label="Search pending dues"
                className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
          )}

          {filteredList.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CheckCircle2 size={28} className="mx-auto text-emerald-500" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                {searchQuery.trim()
                  ? "No pending dues match your search filter."
                  : duesTab === "overdue"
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
                {filteredList.map((rec) => {
                  const isOverdue =
                    rec.status === "overdue" || Boolean(rec.due_date && rec.due_date < todayStr);
                  return (
                    <div
                      key={rec.id}
                      className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            {rec.student_name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {rec.admission_no} • {rec.batch_name}
                          </div>
                        </div>
                        <span className="font-extrabold text-rose-600 dark:text-rose-400 tabular-nums shrink-0 text-sm">
                          ₹{rec.balance_due.toLocaleString("en-IN")}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                          {rec.title}
                        </span>
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                            isOverdue
                              ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                              : "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          Due {rec.due_date}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={() => onCollect(rec)}
                          className="flex-1 min-h-[44px] py-2 rounded-xl bg-[#102f50] hover:bg-[#16466f] active:scale-[0.98] text-white text-xs font-bold transition cursor-pointer"
                        >
                          Collect Payment
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenReminder([rec])}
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

              {/* Desktop Sticky Table */}
              <div className="hidden md:block max-h-[380px] overflow-auto rounded-xl border border-slate-200/70 dark:border-slate-800">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-700 text-[11px]">
                    <tr>
                      <th className="py-2.5 px-3">Student</th>
                      <th className="py-2.5 px-3">Batch &amp; Fee</th>
                      <th className="py-2.5 px-3">Due Date</th>
                      <th className="py-2.5 px-3 text-right">Balance Due</th>
                      <th className="py-2.5 px-3 text-right">Quick Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredList.map((rec) => {
                      const isOverdue =
                        rec.status === "overdue" || Boolean(rec.due_date && rec.due_date < todayStr);
                      return (
                        <tr
                          key={rec.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900 dark:text-slate-100">
                              {rec.student_name}
                            </div>
                            <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                              {rec.admission_no}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div
                              className="font-medium text-slate-700 dark:text-slate-200 truncate max-w-[180px]"
                              title={rec.title}
                            >
                              {rec.title}
                            </div>
                            <div className="text-[11px] text-slate-400 dark:text-slate-500">
                              {rec.batch_name}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 tabular-nums">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                isOverdue
                                  ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                                  : "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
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
                                onClick={() => onCollect(rec)}
                                className="px-2.5 py-1 rounded-lg bg-[#102f50] hover:bg-[#16466f] text-white text-[11px] font-bold transition cursor-pointer"
                              >
                                Collect
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenReminder([rec])}
                                className="p-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 transition cursor-pointer"
                                title="Send WhatsApp fee reminder"
                                aria-label={`Send WhatsApp reminder to ${rec.student_name}`}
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
          <Link
            to="/fees"
            className="min-h-[36px] inline-flex items-center font-bold text-[#16466f] dark:text-blue-400 hover:underline"
          >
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
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Today&apos;s Total Inflow
            </span>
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
                  todayCounter.netDrawer >= 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-700 dark:text-rose-400"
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
            <Link
              to="/finance/payroll"
              className="min-h-[36px] inline-flex items-center text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline"
            >
              Manage →
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 p-3">
              <div className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">
                Pending
              </div>
              <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 font-display tabular-nums mt-0.5">
                ₹{payrollSnapshot.pendingAmount.toLocaleString("en-IN")}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {payrollSnapshot.pendingCount} sheets
              </div>
            </div>
            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 p-3">
              <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                Disbursed
              </div>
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
  );
};
