import React from "react";
import { Search, AlertTriangle, Inbox, RefreshCw } from "lucide-react";

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "center" | "right";
  className?: string;
  render: (row: T, index: number) => React.ReactNode;
}

export interface ResponsiveDataViewProps<T> {
  data: T[];
  columns: TableColumn<T>[];
  getRowKey: (row: T, index: number) => string;
  renderMobileCard: (row: T, index: number) => React.ReactNode;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  searchPlaceholder?: string;
  filterSlot?: React.ReactNode;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  onRowClick?: (row: T) => void;
  maxTableHeightClass?: string;
  footerLeft?: React.ReactNode;
  footerRight?: React.ReactNode;
}

export function ResponsiveDataView<T>({
  data,
  columns,
  getRowKey,
  renderMobileCard,
  searchQuery,
  onSearchChange,
  searchPlaceholder = "Search records...",
  filterSlot,
  isLoading = false,
  error = null,
  onRetry,
  emptyTitle = "No records found",
  emptyDescription = "Try adjusting your search or filter selections.",
  onRowClick,
  maxTableHeightClass = "max-h-[68vh]",
  footerLeft,
  footerRight,
}: ResponsiveDataViewProps<T>) {
  return (
    <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
      {(onSearchChange || filterSlot) && (
        <div className="p-3.5 sm:p-4 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {onSearchChange && (
            <div className="relative flex-1 max-w-md">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery ?? ""}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full h-9 pl-9 pr-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#16466f] dark:focus:border-blue-500"
              />
            </div>
          )}
          {filterSlot && <div className="flex flex-wrap items-center gap-2">{filterSlot}</div>}
        </div>
      )}

      {error ? (
        <div className="p-8 text-center space-y-3">
          <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <AlertTriangle size={20} />
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Could not load records
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">{error}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#102f50] hover:bg-[#16466f] text-white text-xs font-bold transition"
            >
              <RefreshCw size={13} />
              Retry
            </button>
          )}
        </div>
      ) : isLoading ? (
        <div className="p-4 space-y-2.5 animate-pulse">
          {[1, 2, 3, 4].map((row) => (
            <div
              key={row}
              className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800/70"
            />
          ))}
        </div>
      ) : data.length === 0 ? (
        <div className="py-12 px-4 text-center space-y-2">
          <Inbox size={28} className="mx-auto text-slate-300 dark:text-slate-600" />
          <div className="text-sm font-bold text-slate-800 dark:text-slate-100">{emptyTitle}</div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            {emptyDescription}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Card View */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {data.map((row, idx) => (
              <div
                key={getRowKey(row, idx)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={onRowClick ? "cursor-pointer active:bg-slate-50 dark:active:bg-slate-800/50" : ""}
              >
                {renderMobileCard(row, idx)}
              </div>
            ))}
          </div>

          {/* Desktop Table with Sticky Header */}
          <div className={`hidden md:block overflow-auto ${maxTableHeightClass}`}>
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[11px] border-b border-slate-200 dark:border-slate-800">
                <tr>
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      className={`py-3 px-4 whitespace-nowrap ${
                        col.align === "right"
                          ? "text-right"
                          : col.align === "center"
                            ? "text-center"
                            : "text-left"
                      } ${col.className || ""}`}
                    >
                      {col.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {data.map((row, idx) => (
                  <tr
                    key={getRowKey(row, idx)}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`hover:bg-slate-50/75 dark:hover:bg-slate-800/40 transition-colors ${
                      onRowClick ? "cursor-pointer" : ""
                    }`}
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={`py-3 px-4 ${
                          col.align === "right"
                            ? "text-right"
                            : col.align === "center"
                              ? "text-center"
                              : "text-left"
                        } ${col.className || ""}`}
                      >
                        {col.render(row, idx)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {(footerLeft || footerRight) && (
        <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <div>{footerLeft}</div>
          <div>{footerRight}</div>
        </div>
      )}
    </div>
  );
}
