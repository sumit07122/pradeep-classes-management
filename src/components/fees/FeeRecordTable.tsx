import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  IndianRupee,
  FileText,
  CheckCircle2,
  MessageSquare,
  Calendar,
  Edit2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Badge, Button } from '../common';
import type { FeeRecord, FeeStatus } from '../../types/fees';

interface FeeRecordTableProps {
  records: FeeRecord[];
  statusFilter: FeeStatus | 'all';
  onStatusFilterChange: (status: FeeStatus | 'all') => void;
  searchTerm: string;
  onSearchChange: (q: string) => void;
  startDate?: string;
  endDate?: string;
  onStartDateChange?: (d: string) => void;
  onEndDateChange?: (d: string) => void;
  onCollectPayment: (record: FeeRecord) => void;
  onEditRecord?: (record: FeeRecord) => void;
  onViewReceipt: (record: FeeRecord) => void;
  onViewHistory?: (record: FeeRecord) => void;
  onSendWhatsAppReminder?: (record: FeeRecord) => void;
  canManageFees: boolean;
}

export const FeeRecordTable: React.FC<FeeRecordTableProps> = ({
  records,
  statusFilter,
  onStatusFilterChange,
  searchTerm,
  onSearchChange,
  startDate = "",
  endDate = "",
  onStartDateChange,
  onEndDateChange,
  onCollectPayment,
  onEditRecord,
  onViewReceipt,
  onViewHistory,
  onSendWhatsAppReminder,
  canManageFees,
}) => {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, searchTerm, startDate, endDate]);

  const effectivePageSize = pageSize === -1 ? Math.max(1, records.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(records.length / effectivePageSize));
  const safePage = Math.min(page, totalPages);

  const paginatedRecords = useMemo(() => {
    const start = (safePage - 1) * effectivePageSize;
    return records.slice(start, start + effectivePageSize);
  }, [records, safePage, effectivePageSize]);

  const filterTabs: { label: string; value: FeeStatus | 'all' }[] = [
    { label: 'All Records', value: 'all' },
    { label: 'Pending', value: 'pending' },
    { label: 'Partial', value: 'partial' },
    { label: 'Paid', value: 'paid' },
    { label: 'Overdue', value: 'overdue' },
  ];

  return (
    <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
      {/* Controls Bar */}
      <div className="p-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-slate-50/50 dark:bg-[#0f1a2c]">
        {/* Status Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {filterTabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => onStatusFilterChange(tab.value)}
              className={`h-9 px-3 text-xs font-semibold rounded-xl transition-colors cursor-pointer ${
                statusFilter === tab.value
                  ? 'bg-[#16466f] dark:bg-blue-600 text-white shadow-sm'
                  : 'bg-white dark:bg-[#111c2e] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Date Filters & Search Field */}
        <div className="flex flex-wrap items-center gap-2">
          {onStartDateChange && (
            <div className="h-9 flex items-center gap-1.5 px-2.5 bg-white dark:bg-[#111c2e] border border-slate-200 dark:border-slate-700 rounded-xl text-xs shadow-sm">
              <Calendar size={13} className="text-[#102f50] dark:text-blue-400" />
              <span className="text-[10px] uppercase font-bold text-slate-400">From</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => onStartDateChange(e.target.value)}
                className="text-xs font-semibold text-slate-800 dark:text-slate-100 bg-transparent border-0 focus:outline-none cursor-pointer"
                title="Filter records from date"
              />
              {startDate && (
                <button
                  type="button"
                  onClick={() => onStartDateChange("")}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-bold ml-1 text-xs"
                  title="Clear start date"
                >
                  ×
                </button>
              )}
            </div>
          )}

          {onEndDateChange && (
            <div className="h-9 flex items-center gap-1.5 px-2.5 bg-white dark:bg-[#111c2e] border border-slate-200 dark:border-slate-700 rounded-xl text-xs shadow-sm">
              <Calendar size={13} className="text-[#102f50] dark:text-blue-400" />
              <span className="text-[10px] uppercase font-bold text-slate-400">To</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => onEndDateChange(e.target.value)}
                className="text-xs font-semibold text-slate-800 dark:text-slate-100 bg-transparent border-0 focus:outline-none cursor-pointer"
                title="Filter records to date"
              />
              {endDate && (
                <button
                  type="button"
                  onClick={() => onEndDateChange("")}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-bold ml-1 text-xs"
                  title="Clear end date"
                >
                  ×
                </button>
              )}
            </div>
          )}

          {/* Search Field */}
          <div className="relative max-w-xs w-full">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search by student, admission, receipt..."
              className="w-full h-9 pl-9 pr-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111c2e] text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#16466f] dark:focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Mobile Fee Record Cards (Paginated) */}
      <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
        {paginatedRecords.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No fee records found matching your filter criteria.
          </div>
        ) : (
          paginatedRecords.map((r) => {
            const isSettled = r.status === 'paid';
            const hasReceipt = Boolean(r.receipt_no);
            return (
              <div key={r.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-slate-100 text-sm truncate">{r.student_name}</div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{r.admission_no}</div>
                  </div>
                  <Badge
                    variant={
                      r.status === 'paid'
                        ? 'success'
                        : r.status === 'partial'
                        ? 'warning'
                        : r.status === 'overdue'
                        ? 'danger'
                        : 'info'
                    }
                    size="sm"
                    showDot
                  >
                    {r.status.toUpperCase()}
                  </Badge>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 flex-wrap">
                    <span>{r.title}</span>
                    {r.is_historical && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                        Historical
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {r.batch_name || 'General'} • {r.paid_date ? `Paid ${r.paid_date}` : `Due ${r.due_date}`}
                  </div>
                  {r.receipt_no && (
                    <div className="font-mono text-[11px] font-semibold text-indigo-700 dark:text-indigo-400 mt-0.5">
                      Receipt: {r.receipt_no}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 dark:bg-[#0f1a2c] border border-slate-100 dark:border-slate-800 p-2.5 text-center tabular-nums">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Total</div>
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">₹{r.amount.toLocaleString('en-IN')}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Paid</div>
                    <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">₹{r.paid_amount.toLocaleString('en-IN')}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Due</div>
                    <div className={`text-xs font-bold ${r.balance_due > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {r.balance_due > 0 ? `₹${r.balance_due.toLocaleString('en-IN')}` : 'Settled'}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {canManageFees && onEditRecord && (
                    <Button variant="outline" size="sm" onClick={() => onEditRecord(r)} icon={<Edit2 size={12} />}>
                      Edit
                    </Button>
                  )}
                  {canManageFees && onViewHistory && (
                    <Button variant="outline" size="sm" onClick={() => onViewHistory(r)} icon={<IndianRupee size={12} />}>
                      History
                    </Button>
                  )}
                  {hasReceipt && (
                    <Button variant="outline" size="sm" onClick={() => onViewReceipt(r)} icon={<FileText size={12} />}>
                      Receipt
                    </Button>
                  )}
                  {canManageFees && !isSettled && onSendWhatsAppReminder && (
                    <button
                      type="button"
                      onClick={() => onSendWhatsAppReminder(r)}
                      className="p-2 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition rounded-lg cursor-pointer"
                      title="Send WhatsApp Fee Reminder"
                    >
                      <MessageSquare size={14} />
                    </button>
                  )}
                  {canManageFees && !isSettled && (
                    <Button variant="primary" size="sm" onClick={() => onCollectPayment(r)} icon={<IndianRupee size={12} />}>
                      Collect
                    </Button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Records Table (Paginated) */}
      <div className="hidden md:block overflow-auto max-h-[65vh]">
        <table className="w-full text-left border-collapse text-xs tabular-nums">
          <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#0f1a2c]">
            <tr className="border-b border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold tracking-wider text-[11px] uppercase">
              <th className="py-3 px-4">Student & Admission</th>
              <th className="py-3 px-4">Batch & Title</th>
              <th className="py-3 px-4">Total Amount</th>
              <th className="py-3 px-4">Paid / Balance Due</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Receipt / Date</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {paginatedRecords.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-slate-400">
                  No fee records found matching your filter criteria.
                </td>
              </tr>
            ) : (
              paginatedRecords.map((r) => {
                const isSettled = r.status === 'paid';
                const hasReceipt = Boolean(r.receipt_no);

                return (
                  <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    {/* Student */}
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{r.student_name}</div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{r.admission_no}</div>
                    </td>

                    {/* Batch & Title */}
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5 flex-wrap">
                        <span>{r.title}</span>
                        {r.is_historical && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                            Historical
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{r.batch_name}</div>
                    </td>

                    {/* Total Amount */}
                    <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100 font-['Manrope']">
                      ₹{r.amount.toLocaleString('en-IN')}
                    </td>

                    {/* Paid / Balance Due */}
                    <td className="py-3 px-4">
                      <div className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        ₹{r.paid_amount.toLocaleString('en-IN')} paid
                      </div>
                      {r.balance_due > 0 ? (
                        <div className="text-rose-600 dark:text-rose-400 text-[11px] font-semibold">
                          ₹{r.balance_due.toLocaleString('en-IN')} due
                        </div>
                      ) : (
                        <div className="text-slate-400 text-[11px] flex items-center gap-1">
                          <CheckCircle2 size={11} className="text-emerald-500" /> Settled
                        </div>
                      )}
                    </td>

                    {/* Status */}
                    <td className="py-3 px-4">
                      <Badge
                        variant={
                          r.status === 'paid'
                            ? 'success'
                            : r.status === 'partial'
                            ? 'warning'
                            : r.status === 'overdue'
                            ? 'danger'
                            : 'info'
                        }
                        size="sm"
                        showDot
                      >
                        {r.status.toUpperCase()}
                      </Badge>
                    </td>

                    {/* Receipt / Date */}
                    <td className="py-3 px-4">
                      {r.receipt_no ? (
                        <span className="font-mono text-[11px] font-semibold text-indigo-700 dark:text-indigo-400 block">
                          {r.receipt_no}
                        </span>
                      ) : (
                        <span className="text-slate-400 italic text-[11px] block">No receipt yet</span>
                      )}
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {r.paid_date ? `Paid ${r.paid_date}` : `Due ${r.due_date}`}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {canManageFees && onEditRecord && (
                          <button
                            type="button"
                            onClick={() => onEditRecord(r)}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#16466f] dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition rounded-lg cursor-pointer"
                            title="Edit Fee Amount / Concession"
                          >
                            <Edit2 size={13} />
                          </button>
                        )}

                        {canManageFees && onViewHistory && (
                          <button
                            type="button"
                            onClick={() => onViewHistory(r)}
                            className="p-1.5 text-slate-400 hover:text-[#16466f] dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition rounded-lg cursor-pointer"
                            title="Payment History & Reversals"
                          >
                            <IndianRupee size={13} />
                          </button>
                        )}

                        {hasReceipt && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => onViewReceipt(r)}
                            icon={<FileText size={12} />}
                          >
                            Receipt
                          </Button>
                        )}

                        {canManageFees && !isSettled && onSendWhatsAppReminder && (
                          <button
                            type="button"
                            onClick={() => onSendWhatsAppReminder(r)}
                            className="p-1.5 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition rounded-lg cursor-pointer"
                            title="Send WhatsApp Fee Reminder"
                          >
                            <MessageSquare size={13} />
                          </button>
                        )}

                        {canManageFees && !isSettled && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => onCollectPayment(r)}
                            icon={<IndianRupee size={12} />}
                          >
                            Collect
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/30 dark:bg-[#0f1a2c] tabular-nums">
        <div className="flex items-center gap-3">
          <span>
            {records.length === 0
              ? 'Showing 0 records'
              : `Showing ${(safePage - 1) * effectivePageSize + 1}–${Math.min(
                  safePage * effectivePageSize,
                  records.length
                )} of ${records.length} ${records.length === 1 ? 'record' : 'records'}`}
          </span>
          <label className="hidden sm:inline-flex items-center gap-1.5 text-[11px]">
            <span>Rows:</span>
            <select
              aria-label="Fee records per page"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111c2e] text-slate-700 dark:text-slate-200 font-semibold"
            >
              <option value={15}>15</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111c2e] text-slate-700 dark:text-slate-200 font-semibold disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft size={13} />
              <span>Prev</span>
            </button>
            <span className="px-2 font-semibold text-slate-700 dark:text-slate-200">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111c2e] text-slate-700 dark:text-slate-200 font-semibold disabled:opacity-40"
              aria-label="Next page"
            >
              <span>Next</span>
              <ChevronRight size={13} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
