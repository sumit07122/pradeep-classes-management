import React, { useEffect, useState, useMemo, useRef } from "react";
import {
  FileSpreadsheet,
  Download,
  Users,
  IndianRupee,
  ClipboardCheck,
  Award,
  BookOpen,
  TrendingUp,
  AlertTriangle,
  Activity,
  Calendar,
  Filter,
  CheckCircle2,
  RefreshCw,
  Layers,
  Printer,
} from "lucide-react";
import { Button, LoadingSpinner, Badge, AlertNotice } from "../components/common";
import { WaveHeroCard } from "../components/hub";
import { studentsService } from "../services/studentsService";
import { feesService } from "../services/feesService";
import { batchesService } from "../services/batchesService";
import { academicsService } from "../services/academicsService";
import { attendanceService } from "../services/attendanceService";
import { enquiryService, type AdmissionEnquiry } from "../services/enquiryService";
import {
  getFinancialDashboard,
  getIncomes,
  getExpenses,
  getRecentFeePayments,
  exportFinancialStatementCsv,
} from "../services/financeService";
import { backupService } from "../services/backupService";
import { exportStudentsToCSV, exportToCSV } from "../utils/csvExport";
import {
  computeFinancialAnalytics,
  computeEnquiryFunnelAnalytics,
} from "../utils/phase6Analytics";
import {
  printExecutiveFinancialReportPdf,
  printEnquiryFunnelReportPdf,
} from "../utils/pdfReportGenerator";
import { sanitizeCsvCell } from "../utils/sanitize";
import { getLocalIsoDate } from "../utils/dateHelpers";
import { useAuth } from "../hooks/useAuth";
import type { Student, Batch } from "../types";
import type { FeeRecord, FeeSummary } from "../types/fees";
import type { Exam } from "../types/academics";
import type {
  FinancialDashboardSummary,
  InstituteIncome,
  InstituteExpense,
  RecentFeePaymentRow,
} from "../types/finance";

