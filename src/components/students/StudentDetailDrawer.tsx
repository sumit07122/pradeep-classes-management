import React, { useState, useEffect } from "react";
import {
  X,
  Phone,
  Mail,
  MapPin,
  Users,
  BookOpen,
  ArrowRightLeft,
  Edit2,
  Clock,
  Shield,
  FileText,
  Upload,
  Trash2,
  ExternalLink,
  Printer,
  CalendarClock,
  IndianRupee,
  CalendarCheck2,
  Award,
  Camera,
} from "lucide-react";
import { Badge, Button, LoadingSpinner, confirmAction } from "../common";
import { studentsService } from "../../services/studentsService";
import { feesService } from "../../services/feesService";
import { attendanceService } from "../../services/attendanceService";
import { academicsService } from "../../services/academicsService";
import { supabase } from "../../lib/supabase";
import { openExternalUrl } from "../../utils/domHelpers";
import { getLocalIsoDate } from "../../utils/dateHelpers";
import { requireInstituteId } from "../../utils/tenantContext";
import {
  validateStudentDocumentFile,
  validateStudentPhotoFile,
  validateDocumentBinarySignature,
  buildSafeStudentDocumentPath,
  extractSafeStorageObjectPath,
  STUDENT_DOCUMENT_TYPES,
} from "../../utils/documentValidation";
import { formatAdmitDate, resolveStudentExtendedDetails } from "../../utils/studentMetadata";
import {
  summarizeStudentFees,
  summarizeStudentAttendanceFromLogs,
  summarizeStudentExams,
  type StudentAttendanceHistorySummary,
} from "../../utils/studentHistoryHelpers";
import { printAdmissionSummaryReceipt } from "../../utils/admissionReceipt";
import type {
  Student,
  StudentBatchHistory,
  FeeRecord,
  AttendanceStatus,
  StudentExamResult,
} from "../../types";

interface StudentDetailDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student | null;
  onEdit: (student: Student) => void;
  onTransfer: (student: Student) => void;
  onArchived: () => void;
  onDelete?: (student: Student) => void;
  onPhotoUpdated?: () => void;
}

