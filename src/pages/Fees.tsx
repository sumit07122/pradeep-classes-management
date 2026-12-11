import React, { useState, useEffect, useMemo, useRef } from "react";
import { Plus, RefreshCw, MessageSquare, Layers, Users, History, Edit2, Search, IndianRupee, BellRing, Send, AlertTriangle } from "lucide-react";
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
import { whatsappAutomationService } from "../services/whatsappAutomationService";
import {
  computeFeeReceivablesAgingAndReminders,
  type FeeReminderCadence,
} from "../utils/phase6Analytics";
import { useAuth } from "../hooks/useAuth";
import type { FeeRecord, FeeSummary, FeeStatus } from "../types/fees";
import type { Student } from "../types";

export const Fees: React.FC = () => {
  const { role } = useAuth();
  const canManageFees =
    role === "admin" ||
    role === "accountant";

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

  const [activeTab, setActiveTab] = useState<"ledger" | "student_plans" | "reminders_aging">("ledger");
  const [agingBucketFilter, setAgingBucketFilter] = useState<FeeReminderCadence>("all_pending");
  const [isRunningAutoSweep, setIsRunningAutoSweep] = useState(false);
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
  const [studentPlansPage, setStudentPlansPage] = useState(1);
  const studentPlansPageSize = 25;

  useEffect(() => {
    loadFeesData();
  }, [statusFilter, startDate, endDate]);

  useEffect(() => {
    setStudentPlansPage(1);
  }, [studentPlanQuery, activeTab]);

  const loadFeesData = async () => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    try {
      const hasLedgerFilter = statusFilter !== "all" || Boolean(startDate) || Boolean(endDate);
      // Fetch all records once via cached/single call and filter locally if status/date filters are active,
      // eliminating the duplicate 2,000-row network round-trip on every filter click!
      const [allRecordsRes, summaryRes, studentsRes] = await Promise.all([
        feesService.getFeeRecords({ status: "all" }),
        feesService.getFeeSummary(),
        studentsService.getStudents({ status: "Active" }),
      ]);

      if (reqId !== requestSeqRef.current) return;
      if (allRecordsRes.error) throw new Error(allRecordsRes.error);

      const allData = allRecordsRes.data || [];
      const filteredData = hasLedgerFilter
        ? allData.filter((r) => {
            if (statusFilter !== "all" && r.status !== statusFilter) return false;
            if (startDate && r.created_at && r.created_at < startDate) return false;
            if (endDate && r.created_at && r.created_at > `${endDate}T23:59:59`) return false;
            return true;
          })
        : allData;

      setUnfilteredRecords(allData);
      setRecords(filteredData);
      setSummary(summaryRes);
      setAllStudents(studentsRes.data || []);
      if (studentsRes.error) {
        setNotice({ type: "error", message: `Fee ledger loaded, but student directory failed: ${studentsRes.error}` });
      }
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

  const studentPlansTotalPages = Math.max(1, Math.ceil(studentFeeRows.length / studentPlansPageSize));
  const safeStudentPlansPage = Math.min(studentPlansPage, studentPlansTotalPages);
  const paginatedStudentFeeRows = useMemo(() => {
    const start = (safeStudentPlansPage - 1) * studentPlansPageSize;
    return studentFeeRows.slice(start, start + studentPlansPageSize);
  }, [studentFeeRows, safeStudentPlansPage, studentPlansPageSize]);

  // Filter client-side on searchTerm as well
  const displayedRecords = useMemo(() => {
    if (!searchTerm.trim()) return records;
    const q = searchTerm.toLowerCase();
    return records.filter(
      (r) =>
        r.student_name?.toLowerCase().includes(q) ||
        r.admission_no?.toLowerCase().includes(q) ||
        r.receipt_no?.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.batch_name?.toLowerCase().includes(q)
    );
  }, [records, searchTerm]);

  const agingReport = useMemo(
    () => computeFeeReceivablesAgingAndReminders(unfilteredRecords),
    [unfilteredRecords]
  );

  const filteredReminderCandidates = useMemo(() => {
    if (agingBucketFilter === "all_pending") return agingReport.candidates;
    return agingReport.candidates.filter((c) => c.bucket === agingBucketFilter);
  }, [agingReport.candidates, agingBucketFilter]);

  const handleRunAutomatedReminderSweep = async () => {
    if (isRunningAutoSweep) return;
    setIsRunningAutoSweep(true);
    setNotice(null);
    try {
      const res = await whatsappAutomationService.scanAndQueueMonthlyFeeReminders({
        bucketFilter: agingBucketFilter,
      });
      if (res.error) {
        setNotice({ type: "error", message: res.error });
      } else {
        setNotice({ type: "success", message: res.details });
      }
    } catch (err: any) {
      setNotice({
        type: "error",
        message: err?.message || "Failed to execute automated fee reminder sweep.",
      });
    } finally {
      setIsRunningAutoSweep(false);
    }
  };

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
              icon={<MessageSquare size={14} className="text-emerald-600 dark:text-emerald-400" />}
              className="border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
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
                icon={<Layers size={14} className="text-amber-600 dark:text-amber-400" />}
              >
                Fee Plans
              </Button>
              <Button
                variant="outline"
                onClick={() => setIsHistoricalFeeOpen(true)}
                icon={<History size={14} className="text-amber-700 dark:text-amber-400" />}
                className="border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50"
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

      {/* Finance Portal Sub-Tabs: Fee Ledger vs Per-Student Custom Fee Plans vs Automated Reminders & Aging */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
        <button
          type="button"
          onClick={() => setActiveTab("ledger")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer tabular-nums whitespace-nowrap shrink-0 ${
            activeTab === "ledger"
              ? "bg-[#102f50] dark:bg-blue-600 text-amber-300 dark:text-white shadow-sm"
              : "bg-white dark:bg-[#111c2e] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700"
          }`}
        >
          <IndianRupee size={14} />
          Fee Ledger &amp; Collections ({displayedRecords.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("student_plans")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer tabular-nums whitespace-nowrap shrink-0 ${
            activeTab === "student_plans"
              ? "bg-[#102f50] dark:bg-blue-600 text-amber-300 dark:text-white shadow-sm"
              : "bg-white dark:bg-[#111c2e] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700"
          }`}
        >
          <Users size={14} />
          Student Custom Fee Plans ({allStudents.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("reminders_aging")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer tabular-nums whitespace-nowrap shrink-0 ${
            activeTab === "reminders_aging"
              ? "bg-[#102f50] dark:bg-blue-600 text-amber-300 dark:text-white shadow-sm"
              : "bg-white dark:bg-[#111c2e] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700"
          }`}
        >
          <BellRing size={14} />
          Automated Fee Reminders &amp; Aging ({agingReport.candidates.length})
        </button>
      </div>

      {/* Content Area */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200/80 dark:border-slate-800">
          <LoadingSpinner size="lg" />
          <span className="mt-3 text-xs text-slate-500 dark:text-slate-400 font-medium">Loading institute fee ledger...</span>
        </div>
      ) : activeTab === "reminders_aging" ? (
        <div className="space-y-4">
          {/* Aging Bucket Filter Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <button
              type="button"
              onClick={() => setAgingBucketFilter("all_pending")}
              className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                agingBucketFilter === "all_pending"
                  ? "bg-[#102f50] text-white border-[#102f50] dark:bg-blue-900/70 dark:border-blue-500"
                  : "bg-white dark:bg-[#111c2e] text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-800 hover:border-slate-300"
              }`}
            >
              <div className="text-[11px] font-bold uppercase tracking-wider opacity-80">
                All Pending Receivables
              </div>
              <div className="text-lg font-extrabold font-mono tabular-nums mt-1">
                ₹{agingReport.totalOutstanding.toLocaleString("en-IN")}
              </div>
              <div className="text-xs opacity-75 mt-1 tabular-nums">
                {agingReport.candidates.length} Invoices · {agingReport.distinctStudentsWithDues} Students
              </div>
            </button>

            {agingReport.buckets
              .filter((b) => b.bucket !== "unscheduled_due")
              .map((b) => {
                const isSelected = agingBucketFilter === b.bucket;
                return (
                  <button
                    key={b.bucket}
                    type="button"
                    onClick={() => setAgingBucketFilter(b.bucket as FeeReminderCadence)}
                    className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? "bg-[#102f50] text-white border-[#102f50] dark:bg-blue-900/70 dark:border-blue-500"
                        : "bg-white dark:bg-[#111c2e] text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-800 hover:border-slate-300"
                    }`}
                  >
                    <div className="text-[11px] font-bold uppercase tracking-wider opacity-80">
                      {b.label}
                    </div>
                    <div className="text-lg font-extrabold font-mono tabular-nums mt-1">
                      ₹{b.totalAmount.toLocaleString("en-IN")}
                    </div>
                    <div className="text-xs opacity-75 mt-1 tabular-nums">
                      {b.count} Invoices · {b.sharePercent}% of Dues
                    </div>
                  </button>
                );
              })}
          </div>

          {/* Automated Reminder Engine Toolbar */}
          <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Automated Fee Reminder &amp; WhatsApp Escalation Queue
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Automatically generates cadence-specific WhatsApp reminders (Pre-Due Courtesy, 1st/10th Standard Due, 8–30d Follow-Up, and 31+d Urgent Escalation) with same-day duplicate protection.
              </p>
            </div>
            {canManageFees && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={filteredReminderCandidates.length === 0}
                  icon={<MessageSquare size={14} />}
                  onClick={() =>
                    setWhatsappModalData({
                      isOpen: true,
                      targets: filteredReminderCandidates.map((c) => ({
                        student_id: c.student_id,
                        student_name: c.student_name,
                        batch_name: c.batch_name,
                        amount_due: c.amount_due,
                        fee_title: c.fee_title,
                        phone: c.student_phone,
                        parent_name: c.parent_name,
                        parent_phone: c.parent_phone,
                        record_id: c.record_id,
                      })),
                    })
                  }
                >
                  Preview &amp; Customize ({filteredReminderCandidates.length})
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  isLoading={isRunningAutoSweep}
                  disabled={filteredReminderCandidates.length === 0}
                  icon={<Send size={14} />}
                  onClick={handleRunAutomatedReminderSweep}
                >
                  Run Automated Reminder Sweep
                </Button>
              </div>
            )}
          </div>

          {/* Prioritized Receivables & Reminder Candidates Table */}
          <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
            {filteredReminderCandidates.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                No unpaid invoices in this aging bucket.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-[#0f1a2c] text-slate-600 dark:text-slate-400 font-semibold tracking-wider text-[11px] uppercase">
                      <th className="py-3 px-4">Student &amp; Admission ID</th>
                      <th className="py-3 px-4">Batch &amp; Fee Period</th>
                      <th className="py-3 px-4">Due Date &amp; Aging Cadence</th>
                      <th className="py-3 px-4 text-right">Balance Due</th>
                      <th className="py-3 px-4 text-right">Reminder Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredReminderCandidates.map((cand) => (
                      <tr
                        key={cand.record_id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4">
                          <b className="text-slate-900 dark:text-slate-100 block">
                            {cand.student_name}
                          </b>
                          <span className="font-mono text-[11px] text-slate-400">
                            {cand.admission_no}
                            {cand.parent_name ? ` · Guardian: ${cand.parent_name}` : ""}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                            {cand.fee_title}
                          </span>
                          <span className="text-[11px] text-[#16466f] dark:text-blue-400">
                            {cand.batch_name}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-mono text-slate-700 dark:text-slate-200 block">
                            Due: {cand.due_date}
                          </span>
                          <span
                            className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                              cand.bucket === "critical_31_plus"
                                ? "text-rose-600 dark:text-rose-400"
                                : cand.bucket === "overdue_8_to_30"
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-slate-500 dark:text-slate-400"
                            }`}
                          >
                            {cand.bucket === "critical_31_plus" && <AlertTriangle size={11} />}
                            {cand.cadence_label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-rose-700 dark:text-rose-400">
                          ₹{cand.amount_due.toLocaleString("en-IN")}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {cand.whatsapp_web_url && (
                              <a
                                href={cand.whatsapp_web_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
                              >
                                <Send size={11} />
                                WhatsApp Web
                              </a>
                            )}
                            {canManageFees && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  setWhatsappModalData({
                                    isOpen: true,
                                    targets: [
                                      {
                                        student_id: cand.student_id,
                                        student_name: cand.student_name,
                                        batch_name: cand.batch_name,
                                        amount_due: cand.amount_due,
                                        fee_title: cand.fee_title,
                                        phone: cand.student_phone,
                                        parent_name: cand.parent_name,
                                        parent_phone: cand.parent_phone,
                                        record_id: cand.record_id,
                                      },
                                    ],
                                  })
                                }
                              >
                                Queue Alert
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : activeTab === "student_plans" ? (
        <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0f1a2c] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">Per-Student Custom Fee &amp; Concession Manager</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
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
                className="w-full h-9 pl-9 pr-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111c2e] text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#16466f] dark:focus:border-blue-500"
              />
            </div>
          </div>

          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {paginatedStudentFeeRows.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No matching students found.
              </div>
            ) : (
              paginatedStudentFeeRows.map(({ student: st, billed, paid, due, latestRecord }) => (
                <div key={st.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-slate-100 text-sm truncate">{st.full_name}</div>
                      <div className="font-mono text-[11px] text-slate-400">{st.admission_no}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">{st.class_name}</div>
                      <div className="text-[11px] font-semibold text-[#16466f] dark:text-blue-400">{st.batch_name || "Unassigned"}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 dark:bg-[#0f1a2c] border border-slate-100 dark:border-slate-800 p-2.5 text-center tabular-nums">
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400">Plan</div>
                      <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                        {billed > 0 ? `₹${billed.toLocaleString("en-IN")}` : "Not set"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400">Paid</div>
                      <div className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        ₹{paid.toLocaleString("en-IN")}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400">Due</div>
                      <div className="font-mono text-xs font-bold text-rose-700 dark:text-rose-400">
                        ₹{due.toLocaleString("en-IN")}
                      </div>
                    </div>
                  </div>
                  {canManageFees && (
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
                  )}
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-[#0f1a2c] text-slate-600 dark:text-slate-400 font-semibold tracking-wider text-[11px] uppercase">
                  <th className="py-3 px-4">Student &amp; ID</th>
                  <th className="py-3 px-4">Class &amp; Batch</th>
                  <th className="py-3 px-4">Total Fee Plan</th>
                  <th className="py-3 px-4">Paid</th>
                  <th className="py-3 px-4">Balance Due</th>
                  <th className="py-3 px-4 text-right">Custom Fee Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedStudentFeeRows.map(({ student: st, billed, paid, due, latestRecord }) => (
                  <tr key={st.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4">
                      <b className="text-slate-900 dark:text-slate-100 block">{st.full_name}</b>
                      <span className="font-mono text-[11px] text-slate-400">{st.admission_no}</span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">{st.class_name}</span>
                      <span className="block text-[11px] text-[#16466f] dark:text-blue-400 font-semibold">
                        {st.batch_name || "Unassigned"}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-slate-900 dark:text-slate-100">
                      {billed > 0 ? `₹${billed.toLocaleString("en-IN")}` : <span className="text-slate-400 font-sans italic font-normal">Not set</span>}
                    </td>
                    <td className="py-3 px-4 font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                      ₹{paid.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-rose-700 dark:text-rose-400">
                      ₹{due.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {canManageFees ? (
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
                      ) : (
                        <span className="text-slate-400">View only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {studentFeeRows.length > studentPlansPageSize && (
            <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/40 dark:bg-[#0f1a2c] tabular-nums">
              <span>
                Showing {(safeStudentPlansPage - 1) * studentPlansPageSize + 1}–
                {Math.min(safeStudentPlansPage * studentPlansPageSize, studentFeeRows.length)} of{" "}
                {studentFeeRows.length} students
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={safeStudentPlansPage <= 1}
                  onClick={() => setStudentPlansPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="px-2 font-semibold text-slate-700 dark:text-slate-200">
                  Page {safeStudentPlansPage} / {studentPlansTotalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={safeStudentPlansPage >= studentPlansTotalPages}
                  onClick={() => setStudentPlansPage((p) => Math.min(studentPlansTotalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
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
          onStartDateChange={(val) => {
            setStartDate(val);
            if (val && endDate && val > endDate) {
              setEndDate(val);
            }
          }}
          onEndDateChange={(val) => {
            setEndDate(val);
            if (val && startDate && val < startDate) {
              setStartDate(val);
            }
          }}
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
