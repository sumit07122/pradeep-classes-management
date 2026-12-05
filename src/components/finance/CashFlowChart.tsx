import React from "react";
import type { MonthlyTrendPoint } from "../../types/finance";

interface CashFlowChartProps {
  trends: MonthlyTrendPoint[];
}

function formatMonthShort(ym: string): string {
  const parts = ym.split("-");
  if (parts.length !== 2) return ym;
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
  if (Number.isNaN(dt.getTime())) return ym;
  return dt.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
}

export const CashFlowChart: React.FC<CashFlowChartProps> = ({ trends }) => {
  const maxVal = Math.max(
    ...trends.map((t) => Math.max(t.income, t.expense)),
    10000
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 shadow-sm font-sans h-full flex flex-col justify-between overflow-hidden">
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
          <div>
            <h3 className="text-base font-bold text-slate-900 font-display">
              Monthly Cash Flow Trend
            </h3>
            <p className="text-xs text-slate-500">
              6-month comparison of total income vs institute expenses
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" />
              <span className="text-slate-600">Income</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-rose-500 inline-block" />
              <span className="text-slate-600">Expenses</span>
            </div>
          </div>
        </div>

        <div className="h-48 sm:h-52 flex items-end justify-between gap-1.5 sm:gap-3 pt-4 pb-2 border-b border-slate-100">
          {trends.length === 0 ? (
            <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
              No cash flow activity recorded yet.
            </div>
          ) : (
            trends.map((t, idx) => {
              const incHeight = Math.round((t.income / maxVal) * 100);
              const expHeight = Math.round((t.expense / maxVal) * 100);

              return (
                <div key={idx} className="flex-1 min-w-0 flex flex-col items-center h-full justify-end group">
                  <div className="w-full flex items-end justify-center gap-1 sm:gap-1.5 h-full">
                    <div
                      style={{ height: `${Math.max(incHeight, 4)}%` }}
                      className="w-3 sm:w-6 bg-emerald-500 rounded-t-md transition-all group-hover:bg-emerald-600"
                      title={`${formatMonthShort(t.month)} Income: ₹${t.income.toLocaleString("en-IN")}`}
                    />
                    <div
                      style={{ height: `${Math.max(expHeight, 4)}%` }}
                      className="w-3 sm:w-6 bg-rose-500 rounded-t-md transition-all group-hover:bg-rose-600"
                      title={`${formatMonthShort(t.month)} Expense: ₹${t.expense.toLocaleString("en-IN")}`}
                    />
                  </div>
                  <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500 mt-2 tabular-nums truncate max-w-full">
                    {formatMonthShort(t.month)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="flex justify-between items-center text-[11px] font-medium text-slate-400 mt-3 tabular-nums">
        <span>₹0</span>
        <span>Peak: ₹{maxVal.toLocaleString("en-IN")}</span>
      </div>
    </div>
  );
};