export const Reports: React.FC = () => {
  const { role } = useAuth();
  const isOwnerOrAdmin =
    role === "admin";

  const todayStr = getLocalIsoDate();
  const requestSeqRef = useRef(0);

  const [loading, setLoading] = useState(true);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);

  // Global Filters for Exports
  const [selectedBatchId, setSelectedBatchId] = useState<string>("all");
  const [attendanceDate, setAttendanceDate] = useState<string>(todayStr);
  const defaultFiscalStart = (() => {
    const now = new Date();
    const fyYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return `${fyYear}-04-01`;
  })();
  const [startDate, setStartDate] = useState<string>(defaultFiscalStart);
  const [endDate, setEndDate] = useState<string>(todayStr);

  // Loaded Datasets
  const [students, setStudents] = useState<Student[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [feeRecords, setFeeRecords] = useState<FeeRecord[]>([]);
  const [feeSummary, setFeeSummary] = useState<FeeSummary | null>(null);
  const [exams, setExams] = useState<Exam[]>([]);
  const [finSummary, setFinSummary] = useState<FinancialDashboardSummary | null>(null);
  const [incomes, setIncomes] = useState<InstituteIncome[]>([]);
  const [expenses, setExpenses] = useState<InstituteExpense[]>([]);
  const [feePayments, setFeePayments] = useState<RecentFeePaymentRow[]>([]);
  const [enquiries, setEnquiries] = useState<AdmissionEnquiry[]>([]);
  const [auditLogsCount, setAuditLogsCount] = useState<number>(0);

  useEffect(() => {
    loadAllReportData();
  }, [startDate, endDate, selectedBatchId]);

  const loadAllReportData = async () => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    try {
      const filters = {
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      };
      const [
        stuRes,
        batchRes,
        feeRes,
        fSum,
        examRes,
        dashOutcome,
        incOutcome,
        expOutcome,
        payOutcome,
        enqOutcome,
        auditOutcome,
      ] = await Promise.all([
        studentsService.getStudents(),
        batchesService.getBatches(),
        feesService.getFeeRecords({
          status: "all",
          startDate: filters.startDate,
          endDate: filters.endDate,
        }),
        feesService.getFeeSummary(),
        academicsService.getExams(selectedBatchId !== "all" ? selectedBatchId : undefined),
        getFinancialDashboard(filters.startDate, filters.endDate)
          .then((data) => ({ data, error: null as string | null }))
          .catch((e: any) => ({ data: null, error: e?.message || "Financial summary unavailable" })),
        getIncomes(filters)
          .then((data) => ({ data, error: null as string | null }))
          .catch((e: any) => ({ data: [] as InstituteIncome[], error: e?.message || "Income ledger unavailable" })),
        getExpenses(filters)
          .then((data) => ({ data, error: null as string | null }))
          .catch((e: any) => ({ data: [] as InstituteExpense[], error: e?.message || "Expense ledger unavailable" })),
        getRecentFeePayments({ ...filters, limit: 2000 })
          .then((data) => ({ data, error: null as string | null }))
          .catch((e: any) => ({ data: [] as RecentFeePaymentRow[], error: e?.message || "Payment receipts unavailable" })),
        enquiryService.listEnquiries().catch((e: any) => ({ data: [] as AdmissionEnquiry[], error: e?.message })),
        isOwnerOrAdmin
          ? backupService.listAuditLogs(250).catch((e: any) => ({ data: [], error: e?.message || "Audit logs unavailable" }))
          : Promise.resolve({ data: [], error: undefined }),
      ]);

      if (reqId !== requestSeqRef.current) return;
      const warnings = [
        stuRes.error,
        batchRes.error,
        feeRes.error,
        examRes.error,
        dashOutcome.error,
        incOutcome.error,
        expOutcome.error,
        payOutcome.error,
        auditOutcome.error,
      ].filter(Boolean) as string[];

      setStudents(stuRes.data || []);
      setBatches(batchRes.data || []);
      setFeeRecords(feeRes.data || []);
      setFeeSummary(fSum);
      setExams(examRes.data || []);
      setFinSummary(dashOutcome.data);
      setIncomes(incOutcome.data || []);
      setExpenses(expOutcome.data || []);
      setFeePayments(payOutcome.data || []);
      setEnquiries(enqOutcome.data || []);
      setAuditLogsCount((auditOutcome.data || []).length);

      if (warnings.length > 0) {
        setNotice({
          type: "error",
          message: `Some report datasets failed to load cleanly: ${warnings[0]}`,
        });
      }
    } catch (err: any) {
      if (reqId !== requestSeqRef.current) return;
      console.error("Failed to load Export Hub data:", err);
      setNotice({
        type: "error",
        message: err?.message || "Failed to load institute datasets for export.",
      });
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const selectedBatch = useMemo(
    () => batches.find((b) => b.id === selectedBatchId),
    [batches, selectedBatchId]
  );

  const filteredStudents = useMemo(() => {
    if (selectedBatchId === "all") return students;
    return students.filter(
      (s) =>
        s.batch_id === selectedBatchId ||
        (selectedBatch && s.batch_name === selectedBatch.name)
    );
  }, [students, selectedBatchId, selectedBatch]);

  const filteredFeeRecords = useMemo(() => {
    if (selectedBatchId === "all") return feeRecords;
    return feeRecords.filter(
      (r) =>
        (r.batch_id && r.batch_id === selectedBatchId) ||
        Boolean(selectedBatch && r.batch_name === selectedBatch.name)
    );
  }, [feeRecords, selectedBatchId, selectedBatch]);

  const financialAnalytics = useMemo(
    () =>
      computeFinancialAnalytics({
        feeRecords: filteredFeeRecords,
        incomes,
        expenses,
        feePayments,
      }),
    [filteredFeeRecords, incomes, expenses, feePayments]
  );

  const enquiryFunnelAnalytics = useMemo(
    () => computeEnquiryFunnelAnalytics(enquiries),
    [enquiries]
  );

  const handlePrintExecutiveFinancialPdf = () => {
    printExecutiveFinancialReportPdf({
      analytics: financialAnalytics,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    });
  };

  const handlePrintEnquiryFunnelPdf = () => {
    printEnquiryFunnelReportPdf({
      enquiries,
    });
  };

  // 1. Export Student Directory CSV
  const handleExportStudents = () => {
    if (filteredStudents.length === 0) {
      setNotice({ type: "info", message: "No students match the selected batch filter." });
      return;
    }
    exportStudentsToCSV(filteredStudents);
    setNotice({
      type: "success",
      message: `Exported ${filteredStudents.length} student records to CSV.`,
    });
  };

  // 2. Export Fee & Payment Ledger CSV
  const handleExportFees = () => {
    if (filteredFeeRecords.length === 0) {
      setNotice({ type: "info", message: "No fee records available for the selected filter." });
      return;
    }
    feesService.exportFeeLedgerCsv(filteredFeeRecords);
    setNotice({
      type: "success",
      message: `Exported ${filteredFeeRecords.length} fee ledger rows to CSV.`,
    });
  };

  // 3. Export Daily Attendance Roll Call CSV
  const handleExportAttendanceRoll = async () => {
    if (!attendanceDate || attendanceDate > todayStr) {
      setNotice({ type: "error", message: "Attendance export date cannot be in the future." });
      return;
    }
    const targetBatchId =
      selectedBatchId !== "all" ? selectedBatchId : batches[0]?.id || "";
    if (!targetBatchId) {
      setNotice({ type: "info", message: "No active batch available to export attendance." });
      return;
    }
    setExportingKey("attendance_roll");
    try {
      const targetBatch = batches.find((b) => b.id === targetBatchId);
      const rollData = await attendanceService.getBatchRollCall(
        targetBatchId,
        attendanceDate
      );
      if (!rollData.students || rollData.students.length === 0) {
        setNotice({
          type: "info",
          message: `No enrolled students found in ${targetBatch?.name || "selected batch"} for ${attendanceDate}.`,
        });
        return;
      }
      attendanceService.exportAttendanceToCsv(
        targetBatch?.name || "Batch",
        attendanceDate,
        rollData.students
      );
      setNotice({
        type: "success",
        message: `Exported attendance roll call for ${targetBatch?.name || "Batch"} (${attendanceDate}).`,
      });
    } catch (err: any) {
      setNotice({
        type: "error",
        message: err?.message || "Failed to export attendance roll call.",
      });
    } finally {
      setExportingKey(null);
    }
  };

  // 4. Export Attendance Defaulters (<75%) CSV
  const handleExportDefaulters = async () => {
    const targetBatchId =
      selectedBatchId !== "all" ? selectedBatchId : batches[0]?.id || "";
    if (!targetBatchId) {
      setNotice({ type: "info", message: "Select an active batch to export defaulters." });
      return;
    }
    setExportingKey("defaulters");
    try {
      const targetBatch = batches.find((b) => b.id === targetBatchId);
      const defaulters = await attendanceService.getBatchDefaulters(targetBatchId, 75.0);
      if (defaulters.length === 0) {
        setNotice({
          type: "info",
          message: `Great news! Zero students in ${targetBatch?.name || "this batch"} are below 75% attendance.`,
        });
        return;
      }
      exportToCSV(
        defaulters.map((d) => ({
          admission_no: d.admission_no,
          full_name: d.full_name,
          attendance_percentage: `${d.attendance_percentage}%`,
          total_sessions: d.total_sessions,
          attended_sessions: d.attended_sessions,
          absent_count: d.absent_count,
          parent_phone: d.parent_phone || "",
          student_phone: d.phone || "",
        })),
        `Defaulters_${(targetBatch?.name || "Batch").replace(/[^a-zA-Z0-9_-]+/g, "_")}_${todayStr}`,
        [
          { key: "admission_no", label: "Admission No" },
          { key: "full_name", label: "Student Name" },
          { key: "attendance_percentage", label: "Attendance Rate" },
          { key: "total_sessions", label: "Total Sessions" },
          { key: "attended_sessions", label: "Attended" },
          { key: "absent_count", label: "Absent" },
          { key: "parent_phone", label: "Parent Phone" },
          { key: "student_phone", label: "Student Phone" },
        ]
      );
      setNotice({
        type: "success",
        message: `Exported ${defaulters.length} attendance defaulter records (<75%) to CSV.`,
      });
    } catch (err: any) {
      setNotice({
        type: "error",
        message: err?.message || "Failed to export attendance defaulters.",
      });
    } finally {
      setExportingKey(null);
    }
  };

  // 5. Export Financial P&L & Cashflow Statement CSV
  const handleExportFinancialPnl = () => {
    if (!finSummary) {
      setNotice({
        type: "info",
        message: "Financial P&L summary is not ready yet. Please refresh.",
      });
      return;
    }
    exportFinancialStatementCsv({
      summary: finSummary,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      incomes,
      expenses,
      feePayments,
    });
    setNotice({
      type: "success",
      message: "Financial P&L & Cashflow Statement exported as CSV.",
    });
  };

  // 6. Export Academic Exams & Marks Catalog CSV
  const handleExportExams = () => {
    if (exams.length === 0) {
      setNotice({ type: "info", message: "No exams found to export." });
      return;
    }
    exportToCSV(
      exams.map((e) => ({
        name: e.title,
        subject: e.subject,
        batch_name: e.batch_name || "General",
        exam_type: e.exam_type || "weekly_test",
        exam_date: e.exam_date,
        max_marks: e.total_marks,
        passing_marks: e.passing_marks,
        status: e.is_published ? "Published" : "Draft",
      })),
      `pradeep_classes_exams_${todayStr}`,
      [
        { key: "name", label: "Exam Title" },
        { key: "subject", label: "Subject" },
        { key: "batch_name", label: "Batch" },
        { key: "exam_type", label: "Type" },
        { key: "exam_date", label: "Exam Date" },
        { key: "max_marks", label: "Max Marks" },
        { key: "passing_marks", label: "Passing Marks" },
        { key: "status", label: "Status" },
      ]
    );
    setNotice({
      type: "success",
      message: `Exported ${exams.length} exam catalog records to CSV.`,
    });
  };

  // 7. Export Owner Activity & Security Audit Log CSV
  const handleExportAuditLog = async () => {
    setExportingKey("audit_log");
    try {
      const res = await backupService.listAuditLogs(250);
      const rows = (res.data || []) as any[];
      if (rows.length === 0) {
        setNotice({ type: "info", message: "No activity audit logs recorded yet." });
        return;
      }
      const headers = [
        "Timestamp",
        "Actor ID",
        "Action",
        "Module / Entity",
        "Record ID",
        "Status",
      ];
      const lines = [headers.join(",")];
      rows.forEach((log) => {
        lines.push(
          [
            sanitizeCsvCell(
              log.performed_at ? new Date(log.performed_at).toLocaleString("en-IN") : ""
            ),
            sanitizeCsvCell(log.performed_by || "System"),
            sanitizeCsvCell(log.action || ""),
            sanitizeCsvCell(log.entity_type || ""),
            sanitizeCsvCell(log.entity_id || ""),
            sanitizeCsvCell(log.is_reverted ? "Reverted" : "Recorded"),
          ].join(",")
        );
      });
      const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `pradeep-classes-audit-log-${todayStr}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice({
        type: "success",
        message: `Exported ${rows.length} security & activity audit log entries to CSV.`,
      });
    } catch (err: any) {
      setNotice({
        type: "error",
        message: err?.message || "Failed to export activity audit logs.",
      });
    } finally {
      setExportingKey(null);
    }
  };

  if (loading) {
    return <LoadingSpinner label="Preparing centralized export & data hub..." size="lg" />;
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {notice && (
        <AlertNotice
          type={notice.type}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Executive Wave Hero Banner */}
      <WaveHeroCard
        avatarFallback="CSV"
        title="Institute Export & Reports Hub"
        badgeText="CENTRALIZED EXPORT & DATA CENTER"
        metaLines={[
          {
            label: "Students Ready",
            value: `${filteredStudents.length} Records`,
            tone: "accent",
          },
          {
            label: "Fee Invoices",
            value: `${filteredFeeRecords.length} Ledgers (${feeSummary?.collection_percentage || 0}% Recovery)`,
            tone: "success",
          },
        ]}
        rightLegend={[
          {
            label: "Batches",
            value: batches.length,
            dotColor: "#16466f",
          },
          {
            label: "Exports",
            value: "7 Ready",
            dotColor: "#10b981",
          },
        ]}
      />

      {/* Unified Export Filter Bar */}
      <section className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#16466f] dark:text-blue-400 flex items-center justify-center shrink-0">
            <Filter size={17} />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              Global Export Scope &amp; Period Filters
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Filter by batch or date range before downloading any CSV report below.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2.5 text-xs">
          {/* Batch Filter */}
          <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
            <Layers size={14} className="text-[#16466f] dark:text-blue-400 shrink-0" />
            <span className="font-bold text-slate-500 dark:text-slate-400 shrink-0">Batch:</span>
            <select
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              className="bg-transparent font-bold text-slate-800 dark:text-slate-100 focus:outline-none min-w-[140px]"
            >
              <option value="all">All Institute Batches ({batches.length})</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          {/* Period From */}
          <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
            <Calendar size={13} className="text-slate-400 shrink-0" />
            <span className="font-bold text-slate-500 dark:text-slate-400 shrink-0">From:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                const val = e.target.value;
                setStartDate(val);
                if (val && endDate && val > endDate) setEndDate(val);
              }}
              className="bg-transparent font-semibold text-slate-800 dark:text-slate-100 focus:outline-none tabular-nums"
            />
          </div>

          {/* Period To */}
          <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
            <Calendar size={13} className="text-slate-400 shrink-0" />
            <span className="font-bold text-slate-500 dark:text-slate-400 shrink-0">To:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                const val = e.target.value;
                setEndDate(val);
                if (val && startDate && val < startDate) setStartDate(val);
              }}
              className="bg-transparent font-semibold text-slate-800 dark:text-slate-100 focus:outline-none tabular-nums"
            />
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={loadAllReportData}
            icon={<RefreshCw size={13} />}
          >
            Sync Data
          </Button>
        </div>
      </section>

      {/* Centralized Export Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Card 1: Student Master Directory */}
        <div className="stat-card bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/70 text-[#16466f] dark:text-blue-400 flex items-center justify-center shrink-0">
                <Users size={21} />
              </div>
              <Badge variant="blue" size="sm">
                {filteredStudents.length} Students
              </Badge>
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                Student Master Roster CSV
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Complete admission directory with Admission IDs, student names, batch assignments, guardian details, and mobile numbers.
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-400">
              {selectedBatch ? selectedBatch.name : "All Batches"}
            </span>
            <Button
              variant="primary"
              size="sm"
              onClick={handleExportStudents}
              icon={<Download size={14} />}
            >
              Download Roster CSV
            </Button>
          </div>
        </div>

        {/* Card 2: Fee & Payment Reconciliation Ledger */}
        <div className="stat-card bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <IndianRupee size={21} />
              </div>
              <Badge variant="success" size="sm">
                {filteredFeeRecords.length} Invoices
              </Badge>
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                Fee &amp; Tuition Ledger CSV
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Itemized tuition invoices, concessions, paid amounts, pending balances, receipt numbers, and payment modes.
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              Collected: ₹{(feeSummary?.total_collected || 0).toLocaleString("en-IN")}
            </span>
            <Button
              variant="primary"
              size="sm"
              onClick={handleExportFees}
              icon={<Download size={14} />}
            >
              Download Fee CSV
            </Button>
          </div>
        </div>

        {/* Card 3: Financial P&L & Cashflow Statement */}
        <div className="stat-card bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <TrendingUp size={21} />
              </div>
              <Badge variant="info" size="sm">
                P&amp;L Statement
              </Badge>
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                Financial P&amp;L &amp; Cashflow CSV
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Executive Profit &amp; Loss statement, cash/UPI/bank breakdown, expense categories, and chronological ledger for CA filing.
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Surplus: ₹{(finSummary?.net_operating_surplus ?? 0).toLocaleString("en-IN")}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={handlePrintExecutiveFinancialPdf}
                icon={<Printer size={14} />}
              >
                PDF
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleExportFinancialPnl}
                icon={<Download size={14} />}
              >
                CSV
              </Button>
            </div>
          </div>
        </div>

        {/* Card 4: Daily Batch Attendance Roll Call */}
        <div className="stat-card bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="w-11 h-11 rounded-2xl bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                <ClipboardCheck size={21} />
              </div>
              <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px]">
                <input
                  type="date"
                  value={attendanceDate}
                  max={todayStr}
                  onChange={(e) => setAttendanceDate(e.target.value)}
                  className="bg-transparent font-bold text-slate-700 dark:text-slate-200 focus:outline-none tabular-nums"
                />
              </div>
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                Daily Attendance Roll Call CSV
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Export daily present, absent, late, and leave statuses for the selected batch and session date above.
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-400 truncate">
              {selectedBatch ? selectedBatch.name : batches[0]?.name || "Select Batch"}
            </span>
            <Button
              variant="primary"
              size="sm"
              isLoading={exportingKey === "attendance_roll"}
              onClick={handleExportAttendanceRoll}
              icon={<Download size={14} />}
            >
              Download Roll CSV
            </Button>
          </div>
        </div>

        {/* Card 5: Attendance Defaulters (<75%) Watchlist */}
        <div className="stat-card bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertTriangle size={21} />
              </div>
              <Badge variant="warning" size="sm">
                &lt; 75% Policy
              </Badge>
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                Attendance Defaulters CSV
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Flagged students falling below the mandatory 75% attendance requirement with parent contact numbers.
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 truncate">
              {selectedBatch ? selectedBatch.name : batches[0]?.name || "Batch Filter"}
            </span>
            <Button
              variant="primary"
              size="sm"
              isLoading={exportingKey === "defaulters"}
              onClick={handleExportDefaulters}
              icon={<Download size={14} />}
            >
              Download Defaulters
            </Button>
          </div>
        </div>

        {/* Card 6: Academic Exams & Marks Catalog */}
        <div className="stat-card bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="w-11 h-11 rounded-2xl bg-purple-50 dark:bg-purple-950/70 text-purple-700 dark:text-purple-400 flex items-center justify-center shrink-0">
                <Award size={21} />
              </div>
              <Badge variant="violet" size="sm">
                {exams.length} Exams
              </Badge>
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                Exams &amp; Marks Catalog CSV
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Complete schedule of weekly chapter tests, mock exams, maximum marks, passing thresholds, and publication status.
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-400">
              {exams.filter((e) => e.is_published).length} Published
            </span>
            <Button
              variant="primary"
              size="sm"
              onClick={handleExportExams}
              icon={<Download size={14} />}
            >
              Download Exams CSV
            </Button>
          </div>
        </div>

        {/* Card 7: System Activity & Security Audit Log (Owner/Admin/Super Admin) */}
        {isOwnerOrAdmin && (
          <div className="stat-card bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-sm flex flex-col justify-between gap-4 md:col-span-2 lg:col-span-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-[#102f50] dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Activity size={21} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                      Owner Activity &amp; Security Audit Log CSV
                    </h3>
                    <Badge variant="neutral" size="sm">
                      {auditLogsCount} Events
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Immutable chronological audit trail of staff actions, fee collections, student admissions, and configuration changes.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handlePrintEnquiryFunnelPdf}
                  icon={<Printer size={14} />}
                >
                  Admissions Funnel PDF
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handlePrintExecutiveFinancialPdf}
                  icon={<Printer size={14} />}
                >
                  Executive Financial PDF
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  isLoading={exportingKey === "audit_log"}
                  onClick={handleExportAuditLog}
                  icon={<Download size={14} />}
                >
                  Download Security Audit CSV
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Phase 6: Receivables Aging & Batch Fee Realization Analytics Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="font-extrabold text-slate-900 dark:text-slate-100 text-base font-['Manrope']">
                Receivables Aging &amp; Automated Reminder Summary
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Overdue fee distribution by aging tier ({financialAnalytics.aging.candidates.length} unpaid invoices)
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handlePrintExecutiveFinancialPdf}
              icon={<Printer size={13} />}
            >
              Print PDF
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
            {financialAnalytics.aging.buckets.slice(0, 4).map((b) => {
              const cardClass =
                b.bucket === "critical_31_plus"
                  ? "bg-rose-50/70 dark:bg-rose-950/40 border-rose-200/70 dark:border-rose-800 text-rose-900 dark:text-rose-200"
                  : b.bucket === "overdue_8_to_30"
                  ? "bg-orange-50/70 dark:bg-orange-950/40 border-orange-200/70 dark:border-orange-800 text-orange-900 dark:text-orange-200"
                  : b.bucket === "current_due"
                  ? "bg-amber-50/70 dark:bg-amber-950/40 border-amber-200/70 dark:border-amber-800 text-amber-900 dark:text-amber-200"
                  : "bg-blue-50/70 dark:bg-blue-950/40 border-blue-200/70 dark:border-blue-800 text-blue-900 dark:text-blue-200";
              return (
                <div key={b.bucket} className={`p-3 rounded-xl border ${cardClass}`}>
                  <div className="font-bold">{b.label}</div>
                  <div className="text-base font-extrabold mt-1">
                    ₹{b.totalAmount.toLocaleString("en-IN")}
                  </div>
                  <div className="text-[11px] opacity-75">
                    {b.count} invoices ({b.sharePercent}%)
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="font-extrabold text-slate-900 dark:text-slate-100 text-base font-['Manrope']">
                Admissions &amp; Enquiry Funnel Analytics
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Conversion velocity across {enquiryFunnelAnalytics.totalLeads} recorded enquiries
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handlePrintEnquiryFunnelPdf}
              icon={<Printer size={13} />}
            >
              Funnel PDF
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-2.5 text-xs tabular-nums">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Contacted Rate</div>
              <div className="text-lg font-extrabold text-slate-900 dark:text-slate-100 mt-0.5">
                {enquiryFunnelAnalytics.contactEngagementRatePercent}%
              </div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/40">
              <div className="text-[11px] text-amber-800 dark:text-amber-300">Demo Scheduled</div>
              <div className="text-lg font-extrabold text-amber-900 dark:text-amber-200 mt-0.5">
                {enquiryFunnelAnalytics.demoBookingRatePercent}%
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40">
              <div className="text-[11px] text-emerald-800 dark:text-emerald-300">Enrolled Rate</div>
              <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5">
                {enquiryFunnelAnalytics.enrollmentConversionRatePercent}%
              </div>
            </div>
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between pt-1 tabular-nums">
            <span>Active Follow-Up Pipeline: <b>{enquiryFunnelAnalytics.activePipelineCount} leads</b></span>
            <span>Enrolled: <b className="text-emerald-700 dark:text-emerald-400">{enquiryFunnelAnalytics.enrolledCount} students</b></span>
          </div>
        </div>
      </div>

      {/* Live Batch Enrollment & Financial Summary Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Batch-wise Enrollment Breakdown */}
        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="font-extrabold text-slate-900 dark:text-slate-100 text-base font-['Manrope']">
                Batch Enrollment &amp; Capacity Breakdown
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Active student distribution across Pradeep Classes batches
              </p>
            </div>
            <BookOpen size={18} className="text-[#16466f] dark:text-blue-400" />
          </div>

          <div className="space-y-3">
            {batches.map((b) => {
              const cap = b.max_capacity || 0;
              const enrolled = b.student_count || 0;
              const pct =
                cap > 0
                  ? Math.min(100, Math.round((enrolled / cap) * 100))
                  : 0;
              return (
                <div key={b.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {b.name}{" "}
                      <span className="text-slate-400 font-normal">({b.course_name})</span>
                    </span>
                    <span className="font-mono font-bold text-[#16466f] dark:text-blue-400">
                      {enrolled} / {cap} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#16466f] dark:bg-blue-500 rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Financial Reconciliation Summary */}
        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-slate-100 text-base font-['Manrope']">
                  Fee &amp; Revenue Reconciliation Snapshot
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Real-time billing vs collection status
                </p>
              </div>
              <FileSpreadsheet size={18} className="text-emerald-600 dark:text-emerald-400" />
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/70 rounded-xl">
                <span className="text-slate-600 dark:text-slate-300 font-medium text-xs">
                  Gross Tuition Billed
                </span>
                <span className="font-extrabold text-slate-900 dark:text-slate-100 font-mono">
                  ₹{(feeSummary?.total_billed || 0).toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex items-center justify-between p-3 bg-emerald-50/70 dark:bg-emerald-950/40 rounded-xl">
                <span className="text-emerald-800 dark:text-emerald-300 font-medium text-xs">
                  Total Realized Revenue
                </span>
                <span className="font-extrabold text-emerald-700 dark:text-emerald-400 font-mono">
                  ₹{(feeSummary?.total_collected || 0).toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex items-center justify-between p-3 bg-rose-50/70 dark:bg-rose-950/40 rounded-xl">
                <span className="text-rose-800 dark:text-rose-300 font-medium text-xs">
                  Total Pending Receivable
                </span>
                <span className="font-extrabold text-rose-700 dark:text-rose-400 font-mono">
                  ₹{(feeSummary?.total_pending || 0).toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex items-center justify-between p-3 bg-amber-50/70 dark:bg-amber-950/40 rounded-xl">
                <span className="text-amber-900 dark:text-amber-300 font-medium text-xs">
                  Overdue Invoices Count
                </span>
                <Badge variant="amber" size="sm">
                  {feeSummary?.overdue_invoices_count || 0} Invoices
                </Badge>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400" />
              All CSV exports include UTF-8 BOM &amp; formula-injection sanitization
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