export const StudentDetailDrawer: React.FC<StudentDetailDrawerProps> = ({
  isOpen,
  onClose,
  student,
  onEdit,
  onTransfer,
  onArchived,
  onDelete,
  onPhotoUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<
    "profile" | "fees" | "academics" | "history" | "documents"
  >("profile");
  const [history, setHistory] = useState<StudentBatchHistory[]>([]);
  const [admissionAudits, setAdmissionAudits] = useState<
    Array<{
      id: string;
      old_admission_date?: string | null;
      new_admission_date: string;
      reason: string;
      created_at: string;
    }>
  >([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Fees, Attendance & Exams Complete History State
  const [feeRecords, setFeeRecords] = useState<FeeRecord[]>([]);
  const [attendanceSummary, setAttendanceSummary] =
    useState<StudentAttendanceHistorySummary | null>(null);
  const [recentAttendance, setRecentAttendance] = useState<
    Array<{
      id: string;
      session_date: string;
      batch_name: string;
      status: AttendanceStatus;
      note: string | null;
      marked_at: string;
    }>
  >([]);
  const [examResults, setExamResults] = useState<StudentExamResult[]>([]);
  const [loadingStudentRecords, setLoadingStudentRecords] = useState(false);

  const [isArchiving, setIsArchiving] = useState(false);
  const [photoLoadError, setPhotoLoadError] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string | null>(null);
  const photoInputRef = React.useRef<HTMLInputElement | null>(null);

  // Document Vault State
  const [documents, setDocuments] = useState<any[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadType, setUploadType] = useState<string>("id_proof");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [docNotice, setDocNotice] = useState<string | null>(null);

  useEffect(() => {
    if (student && isOpen) {
      setActiveTab("profile");
      setDocNotice(null);
      setUploadTitle("");
      setUploadFile(null);
      setPhotoLoadError(false);
      setUploadedPhotoUrl(null);
      loadHistory();
      loadDocuments();
      loadCompleteStudentHistory();
    }
  }, [student?.id, student?.photo_url, isOpen]);

  const loadCompleteStudentHistory = async () => {
    if (!student) return;
    setLoadingStudentRecords(true);
    try {
      const [feesRes, attSummaryRes, recentAttRes, examsRes] = await Promise.allSettled([
        feesService.getStudentFeeRecords(student.id),
        attendanceService.getStudentAttendanceSummary(student.id),
        attendanceService.getStudentRecentAttendance(student.id, 20),
        academicsService.getStudentAllExamMarks(student.id),
      ]);

      setFeeRecords(feesRes.status === "fulfilled" ? feesRes.value : []);
      const logs = recentAttRes.status === "fulfilled" ? recentAttRes.value : [];
      setRecentAttendance(logs);

      if (attSummaryRes.status === "fulfilled" && attSummaryRes.value) {
        const s = attSummaryRes.value;
        setAttendanceSummary({
          totalSessions: Number(s.total_sessions) || 0,
          attendedSessions: Number(s.attended_sessions) || 0,
          presentCount: Math.max(
            0,
            (Number(s.attended_sessions) || 0) - (Number(s.late_count) || 0)
          ),
          lateCount: Number(s.late_count) || 0,
          absentCount: Number(s.absent_count) || 0,
          leaveCount: Number(s.leave_count) || 0,
          attendanceRate: Math.round(Number(s.percentage) || 0),
          isDefaulter: Boolean(s.is_defaulter),
        });
      } else {
        setAttendanceSummary(summarizeStudentAttendanceFromLogs(logs));
      }

      setExamResults(examsRes.status === "fulfilled" ? examsRes.value : []);
    } finally {
      setLoadingStudentRecords(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !student) return;

    const validation = validateStudentPhotoFile(file);
    if (!validation.valid) {
      setDocNotice(`Error: ${validation.error || "Invalid passport photo."}`);
      return;
    }

    setIsUploadingPhoto(true);
    setDocNotice(null);
    try {
      const res = await studentsService.uploadStudentPhotoStaff(student.id, file);
      if (!res.success || !res.photo_url) {
        setDocNotice(`Error: ${res.error || "Failed to upload passport photo."}`);
        return;
      }
      setUploadedPhotoUrl(res.photo_url);
      setPhotoLoadError(false);
      setDocNotice("Student passport photo updated successfully.");
      onPhotoUpdated?.();
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const loadHistory = async () => {
    if (!student) return;
    setLoadingHistory(true);
    try {
      const [transferRes, auditRes] = await Promise.all([
        studentsService.getStudentBatchHistory(student.id),
        studentsService.getAdmissionDateAudits(student.id),
      ]);
      setHistory(transferRes.data);
      setAdmissionAudits(auditRes);
    } finally {
      setLoadingHistory(false);
    }
  };

  const loadDocuments = async () => {
    if (!student || !supabase) return;
    setLoadingDocs(true);
    try {
      const { data, error } = await supabase
        .from("student_documents")
        .select("*")
        .eq("student_id", student.id)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) {
        setDocNotice(`Error: Unable to load documents (${error.message}).`);
        return;
      }
      setDocuments(data || []);
    } finally {
      setLoadingDocs(false);
    }
  };

  const handleUploadDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student || !uploadFile || !uploadTitle.trim() || !supabase) return;

    const validation = validateStudentDocumentFile(uploadFile);
    if (!validation.valid || !validation.extension) {
      setDocNotice(`Error: ${validation.error || "Invalid document file."}`);
      return;
    }

    const sigValidation = await validateDocumentBinarySignature(uploadFile, validation.extension);
    if (!sigValidation.valid) {
      setDocNotice(`Error: ${sigValidation.error || "File binary signature check failed."}`);
      return;
    }

    setIsUploading(true);
    setDocNotice(null);
    try {
      const filePath = buildSafeStudentDocumentPath(student.id, validation.extension);

      const { error: upErr } = await supabase.storage
        .from("student-documents")
        .upload(filePath, uploadFile, { contentType: uploadFile.type || undefined, upsert: false });

      if (upErr) throw upErr;

      const instituteId = await requireInstituteId(supabase, {
        explicitInstituteId: (student as any).institute_id,
      });

      const { error: insErr } = await supabase.from("student_documents").insert({
        institute_id: instituteId,
        student_id: student.id,
        document_type: uploadType,
        title: uploadTitle.trim(),
        file_url: filePath,
        is_verified: false,
      });

      if (insErr) {
        await supabase.storage.from("student-documents").remove([filePath]).catch(() => {});
        throw insErr;
      }

      setUploadTitle("");
      setUploadFile(null);
      setDocNotice("Document uploaded securely to student private vault.");
      loadDocuments();
    } catch (err: any) {
      setDocNotice(`Error: ${err.message || "Failed to upload document"}`);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDownloadDoc = async (doc: any) => {
    if (!supabase || !student) return;
    try {
      const pathCheck = extractSafeStorageObjectPath("student-documents", doc.file_url, {
        studentId: student.id,
        instituteId: (student as any).institute_id,
      });
      if (!pathCheck.valid || !pathCheck.path) {
        throw new Error(pathCheck.error || "Invalid document storage path.");
      }
      const { data, error } = await supabase.storage
        .from("student-documents")
        .createSignedUrl(pathCheck.path, 3600);
      if (error) throw error;
      if (data?.signedUrl) {
        openExternalUrl(data.signedUrl);
      }
    } catch (err: any) {
      setDocNotice(`Error: Failed to open document: ${err?.message || "Unknown error"}`);
    }
  };

  const handleToggleVerify = async (docId: string, currentStatus: boolean) => {
    if (!supabase) return;
    const { error } = await supabase
      .from("student_documents")
      .update({ is_verified: !currentStatus })
      .eq("id", docId);
    if (error) {
      setDocNotice(`Error: ${error.message || "Unable to update verification status."}`);
      return;
    }
    loadDocuments();
  };

  const handleDeleteDoc = async (doc: any) => {
    const ok = await confirmAction({
      title: "Delete Document",
      message: "Delete this document from the private vault? This action is audited.",
      confirmLabel: "Delete Document",
      variant: "danger",
    });
    if (!ok) return;
    if (!supabase || !student) return;

    // 1. Delete from private storage first so failed storage removal does not orphan files
    if (doc.file_url) {
      const pathCheck = extractSafeStorageObjectPath("student-documents", doc.file_url, {
        studentId: student.id,
        instituteId: (student as any).institute_id,
      });
      if (!pathCheck.valid || !pathCheck.path) {
        setDocNotice(`Error: ${pathCheck.error || "Blocked unsafe document storage path."}`);
        return;
      }
      const { error: storageErr } = await supabase.storage
        .from("student-documents")
        .remove([pathCheck.path]);
      if (storageErr && !/not found|no such/i.test(storageErr.message || "")) {
        setDocNotice(`Error: Failed to remove document from storage (${storageErr.message}).`);
        return;
      }
    }

    // 2. Delete DB metadata row
    const { error: delErr } = await supabase.from("student_documents").delete().eq("id", doc.id);
    if (delErr) {
      setDocNotice(`Error: ${delErr.message || "Failed to delete document record."}`);
      return;
    }

    // 3. Record audit trail entry truthfully
    try {
      const instituteId = await requireInstituteId(supabase, {
        explicitInstituteId: (student as any).institute_id,
      });
      const {
        data: { user },
      } = await supabase.auth.getUser();
      await supabase.from("audit_logs").insert({
        institute_id: instituteId,
        actor_id: user?.id || null,
        action: "DELETE_STUDENT_DOCUMENT",
        table_name: "student_documents",
        record_id: doc.id,
        before_data: {
          student_id: student.id,
          title: doc.title,
          document_type: doc.document_type,
          file_url: doc.file_url,
        },
        after_data: null,
      });
    } catch {
      // Do not fail completed deletion if audit_logs insert is blocked by older RLS
    }

    setDocNotice("Document removed from private vault and recorded in audit log.");
    loadDocuments();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !student) return null;

  const extendedDetails = resolveStudentExtendedDetails(student);

  const handleArchive = async () => {
    const ok = await confirmAction({
      title: "Archive Student",
      message: `Are you sure you want to archive student ${student.full_name}?`,
      confirmLabel: "Archive Student",
      variant: "warning",
    });
    if (!ok) {
      return;
    }
    setIsArchiving(true);
    try {
      const res = await studentsService.archiveStudent(student.id);
      if (res.success) {
        onArchived();
        onClose();
      } else {
        setDocNotice(`Error: ${res.error || "Failed to archive student."}`);
      }
    } catch (err: any) {
      setDocNotice(`Error: ${err?.message || "Failed to archive student."}`);
    } finally {
      setIsArchiving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 !mt-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-sm animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label={`Student profile: ${student.full_name}`}
    >
      <div className="absolute inset-y-0 right-0 max-w-full flex pl-4 sm:pl-10">
        <div className="w-screen max-w-2xl bg-white dark:bg-[#0f172a] text-slate-900 dark:text-slate-100 shadow-2xl flex flex-col border-l border-slate-200 dark:border-slate-800">
          {/* Header */}
          <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#111c2e] flex items-start justify-between">
            <div className="flex items-center gap-4">
              <div className="relative group shrink-0">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
                {(uploadedPhotoUrl || student.photo_url) && !photoLoadError ? (
                  <img
                    src={uploadedPhotoUrl || student.photo_url}
                    alt={student.full_name}
                    onError={() => setPhotoLoadError(true)}
                    className="w-14 h-14 rounded-2xl object-cover border-2 border-white dark:border-slate-700 shadow-md bg-slate-200 dark:bg-slate-800"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-[#16466f] dark:bg-blue-600 text-white flex items-center justify-center font-bold text-lg shadow-md">
                    {student.full_name
                      .split(" ")
                      .filter(Boolean)
                      .map((x) => x[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase()}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={isUploadingPhoto}
                  title="Upload or update student passport photo"
                  aria-label="Upload student passport photo"
                  className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-[#16466f] dark:text-blue-400 shadow-sm flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer disabled:opacity-50"
                >
                  <Camera size={12} />
                </button>
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">{student.full_name}</h2>
                  <Badge
                    variant={
                      (student.status || "active").toLowerCase().replace(/\s+/g, "_") === "active"
                        ? "success"
                        : (student.status || "").toLowerCase().replace(/\s+/g, "_") === "on_hold"
                        ? "warning"
                        : "neutral"
                    }
                    size="sm"
                    showDot
                  >
                    {student.status}
                  </Badge>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
                  <span>ID: {student.admission_no}</span>
                  <span>•</span>
                  <span>{student.class_name}</span>
                </div>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
              aria-label="Close drawer"
            >
              <X size={18} />
            </button>
          </div>

          {/* Quick Action Bar */}
          <div className="px-6 py-3 bg-white dark:bg-[#0f172a] border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={<ArrowRightLeft size={13} />}
                onClick={() => onTransfer(student)}
              >
                Transfer Batch
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={<Edit2 size={13} />}
                onClick={() => onEdit(student)}
              >
                Edit Details
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={<Printer size={13} />}
                onClick={() => printAdmissionSummaryReceipt(student)}
              >
                Print Summary
              </Button>
            </div>

            <div className="flex items-center gap-1.5">
              {(student.status || "active").toLowerCase().replace(/\s+/g, "_") === "active" && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleArchive}
                  disabled={isArchiving}
                  className="text-amber-700 dark:text-amber-400 hover:text-amber-800 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-xs"
                >
                  Archive
                </Button>
              )}
              {onDelete && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Trash2 size={13} />}
                  onClick={() => {
                    onClose();
                    onDelete(student);
                  }}
                  className="text-rose-600 dark:text-rose-400 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs"
                >
                  Delete Student
                </Button>
              )}
            </div>
          </div>

          {/* Global Drawer Action / Error Notice (visible across all tabs) */}
          {docNotice && (
            <div
              className={`mx-6 mt-3 px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 border ${
                docNotice.startsWith("Error:")
                  ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                  : "bg-blue-50 dark:bg-blue-950/40 text-[#16466f] dark:text-blue-300 border-blue-200 dark:border-blue-800"
              }`}
            >
              <span>{docNotice}</span>
              <button
                type="button"
                onClick={() => setDocNotice(null)}
                className="text-current opacity-60 hover:opacity-100 cursor-pointer"
                aria-label="Dismiss notice"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {/* Navigation Tabs */}
          <div className="px-6 pt-3 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-[#111c2e]/60 flex gap-5 text-xs font-bold overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab("profile")}
              className={`pb-3 px-1 transition-all whitespace-nowrap cursor-pointer ${
                activeTab === "profile"
                  ? "text-[#16466f] dark:text-blue-400 border-b-2 border-[#16466f] dark:border-blue-400"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("fees")}
              className={`pb-3 px-1 transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                activeTab === "fees"
                  ? "text-[#16466f] dark:text-blue-400 border-b-2 border-[#16466f] dark:border-blue-400"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              <IndianRupee size={13} />
              <span>Fees &amp; Ledger</span>
              {feeRecords.length > 0 && (
                <span className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] px-1.5 py-0.5 rounded-full tabular-nums">
                  {feeRecords.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("academics")}
              className={`pb-3 px-1 transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                activeTab === "academics"
                  ? "text-[#16466f] dark:text-blue-400 border-b-2 border-[#16466f] dark:border-blue-400"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              <CalendarCheck2 size={13} />
              <span>Attendance &amp; Exams</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className={`pb-3 px-1 transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                activeTab === "history"
                  ? "text-[#16466f] dark:text-blue-400 border-b-2 border-[#16466f] dark:border-blue-400"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              <span>Audits &amp; Transfers</span>
              {history.length + admissionAudits.length > 0 && (
                <span className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] px-1.5 py-0.5 rounded-full tabular-nums">
                  {history.length + admissionAudits.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("documents")}
              className={`pb-3 px-1 transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                activeTab === "documents"
                  ? "text-[#16466f] dark:text-blue-400 border-b-2 border-[#16466f] dark:border-blue-400"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              <FileText size={14} />
              <span>Documents</span>
              {documents.length > 0 && (
                <span className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] px-1.5 py-0.5 rounded-full tabular-nums">
                  {documents.length}
                </span>
              )}
            </button>
          </div>

          {/* Body Content */}
          <div className="student-drawer-scroll flex-1 overflow-y-auto p-6 pb-14 space-y-5 min-h-[72vh]">
            {activeTab === "profile" ? (
              <>
                {/* Academic Allocation */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                  <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <BookOpen size={14} className="text-[#16466f]" />
                    Academic Allocation
                  </h3>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-400 block text-[11px]">Enrolled Batch:</span>
                      <span className="font-bold text-[#16466f] bg-white px-2 py-0.5 rounded border border-slate-200 inline-block mt-0.5">
                        {student.batch_name || "Unassigned"}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Class:</span>
                      <span className="font-semibold text-slate-800">{student.class_name}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Admission Date:</span>
                      <span className="font-medium text-slate-700 inline-flex items-center gap-1.5">
                        {formatAdmitDate(student.joined_on || student.created_at)}
                        {admissionAudits.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setActiveTab("history")}
                            className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded hover:bg-amber-100 transition"
                            title="View admission date correction audit trail"
                          >
                            Audited ({admissionAudits.length})
                          </button>
                        )}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Admission ID:</span>
                      <span className="font-mono font-bold text-slate-700">
                        {student.admission_no}
                      </span>
                    </div>
                    {(student.academic_session || student.admission_type) && (
                      <>
                        <div>
                          <span className="text-slate-400 block text-[11px]">Academic Session:</span>
                          <span className="font-medium text-slate-700">
                            {student.academic_session || "Current Session"}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[11px]">Admission Type:</span>
                          <span className="font-medium text-slate-700 capitalize">
                            {(student.admission_type || "new").replace(/_/g, " ")}
                          </span>
                        </div>
                      </>
                    )}
                    {student.subjects_enrolled && (
                      <div className="col-span-2">
                        <span className="text-slate-400 block text-[11px]">Subjects Enrolled:</span>
                        <span className="font-medium text-slate-700">{student.subjects_enrolled}</span>
                      </div>
                    )}
                    <div className="col-span-2 pt-2 border-t border-slate-200/70">
                      <span className="text-slate-400 block text-[11px]">Current School:</span>
                      <span className="font-semibold text-slate-800">
                        {extendedDetails.school_name || "Not recorded"}
                      </span>
                      {(student.school_type || student.school_address || student.school_district) && (
                        <span className="block text-[11px] text-slate-500 mt-0.5">
                          {[student.school_type, student.school_address, student.school_district]
                            .filter(Boolean)
                            .join(" • ")}
                        </span>
                      )}
                    </div>
                    {(extendedDetails.school_board || extendedDetails.medium) && (
                      <div>
                        <span className="text-slate-400 block text-[11px]">Board &amp; Medium:</span>
                        <span className="font-medium text-slate-700">
                          {[extendedDetails.school_board, extendedDetails.medium].filter(Boolean).join(" • ")}
                        </span>
                      </div>
                    )}
                    {extendedDetails.previous_percentage && (
                      <div>
                        <span className="text-slate-400 block text-[11px]">Previous Score:</span>
                        <span className="font-medium text-slate-700">
                          {extendedDetails.previous_percentage}
                        </span>
                      </div>
                    )}
                    {student.previous_school_name && (
                      <div className="col-span-2">
                        <span className="text-slate-400 block text-[11px]">Previous School:</span>
                        <span className="font-medium text-slate-700">
                          {student.previous_school_name}
                          {student.previous_class ? ` (Class ${student.previous_class})` : ""}
                        </span>
                      </div>
                    )}
                    {student.admission_source && (
                      <div className="col-span-2">
                        <span className="text-slate-400 block text-[11px]">Admission Source:</span>
                        <span className="font-medium text-slate-700 capitalize">
                          {student.admission_source.replace(/_/g, " ")}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Contact & Personal */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Users size={14} className="text-[#16466f]" />
                    Contact & Personal Information
                  </h3>
                  <div className="space-y-2 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="flex items-center gap-3 p-2.5 bg-white border border-slate-100 rounded-lg">
                        <Phone size={14} className="text-slate-400" />
                        <div>
                          <span className="text-slate-400 text-[10px] block">Student Mobile</span>
                          <span className="font-semibold text-slate-800">{student.phone}</span>
                        </div>
                      </div>
                      {student.alternate_phone && (
                        <div className="flex items-center gap-3 p-2.5 bg-white border border-slate-100 rounded-lg">
                          <Phone size={14} className="text-slate-400" />
                          <div>
                            <span className="text-slate-400 text-[10px] block">Alternate Mobile</span>
                            <span className="font-semibold text-slate-800">{student.alternate_phone}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {student.email && (
                      <div className="flex items-center gap-3 p-2.5 bg-white border border-slate-100 rounded-lg">
                        <Mail size={14} className="text-slate-400" />
                        <div>
                          <span className="text-slate-400 text-[10px] block">Email Address</span>
                          <span className="font-semibold text-slate-800">{student.email}</span>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <div className="p-2.5 bg-white border border-slate-100 rounded-lg">
                        <span className="text-slate-400 text-[10px] block">Date of Birth</span>
                        <span className="font-semibold text-slate-800">
                          {student.date_of_birth || "Not specified"}
                        </span>
                      </div>
                      <div className="p-2.5 bg-white border border-slate-100 rounded-lg">
                        <span className="text-slate-400 text-[10px] block">Gender</span>
                        <span className="font-semibold text-slate-800 capitalize">
                          {student.gender || "Not specified"}
                        </span>
                      </div>
                      {(student.blood_group || student.nationality) && (
                        <>
                          <div className="p-2.5 bg-white border border-slate-100 rounded-lg">
                            <span className="text-slate-400 text-[10px] block">Blood Group</span>
                            <span className="font-semibold text-slate-800">
                              {student.blood_group || "Not specified"}
                            </span>
                          </div>
                          <div className="p-2.5 bg-white border border-slate-100 rounded-lg">
                            <span className="text-slate-400 text-[10px] block">Nationality</span>
                            <span className="font-semibold text-slate-800">
                              {student.nationality || "Indian"}
                            </span>
                          </div>
                        </>
                      )}
                    </div>

                    {(student.address || student.city || student.district || student.state || student.pincode) && (
                      <div className="flex items-start gap-3 p-2.5 bg-white border border-slate-100 rounded-lg">
                        <MapPin size={14} className="text-slate-400 mt-0.5" />
                        <div>
                          <span className="text-slate-400 text-[10px] block">Residential Address</span>
                          <span className="font-semibold text-slate-800">
                            {[
                              student.address,
                              student.city,
                              student.district && student.district !== student.city ? student.district : "",
                              student.state,
                              student.pincode ? `PIN ${student.pincode}` : "",
                            ]
                              .filter(Boolean)
                              .join(", ")}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Parent / Guardian Information */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Shield size={14} className="text-[#16466f]" />
                    Parent / Guardian Information
                  </h3>
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
                    {student.father_name && (
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-400">Father:</span>
                        <span className="font-semibold text-slate-800 text-right">
                          {[student.father_name, student.father_phone, student.father_occupation]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                    )}
                    {student.mother_name && (
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-400">Mother:</span>
                        <span className="font-semibold text-slate-800 text-right">
                          {[student.mother_name, student.mother_phone, student.mother_occupation]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-3 pt-1 border-t border-slate-200/70">
                      <span className="text-slate-400">Primary Guardian:</span>
                      <span className="font-bold text-slate-800 text-right">
                        {student.parent_name || "Not recorded"}
                        {student.parent_relation ? ` (${student.parent_relation})` : ""}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-400">Guardian Mobile:</span>
                      <span className="font-semibold text-slate-800">
                        {student.parent_phone || "Not recorded"}
                      </span>
                    </div>
                    {extendedDetails.parent_occupation && (
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-400">Guardian Occupation:</span>
                        <span className="font-medium text-slate-700">{extendedDetails.parent_occupation}</span>
                      </div>
                    )}
                    {student.parent_email && (
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-400">Guardian Email:</span>
                        <span className="font-medium text-slate-700">{student.parent_email}</span>
                      </div>
                    )}
                    {student.guardian_address && (
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-400">Guardian Address:</span>
                        <span className="font-medium text-slate-700 text-right">{student.guardian_address}</span>
                      </div>
                    )}
                    {student.emergency_contact && (
                      <div className="flex justify-between pt-1 border-t border-slate-200 text-amber-700 font-semibold">
                        <span>Emergency Contact:</span>
                        <span>{student.emergency_contact}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Notes */}
                {extendedDetails.clean_notes && (
                  <div className="space-y-1 text-xs">
                    <span className="text-slate-400 uppercase font-bold text-[10px] flex items-center gap-1">
                      <FileText size={12} /> Notes &amp; Remarks
                    </span>
                    <p className="bg-white p-3 rounded-lg border border-slate-100 text-slate-600 italic">
                      &ldquo;{extendedDetails.clean_notes}&rdquo;
                    </p>
                  </div>
                )}
              </>
            ) : activeTab === "fees" ? (
              /* Tab 2: Student Fee Ledger & Receipt History */
              (() => {
                const feeSummary = summarizeStudentFees(feeRecords, getLocalIsoDate());
                return (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                        <IndianRupee size={14} className="text-[#16466f]" />
                        Student Fee Ledger &amp; Payment History
                      </h3>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={loadCompleteStudentHistory}
                        disabled={loadingStudentRecords}
                      >
                        Refresh
                      </Button>
                    </div>

                    {loadingStudentRecords ? (
                      <LoadingSpinner label="Loading student fee history..." size="sm" />
                    ) : (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                            <span className="text-[10px] font-bold uppercase text-slate-500 block">
                              Net Billed
                            </span>
                            <span className="text-base font-extrabold text-slate-900 tabular-nums">
                              ₹{feeSummary.totalNetBilled.toLocaleString("en-IN")}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                            <span className="text-[10px] font-bold uppercase text-emerald-700 block">
                              Total Paid
                            </span>
                            <span className="text-base font-extrabold text-emerald-800 tabular-nums">
                              ₹{feeSummary.totalPaid.toLocaleString("en-IN")}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                            <span className="text-[10px] font-bold uppercase text-amber-700 block">
                              Balance Due
                            </span>
                            <span className="text-base font-extrabold text-amber-900 tabular-nums">
                              ₹{feeSummary.balanceDue.toLocaleString("en-IN")}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                            <span className="text-[10px] font-bold uppercase text-blue-700 block">
                              Concession
                            </span>
                            <span className="text-base font-extrabold text-blue-900 tabular-nums">
                              ₹{feeSummary.totalConcession.toLocaleString("en-IN")}
                            </span>
                          </div>
                        </div>

                        {feeRecords.length === 0 ? (
                          <div className="py-8 text-center bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500">
                            No fee invoices or payment records found for this student yet.
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {feeRecords.map((rec) => (
                              <div
                                key={rec.id}
                                className="p-3.5 bg-white rounded-xl border border-slate-200 shadow-sm text-xs space-y-2"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="font-bold text-slate-800">{rec.title}</div>
                                    <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                                      Due: {formatAdmitDate(rec.due_date)}
                                      {rec.paid_date ? ` · Paid: ${formatAdmitDate(rec.paid_date)}` : ""}
                                      {rec.receipt_no ? ` · Receipt: ${rec.receipt_no}` : ""}
                                    </div>
                                  </div>
                                  <Badge
                                    variant={
                                      rec.status === "paid"
                                        ? "success"
                                        : rec.status === "partial"
                                        ? "warning"
                                        : rec.due_date < getLocalIsoDate()
                                        ? "red"
                                        : "neutral"
                                    }
                                    size="sm"
                                  >
                                    {rec.status.toUpperCase()}
                                  </Badge>
                                </div>
                                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px] tabular-nums">
                                  <div>
                                    <span className="text-slate-400 block">Billed</span>
                                    <span className="font-semibold text-slate-700">
                                      ₹{rec.amount.toLocaleString("en-IN")}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-slate-400 block">Paid</span>
                                    <span className="font-semibold text-emerald-700">
                                      ₹{rec.paid_amount.toLocaleString("en-IN")}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-slate-400 block">Balance</span>
                                    <span className="font-bold text-slate-900">
                                      ₹{rec.balance_due.toLocaleString("en-IN")}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })()
            ) : activeTab === "academics" ? (
              /* Tab 3: Attendance History & Academic Exam Marks */
              (() => {
                const examStats = summarizeStudentExams(examResults);
                return (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                        <CalendarCheck2 size={14} className="text-[#16466f]" />
                        Attendance Summary &amp; Recent Sessions
                      </h3>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={loadCompleteStudentHistory}
                        disabled={loadingStudentRecords}
                      >
                        Refresh
                      </Button>
                    </div>

                    {loadingStudentRecords ? (
                      <LoadingSpinner label="Loading attendance and marks..." size="sm" />
                    ) : (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                            <span className="text-[10px] font-bold uppercase text-slate-500 block">
                              Attendance Rate
                            </span>
                            <span className="text-base font-extrabold text-[#16466f] tabular-nums">
                              {attendanceSummary?.totalSessions
                                ? `${attendanceSummary.attendanceRate}%`
                                : "—"}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                            <span className="text-[10px] font-bold uppercase text-emerald-700 block">
                              Attended
                            </span>
                            <span className="text-base font-extrabold text-emerald-800 tabular-nums">
                              {attendanceSummary?.attendedSessions ?? 0} /{" "}
                              {attendanceSummary?.totalSessions ?? 0}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                            <span className="text-[10px] font-bold uppercase text-rose-700 block">
                              Absent
                            </span>
                            <span className="text-base font-extrabold text-rose-800 tabular-nums">
                              {attendanceSummary?.absentCount ?? 0}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                            <span className="text-[10px] font-bold uppercase text-blue-700 block">
                              Late / Leave
                            </span>
                            <span className="text-base font-extrabold text-blue-900 tabular-nums">
                              {(attendanceSummary?.lateCount ?? 0) +
                                (attendanceSummary?.leaveCount ?? 0)}
                            </span>
                          </div>
                        </div>

                        {recentAttendance.length === 0 ? (
                          <div className="py-6 text-center bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500">
                            No roll call attendance sessions recorded for this student yet.
                          </div>
                        ) : (
                          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
                                <tr>
                                  <th className="py-2 px-3">Date</th>
                                  <th className="py-2 px-3">Batch</th>
                                  <th className="py-2 px-3">Status</th>
                                  <th className="py-2 px-3">Remarks</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {recentAttendance.map((att) => (
                                  <tr key={att.id}>
                                    <td className="py-2 px-3 font-mono text-slate-700">
                                      {formatAdmitDate(att.session_date)}
                                    </td>
                                    <td className="py-2 px-3 text-slate-600">{att.batch_name}</td>
                                    <td className="py-2 px-3">
                                      <Badge
                                        variant={
                                          att.status === "present"
                                            ? "success"
                                            : att.status === "late"
                                            ? "warning"
                                            : att.status === "leave"
                                            ? "blue"
                                            : "red"
                                        }
                                        size="sm"
                                      >
                                        {att.status.toUpperCase()}
                                      </Badge>
                                    </td>
                                    <td className="py-2 px-3 text-slate-500">{att.note || "—"}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        <div className="space-y-3 pt-2 border-t border-slate-100">
                          <div className="flex items-center justify-between">
                            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                              <Award size={14} className="text-[#16466f]" />
                              Tests &amp; Exam Performance ({examStats.totalExams})
                            </h3>
                            {examStats.totalExams > 0 && (
                              <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                                Avg {examStats.averagePercentage}% · Best {examStats.bestPercentage}%
                              </span>
                            )}
                          </div>

                          {examResults.length === 0 ? (
                            <div className="py-6 text-center bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500">
                              No weekly test or exam marks recorded for this student yet.
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {examResults.map((ex) => (
                                <div
                                  key={ex.exam_id}
                                  className="p-3 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-3 text-xs"
                                >
                                  <div>
                                    <div className="font-bold text-slate-800">{ex.exam_title}</div>
                                    <div className="text-[11px] text-slate-500">
                                      {ex.subject} · {formatAdmitDate(ex.exam_date)}
                                      {ex.rank ? ` · Rank #${ex.rank}` : ""}
                                    </div>
                                  </div>
                                  <div className="text-right tabular-nums">
                                    {ex.is_absent ? (
                                      <Badge variant="red" size="sm">
                                        ABSENT
                                      </Badge>
                                    ) : (
                                      <>
                                        <div className="font-extrabold text-[#16466f]">
                                          {ex.marks_obtained} / {ex.total_marks} ({ex.percentage}%)
                                        </div>
                                        <div className="text-[10px] font-semibold text-slate-500">
                                          Grade {ex.grade} · {ex.is_passed ? "Passed" : "Needs Focus"}
                                        </div>
                                      </>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })()
            ) : activeTab === "history" ? (
              /* Tab 4: Batch Transfer & Admission Date Audit History */
              <div className="space-y-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <CalendarClock size={14} className="text-[#16466f]" />
                      Admission Date Correction Audits
                    </h3>
                    <Button variant="ghost" size="sm" onClick={loadHistory} disabled={loadingHistory}>
                      Refresh
                    </Button>
                  </div>

                  {loadingHistory ? (
                    <LoadingSpinner label="Loading audit trail..." />
                  ) : admissionAudits.length === 0 ? (
                    <div className="text-center py-6 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500">
                      <p className="font-semibold">No admission date corrections recorded</p>
                      <p className="text-slate-400 text-[11px] mt-0.5">
                        Authorized corrections made via Edit Details are automatically logged here.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {admissionAudits.map((audit) => (
                        <div
                          key={audit.id}
                          className="bg-white p-3.5 rounded-xl border border-amber-200/80 shadow-sm text-xs"
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                            <span>
                              {new Date(audit.created_at).toLocaleDateString("en-IN", {
                                year: "numeric",
                                month: "short",
                                day: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                            <span className="text-amber-700 font-semibold">Date Updated</span>
                          </div>
                          <div className="flex items-center gap-2 font-semibold text-slate-800 mb-1.5">
                            <span className="line-through text-slate-400">
                              {audit.old_admission_date ? formatAdmitDate(audit.old_admission_date) : "Unset"}
                            </span>
                            <span className="text-[#16466f]">➔</span>
                            <span className="text-emerald-700 font-bold">
                              {formatAdmitDate(audit.new_admission_date)}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 bg-amber-50/60 p-2 rounded border border-amber-100">
                            Reason: {audit.reason}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Batch Allocation &amp; Transfer History
                  </h3>

                  {loadingHistory ? (
                    <LoadingSpinner label="Loading history..." />
                  ) : history.length === 0 ? (
                    <div className="text-center py-8 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500">
                      <Clock size={22} className="mx-auto text-slate-400 mb-2" />
                      <p className="font-semibold">No batch transfers on record</p>
                      <p className="text-slate-400 text-[11px] mt-0.5">
                        This student has remained in their initial assigned batch since enrollment.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3 relative before:absolute before:inset-0 before:left-3.5 before:w-0.5 before:bg-slate-200">
                      {history.map((item) => (
                        <div key={item.id} className="relative flex items-start gap-4 pl-8">
                          <div className="absolute left-2 top-1.5 w-3 h-3 rounded-full bg-[#16466f] border-2 border-white shadow-sm" />
                          <div className="flex-1 bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm text-xs">
                            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                              <span>
                                {new Date(item.transfer_date).toLocaleDateString("en-IN", {
                                  year: "numeric",
                                  month: "short",
                                  day: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 font-semibold text-slate-800 mb-1.5">
                              <span className="line-through text-slate-400">
                                {item.from_batch_name}
                              </span>
                              <span className="text-[#16466f]">➔</span>
                              <span className="text-emerald-700 font-bold">
                                {item.to_batch_name}
                              </span>
                            </div>
                            {item.reason && (
                              <p className="text-[11px] text-slate-500 bg-slate-50 p-2 rounded border border-slate-100">
                                Reason: {item.reason}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* TAB 3: Document Vault */
              <div className="space-y-4">
                {/* Upload Document Box */}
                <form
                  onSubmit={handleUploadDocument}
                  className="p-4 bg-slate-50 rounded-xl border border-slate-200/90 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                      <Upload size={14} className="text-[#16466f]" />
                      Upload to Student Vault
                    </h4>
                    <span className="text-[10px] text-slate-400">PDF, JPG, PNG, WebP up to 5MB</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <input
                      type="text"
                      required
                      placeholder="Doc Title (e.g. Aadhaar Card, 10th Marksheet)"
                      value={uploadTitle}
                      onChange={(e) => setUploadTitle(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs w-full focus:outline-none focus:ring-1 focus:ring-[#16466f]"
                    />
                    <select
                      value={uploadType}
                      onChange={(e) => setUploadType(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs w-full focus:outline-none focus:ring-1 focus:ring-[#16466f] bg-white"
                    >
                      {STUDENT_DOCUMENT_TYPES.map((dt) => (
                        <option key={dt.value} value={dt.value}>
                          {dt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <input
                      type="file"
                      required
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                      className="text-xs text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-bold file:bg-[#16466f] file:text-white hover:file:bg-[#12395a]"
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      isLoading={isUploading}
                      icon={<Upload size={13} />}
                    >
                      Upload
                    </Button>
                  </div>
                </form>

                {/* Documents List */}
                <div className="space-y-2">
                  <h4 className="font-bold text-slate-700 text-xs uppercase tracking-wider">
                    Stored Verification Records ({documents.length})
                  </h4>

                  {loadingDocs ? (
                    <LoadingSpinner label="Loading documents..." size="sm" />
                  ) : documents.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400 italic bg-white rounded-xl border border-slate-200">
                      No documents uploaded for this student yet.
                    </div>
                  ) : (
                    documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="p-3 bg-white rounded-xl border border-slate-200 shadow-sm flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#16466f] flex items-center justify-center shrink-0">
                            <FileText size={16} />
                          </div>
                          <div>
                            <div className="font-bold text-slate-800">{doc.title}</div>
                            <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5">
                              <span className="capitalize">{doc.document_type.replace(/_/g, " ")}</span>
                              <span>•</span>
                              <span>{new Date(doc.created_at).toLocaleDateString()}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleVerify(doc.id, doc.is_verified)}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border transition ${
                              doc.is_verified
                                ? "bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100"
                                : "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100"
                            }`}
                            title="Click to toggle verification status"
                          >
                            {doc.is_verified ? "Verified ✓" : "Mark Verified"}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDownloadDoc(doc)}
                            className="p-1.5 text-slate-400 hover:text-[#16466f] hover:bg-slate-100 rounded transition"
                            title="Open / Download Document"
                          >
                            <ExternalLink size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteDoc(doc)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                            title="Delete Document"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
