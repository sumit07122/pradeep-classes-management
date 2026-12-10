import React, { useState, useEffect, useMemo, useRef } from "react";
import { Plus, RefreshCw, MessageSquare, Layers, Users, History, Edit2, Search, IndianRupee } from "lucide-react";
import { Button, AlertNotice, LoadingSpinner, EmptyState } from "../components/common";
import {
  FeeStatsSummary,
  FeeRecordTable,
  CollectFeeModal,
  CreateInvoiceModal,
  PrintableReceiptModal,
  PaymentHistoryModal,
  FeeStructuresModal,
  BatchInvoiceModal,
  EditFeeModal,
} from "../components/fees";
import { HistoricalFeeModal } from "../components/fees/HistoricalFeeModal";
import { WhatsAppNotificationModal, type NotificationTarget } from "../components/whatsapp/WhatsAppNotificationModal";
import { feesService } from "../services/feesService";
import { studentsService } from "../services/studentsService";
import { useAuth } from "../hooks/useAuth";
import type { FeeRecord, FeeSummary, FeeStatus } from "../types/fees";
import type { Student } from "../types";

export const Fees: React.FC = () => {
  const { role } = useAuth();
  const canManageFees = role === "owner" || role === "admin" || role === "accountant";

  const [records, setRecords] = useState<FeeRecord[]>([]);
  const [summary, setSummary] = useState<FeeSummary>({
    total_billed: 0,
    total_collected: 0,
    total_pending: 0,
    collection_percentage: 0,
    overdue_invoices_count: 0,
    pending_students_count: 0,
  });

  const [statusFilter, setStatusFilter] = useState<FeeStatus | "all">("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "success" | "error" | "info"; message: string } | null>(null);

  const [activeTab, setActiveTab] = useState<"ledger" | "student_plans">("ledger");
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [studentPlanQuery, setStudentPlanQuery] = useState("");
  const [editRecord, setEditRecord] = useState<FeeRecord | null>(null);
  const [defaultStudentForInvoice, setDefaultStudentForInvoice] = useState<string | undefined>(undefined);

  // Modal States
  const [isCreateInvoiceOpen, setIsCreateInvoiceOpen] = useState(false);
  const [isFeeStructuresOpen, setIsFeeStructuresOpen] = useState(false);
  const [isBatchInvoiceOpen, setIsBatchInvoiceOpen] = useState(false);
  const [isHistoricalFeeOpen, setIsHistoricalFeeOpen] = useState(false);
  const [collectRecord, setCollectRecord] = useState<FeeRecord | null>(null);
  const [unfilteredRecords, setUnfilteredRecords] = useState<FeeRecord[]>([]);
  const [historyRecord, setHistoryRecord] = useState<FeeRecord | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<any | null>(null);
  const [whatsappModalData, setWhatsappModalData] = useState<{
    isOpen: boolean;
    targets: NotificationTarget[];
  }>({
    isOpen: false,
    targets: [],
  });

  const handleSendSingleFeeReminder = (record: FeeRecord) => {
    setWhatsappModalData({
      isOpen: true,
      targets: [
        {
          student_id: record.student_id,
          student_name: record.student_name || "Student",
          batch_name: record.batch_name,
          amount_due: record.balance_due,
          fee_title: record.title,
          phone: record.student_phone,
          parent_name: record.parent_name,
          parent_phone: record.parent_phone,
          record_id: record.id,
        },
      ],
    });
  };

  const handleSendBulkFeeReminders = () => {
    const pendingRecords = records.filter((r) => r.balance_due > 0);
    if (pendingRecords.length === 0) return;
    setWhatsappModalData({
      isOpen: true,
      targets: pendingRecords.map((r) => ({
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

  const requestSeqRef = useRef(0);

  useEffect(() => {
    loadFeesData();
  }, [statusFilter, startDate, endDate]);

  const loadFeesData = async () => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    try {
      const hasLedgerFilter = statusFilter !== "all" || Boolean(startDate) || Boolean(endDate);
      const [recordsRes, unfilteredRes, summaryRes, studentsRes] = await Promise.all([
        feesService.getFeeRecords({
          status: statusFilter,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        }),
        hasLedgerFilter ? feesService.getFeeRecords({ status: "all" }) : Promise.resolve(null),
        feesService.getFeeSummary(),
        studentsService.getStudents({ status: "Active" }),
      ]);

      if (reqId !== requestSeqRef.current) return;
      setRecords(recordsRes.data);
      setUnfilteredRecords(unfilteredRes ? unfilteredRes.data : recordsRes.data);
      setSummary(summaryRes);
      setAllStudents(studentsRes.data || []);
    } catch (err: any) {
      if (reqId !== requestSeqRef.current) return;
      console.error("Failed to load fee ledger:", err);
      setNotice({ type: "error", message: "Failed to load fee ledger from database." });
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const handleSearchChange = (q: string) => {
    setSearchTerm(q);
  };

  // Per-student fee aggregation for Student Custom Fee Plans tab
  const studentFeeRows = useMemo(() => {
    const map: Record<string, { billed: number; paid: number; due: number; latestRecord: FeeRecord | null }> = {};
    unfilteredRecords.forEach((r) => {
      if (!map[r.student_id]) {
        map[r.student_id] = { billed: 0, paid: 0, due: 0, latestRecord: r };
      }
      const netFee = Math.max(0, (Number(r.amount) || 0) - (Number(r.concession_amount ?? r.discount_amount) || 0));
      map[r.student_id].billed += netFee;
      map[r.student_id].paid += Number(r.paid_amount) || 0;
      map[r.student_id].due += Number(r.balance_due) || 0;
    });

    const q = studentPlanQuery.trim().toLowerCase();
    return allStudents
      .filter((s) => {
        if (!q) return true;
        return (
          s.full_name.toLowerCase().includes(q) ||
          s.admission_no.toLowerCase().includes(q) ||
          (s.batch_name || "").toLowerCase().includes(q) ||
          (s.class_name || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.admission_no || "").localeCompare(b.admission_no || ""))
      .map((s) => ({
        student: s,
        ...(map[s.id] || { billed: 0, paid: 0, due: 0, latestRecord: null }),
      }));
  }, [allStudents, unfilteredRecords, studentPlanQuery]);

  // Filter client-side on searchTerm as well
  const displayedRecords = records.filter((r) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      r.student_name?.toLowerCase().includes(q) ||
      r.admission_no?.toLowerCase().includes(q) ||
      r.receipt_no?.toLowerCase().includes(q) ||
      r.title.toLowerCase().includes(q) ||
      r.batch_name?.toLowerCase().includes(q)
    );
  });

  const handlePaymentSuccess = (receiptData: any) => {
    setNotice({
      type: "success",
      message: `Payment of ₹${receiptData.amount_paid.toLocaleString("en-IN")} collected successfully. Receipt: ${receiptData.receipt_no}`,
    });
    // Open receipt modal for printing
    setActiveReceipt(receiptData);
    loadFeesData();
  };

  const handleViewReceipt = (record: FeeRecord) => {
    setActiveReceipt({
      receipt_no: record.receipt_no || "REC-2026-0000",
      student_name: record.student_name || "Student",
      admission_no: record.admission_no || "PC-2026-XXXX",
      batch_name: record.batch_name,
      title: record.title,
      amount_paid: record.paid_amount,
      total_paid: record.paid_amount,
      total_amount: record.amount,
      balance_due: record.balance_due,
      payment_mode: record.payment_mode || "Cash",
      payment_date: record.paid_date || record.due_date,
      transaction_ref: record.transaction_ref || undefined,
      notes: record.notes || undefined,
    });
  };

  return (
    <div className="space-y-5">
      {notice && (
        <AlertNotice
          type={notice.type}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Top Welcome & Actions */}
      <div className="welcome-row">
        <div>
          <div className="eyebrow">FINANCIAL MANAGEMENT & ACCOUNTS</div>
          <h1>Fee Collection & Tuition Ledger</h1>
          <p>
            Track student tuition invoices, record cash/online payments, and issue official Pradeep Classes receipts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageFees && records.some((r) => r.balance_due > 0) && (
            <Button
              variant="outline"
              onClick={handleSendBulkFeeReminders}
              icon={<MessageSquare size={14} className="text-emerald-600" />}
              className="border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
            >
              Remind Pending
            </Button>
          )}

          <Button
            variant="outline"
            onClick={loadFeesData}
            icon={<RefreshCw size={14} className={loading ? "animate-spin" : ""} />}
          >
            Refresh
          </Button>

          {canManageFees && (
            <>
              <Button
                variant="outline"
                onClick={() => setIsFeeStructuresOpen(true)}
                icon={<Layers size={14} className="text-amber-600" />}
              >
                Fee Plans
              </Button>
              <Button
                variant="outline"
                onClick={() => setIsHistoricalFeeOpen(true)}
                icon={<History size={14} className="text-amber-700" />}
                className="border-amber-200 bg-amber-50/70 text-amber-900 hover:bg-amber-100"
              >
                Record Historical
              </Button>
              <Button
                variant="secondary"
                onClick={() => setIsBatchInvoiceOpen(true)}
                icon={<Users size={14} className="text-blue-600" />}
              >
                Batch Invoicing
              </Button>
              <Button
                variant="primary"
                onClick={() => setIsCreateInvoiceOpen(true)}
                icon={<Plus size={16} />}
              >
                Issue Invoice
              </Button>
            </>
          )}
        </div>
      </div>

      {/* KPI Stats */}
      <FeeStatsSummary summary={summary} />

      {/* Finance Portal Sub-Tabs: Fee Ledger vs Per-Student Custom Fee Plans */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab("ledger")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === "ledger"
              ? "bg-[#102f50] text-amber-300 shadow-sm"
              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          <IndianRupee size={14} />
          Fee Ledger &amp; Collections ({displayedRecords.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("student_plans")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === "student_plans"
              ? "bg-[#102f50] text-amber-300 shadow-sm"
              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          <Users size={14} />
          Student Custom Fee Plans ({allStudents.length})
        </button>
      </div>

      {/* Content Area */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center bg-white rounded-xl border border-slate-200/80">
          <LoadingSpinner size="lg" />
          <span className="mt-3 text-xs text-slate-500 font-medium">Loading institute fee ledger...</span>
        </div>
      ) : activeTab === "student_plans" ? (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200/80 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-800">Per-Student Custom Fee &amp; Concession Manager</h3>
              <p className="text-xs text-slate-500">
                Set a custom fee plan or edit existing fees individually for any enrolled student.
              </p>
            </div>
            <div className="relative max-w-xs w-full">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={studentPlanQuery}
                onChange={(e) => setStudentPlanQuery(e.target.value)}
                placeholder="Search student, ID, batch..."
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#16466f]"
              />
            </div>
          </div>

          <div className="md:hidden divide-y divide-slate-100">
            {studentFeeRows.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No matching students found.
              </div>
            ) : (
              studentFeeRows.map(({ student: st, billed, paid, due, latestRecord }) => (
                <div key={st.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 text-sm truncate">{st.full_name}</div>
                      <div className="font-mono text-[11px] text-slate-400">{st.admission_no}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-semibold text-slate-700">{st.class_name}</div>
                      <div className="text-[11px] font-semibold text-[#16466f]">{st.batch_name || "Unassigned"}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 border border-slate-100 p-2.5 text-center">
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400">Plan</div>
                      <div className="font-mono text-xs font-bold text-slate-900">
                        {billed > 0 ? `₹${billed.toLocaleString("en-IN")}` : "Not set"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400">Paid</div>
                      <div className="font-mono text-xs font-semibold text-emerald-700">
                        ₹{paid.toLocaleString("en-IN")}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400">Due</div>
                      <div className="font-mono text-xs font-bold text-rose-700">
                        ₹{due.toLocaleString("en-IN")}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {latestRecord && (
                      <Button
                        variant="outline"
                        size="sm"
                        icon={<Edit2 size={12} />}
                        onClick={() => setEditRecord(latestRecord)}
                      >
                        Edit Fee
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<Plus size={12} />}
                      onClick={() => {
                        setDefaultStudentForInvoice(st.id);
                        setIsCreateInvoiceOpen(true);
                      }}
                    >
                      {latestRecord ? "Add Fee" : "Set Custom Fee"}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50 text-slate-600 font-semibold tracking-wider text-[11px] uppercase">
                  <th className="py-3 px-4">Student &amp; ID</th>
                  <th className="py-3 px-4">Class &amp; Batch</th>
                  <th className="py-3 px-4">Total Fee Plan</th>
                  <th className="py-3 px-4">Paid</th>
                  <th className="py-3 px-4">Balance Due</th>
                  <th className="py-3 px-4 text-right">Custom Fee Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {studentFeeRows.map(({ student: st, billed, paid, due, latestRecord }) => (
                  <tr key={st.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <b className="text-slate-900 block">{st.full_name}</b>
                      <span className="font-mono text-[11px] text-slate-400">{st.admission_no}</span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-slate-700">{st.class_name}</span>
                      <span className="block text-[11px] text-[#16466f] font-semibold">
                        {st.batch_name || "Unassigned"}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">
                      {billed > 0 ? `₹${billed.toLocaleString("en-IN")}` : <span className="text-slate-400 font-sans italic font-normal">Not set</span>}
                    </td>
                    <td className="py-3 px-4 font-mono text-emerald-700 font-semibold">
                      ₹{paid.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-rose-700">
                      ₹{due.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {latestRecord && (
                          <Button
                            variant="outline"
                            size="sm"
                            icon={<Edit2 size={12} />}
                            onClick={() => setEditRecord(latestRecord)}
                          >
                            Edit Fee
                          </Button>
                        )}
                        <Button
                          variant="primary"
                          size="sm"
                          icon={<Plus size={12} />}
                          onClick={() => {
                            setDefaultStudentForInvoice(st.id);
                            setIsCreateInvoiceOpen(true);
                          }}
                        >
                          {latestRecord ? "Add Fee" : "Set Custom Fee"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : records.length === 0 && !searchTerm && statusFilter === "all" && !startDate && !endDate ? (
        <EmptyState
          title="No Fee Records Yet"
          description="Start issuing tuition fee invoices to enrolled students to track collections and generate receipts."
          actionLabel={canManageFees ? "Issue First Fee Invoice" : undefined}
          onAction={canManageFees ? () => setIsCreateInvoiceOpen(true) : undefined}
        />
      ) : (
        <FeeRecordTable
          records={displayedRecords}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          searchTerm={searchTerm}
          onSearchChange={handleSearchChange}
          startDate={startDate}
          endDate={endDate}
          onStartDateChange={setStartDate}
          onEndDateChange={setEndDate}
          onCollectPayment={(rec) => setCollectRecord(rec)}
          onEditRecord={(rec) => setEditRecord(rec)}
          onViewReceipt={handleViewReceipt}
          onViewHistory={(rec) => setHistoryRecord(rec)}
          onSendWhatsAppReminder={handleSendSingleFeeReminder}
          canManageFees={canManageFees}
        />
      )}

      {/* Modals */}
      <CollectFeeModal
        isOpen={Boolean(collectRecord)}
        onClose={() => setCollectRecord(null)}
        record={collectRecord}
        onSuccess={handlePaymentSuccess}
      />

      <PaymentHistoryModal
        isOpen={Boolean(historyRecord)}
        onClose={() => setHistoryRecord(null)}
        record={historyRecord}
        onReversalSuccess={() => {
          setNotice({ type: "success", message: "Fee payment reversed and ledger adjusted." });
          loadFeesData();
        }}
      />

      <CreateInvoiceModal
        isOpen={isCreateInvoiceOpen}
        onClose={() => {
          setIsCreateInvoiceOpen(false);
          setDefaultStudentForInvoice(undefined);
        }}
        defaultStudentId={defaultStudentForInvoice}
        onSuccess={() => {
          setNotice({ type: "success", message: "Custom fee invoice issued successfully." });
          loadFeesData();
        }}
      />

      <EditFeeModal
        isOpen={Boolean(editRecord)}
        onClose={() => setEditRecord(null)}
        record={editRecord}
        onSuccess={() => {
          setNotice({ type: "success", message: "Student fee updated successfully." });
          loadFeesData();
        }}
      />

      <PrintableReceiptModal
        isOpen={Boolean(activeReceipt)}
        onClose={() => setActiveReceipt(null)}
        receipt={activeReceipt}
      />

      <FeeStructuresModal
        isOpen={isFeeStructuresOpen}
        onClose={() => setIsFeeStructuresOpen(false)}
        onStructuresUpdated={() => {
          loadFeesData();
        }}
      />

      <BatchInvoiceModal
        isOpen={isBatchInvoiceOpen}
        onClose={() => setIsBatchInvoiceOpen(false)}
        onInvoicesGenerated={() => {
          setNotice({ type: "success", message: "Batch fee invoices generated successfully." });
          loadFeesData();
        }}
      />

      <HistoricalFeeModal
        isOpen={isHistoricalFeeOpen}
        onClose={() => setIsHistoricalFeeOpen(false)}
        onSuccess={() => {
          setNotice({ type: "success", message: "Prior historical fee payment recorded successfully." });
          loadFeesData();
        }}
      />

      {/* WhatsApp One-Click Fee Reminder Modal */}
      <WhatsAppNotificationModal
        isOpen={whatsappModalData.isOpen}
        onClose={() => setWhatsappModalData((prev) => ({ ...prev, isOpen: false }))}
        type="fee_reminder"
        targets={whatsappModalData.targets}
        onSuccess={(count) => {
          setNotice({
            type: "success",
            message: `${count} WhatsApp fee reminder(s) queued for dispatch.`,
          });
        }}
      />
    </div>
  );
};
