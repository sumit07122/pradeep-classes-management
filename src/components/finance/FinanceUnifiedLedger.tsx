import React, { useMemo, useState } from "react";
import { ArrowUpRight, ArrowDownRight, Search } from "lucide-react";
import type { UnifiedLedgerEntry } from "../../utils/financeHelpers";

interface FinanceUnifiedLedgerProps {
  ledgerTab: "all" | "fees" | "incomes" | "expenses";
  onChangeLedgerTab: (tab: "all" | "fees" | "incomes" | "expenses") => void;
  entries: UnifiedLedgerEntry[];
  counts: {
    fees: number;
    incomes: number;
    expenses: number;
  };
}

export const FinanceUnifiedLedger: React.FC<FinanceUnifiedLedgerProps> = ({
  ledgerTab,
  onChangeLedgerTab,
  entries,
  counts,
}) => {
  const [searchQuery, setSearchQuery] = useState("");

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(q) ||
        (entry.subtitle || "").toLowerCase().includes(q) ||
        entry.categoryLabel.toLowerCase().includes(q) ||
        entry.modeOrParty.toLowerCase().includes(q) ||
        entry.sortDate.toLowerCase().includes(q)
    );
  }, [entries, searchQuery]);

  return (
    <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display">
            Recent Ledger Transactions
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Chronological view of student fee receipts, direct income inflows, and expense vouchers
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 h-9 min-w-[210px]">
            <Search size={14} className="text-slate-400 shrink-0" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter ledger entries..."
              aria-label="Filter ledger transactions"
              className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap rounded-xl sm:rounded-lg bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs font-semibold gap-1">
            {(
              [
                { id: "all", label: "All Activity" },
                { id: "fees", label: `Fees (${counts.fees})` },
                { id: "incomes", label: `Incomes (${counts.incomes})` },
                { id: "expenses", label: `Expenses (${counts.expenses})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeLedgerTab(t.id)}
                className={`min-h-[38px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-lg sm:rounded-md transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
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
      </div>

      {/* Mobile Unified Ledger Cards */}
      <div className="md:hidden space-y-2.5">
        {visibleEntries.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">
            No financial transactions recorded in this period.
          </div>
        ) : (
          visibleEntries.map((entry) => {
            const isOut = entry.direction === "out";
            return (
              <div
                key={entry.id}
                className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-800/50 space-y-1.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                      {entry.title}
                    </div>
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

      {/* Desktop Chronological Sticky Table */}
      <div className="hidden md:block max-h-[440px] overflow-auto rounded-xl border border-slate-200/70 dark:border-slate-800">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-700 text-[11px]">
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
            {visibleEntries.map((entry) => {
              const isOut = entry.direction === "out";
              return (
                <tr
                  key={entry.id}
                  className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                >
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

            {visibleEntries.length === 0 && (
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
  );
};
