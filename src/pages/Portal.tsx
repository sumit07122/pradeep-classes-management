import React, { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { openExternalUrl } from "../utils/domHelpers";
import { sanitizeSafeUrl } from "../utils/sanitize";
import { getQueryCache, setQueryCache, invalidateQueryCache } from "../utils/queryCache";
import { requireInstituteId } from "../utils/tenantContext";
import {
  validateStudentDocumentFile,
  validateDocumentBinarySignature,
  buildSafeStudentDocumentPath,
  extractSafeStorageObjectPath,
} from "../utils/documentValidation";
import {
  IndianRupee,
  Flame,
  Sparkles,
  GraduationCap,
  HelpCircle,
  Send,
  ArrowLeft,
  Sliders,
  KeyRound,
  Camera,
  AlertTriangle,
  Printer,
  Users,
} from "lucide-react";
import {
  printStudentProgressReportCardPdf,
  printStudentFeeStatementPdf,
} from "../utils/pdfReportGenerator";
import { useAuth } from "../hooks/useAuth";
import { Badge, Button, AlertNotice, Modal } from "../components/common";
import { BentoSkeleton } from "../components/hub";
import { StudentPhotoUploadModal } from "../components/portal/StudentPhotoUploadModal";
import { PortalOverviewTab } from "../components/portal/PortalOverviewTab";
import { PortalHomeworkTab } from "../components/portal/PortalHomeworkTab";
import { PortalAttendanceExamsFeesTab } from "../components/portal/PortalAttendanceExamsFeesTab";
import { PortalExtrasTab } from "../components/portal/PortalExtrasTab";
import { attendanceService } from "../services/attendanceService";
import { feesService } from "../services/feesService";
import { academicsService } from "../services/academicsService";
import { materialsService } from "../services/materialsService";
import { timetableService } from "../services/timetableService";
import { diaryService } from "../services/diaryService";
import { announcementsService } from "../services/announcementsService";
import { settingsService } from "../services/settingsService";
import { PrintableReceiptModal } from "../components/fees";
import { supabase } from "../lib/supabase";
import { getFinanceSettings } from "../utils/roleCapabilities";
import { buildPortalFeeInstructions } from "../utils/portalHubHelpers";
import {
  getRoleSpecification,
  canUseRolePreviewFallback,
  getStudentSettings,
  saveStudentSettings,
  type StudentPortalSettings,
} from "../utils/roleCapabilities";
import type { StudentAttendanceStats, FeeRecord, Announcement } from "../types";
import type { StudentExamResult } from "../types/academics";
import type { StudyMaterial, Homework, StudentDoubt, HomeworkSubmission } from "../types/materials";
import type { TimetableEntry } from "../types/timetable";
import type {
  StudentStreak,
  StudentBadge,
  StudentPointsRecord,
  StudentCertificate,
  ClassSession,
} from "../types/diary";

export type PortalTabId =
  | "overview"
  | "homework"
  | "attendance"
  | "exams"
  | "fees"
  | "materials"
  | "timetable"
  | "gamification"
  | "certificates"
  | "documents"
  | "doubts";

const PORTAL_NAV_TABS: { id: PortalTabId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "homework", label: "Homework" },
  { id: "attendance", label: "Attendance" },
  { id: "exams", label: "Exams" },
  { id: "fees", label: "Fees" },
  { id: "timetable", label: "Timetable" },
  { id: "materials", label: "Materials" },
  { id: "doubts", label: "Doubts" },
  { id: "gamification", label: "Badges" },
  { id: "certificates", label: "Certificates" },
  { id: "documents", label: "Documents" },
];

export interface PortalProps {
  initialTab?: PortalTabId;
}

export const Portal: React.FC<PortalProps> = ({ initialTab = "overview" }) => {
  const { user, impersonation } = useAuth();
  const navigate = useNavigate();
  const hasLoadedOnceRef = useRef(false);
  const requestSeqRef = useRef(0);
  const roleSpec = getRoleSpecification("student");
  const [studentPrefs, setStudentPrefs] = useState<StudentPortalSettings>(() => getStudentSettings());
  const [isStudentSettingsOpen, setIsStudentSettingsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<PortalTabId>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const [studentInfo, setStudentInfo] = useState<{
    id: string;
    full_name: string;
    admission_no: string;
    batch_id: string;
    batch_name: string;
    course_name: string;
    photo_url?: string | null;
    is_profile_locked?: boolean;
    phone?: string;
    parent_name?: string;
  } | null>(null);
  const [linkedWards, setLinkedWards] = useState<
    {
      id: string;
      full_name: string;
      admission_no: string;
      batch_id: string;
      batch_name: string;
      course_name: string;
      photo_url?: string | null;
      is_profile_locked?: boolean;
      phone?: string;
      parent_name?: string;
    }[]
  >([]);
  const [selectedWardId, setSelectedWardId] = useState<string>("");

  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [attendanceStats, setAttendanceStats] = useState<StudentAttendanceStats | null>(null);
  const [recentLogs, setRecentLogs] = useState<
    {
      id: string;
      session_date: string;
      batch_name: string;
      status: string;
      note: string | null;
    }[]
  >([]);

  const [feeRecords, setFeeRecords] = useState<FeeRecord[]>([]);
  const [examResults, setExamResults] = useState<StudentExamResult[]>([]);
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [timetable, setTimetable] = useState<TimetableEntry[]>([]);
  const [classSessions, setClassSessions] = useState<ClassSession[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [gamification, setGamification] = useState<{
    streak: StudentStreak | null;
    badges: StudentBadge[];
    points: StudentPointsRecord[];
    totalPoints: number;
  }>({ streak: null, badges: [], points: [], totalPoints: 0 });
  const [certificates, setCertificates] = useState<StudentCertificate[]>([]);

  // Documents Vault
  const [studentDocs, setStudentDocs] = useState<any[]>([]);
  const [docTitle, setDocTitle] = useState("");
  const [docType, setDocType] = useState("identity_proof");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);

  // Doubt Desk
  const [doubts, setDoubts] = useState<StudentDoubt[]>([]);
  const [doubtSubject, setDoubtSubject] = useState("Physics");
  const [doubtTopic, setDoubtTopic] = useState("");
  const [doubtQuestion, setDoubtQuestion] = useState("");
  const [isSubmittingDoubt, setIsSubmittingDoubt] = useState(false);

  // Homework Submissions
  const [homeworkList, setHomeworkList] = useState<Homework[]>([]);
  const [submissions, setSubmissions] = useState<Record<string, HomeworkSubmission>>({});
  const [activeHwToSubmit, setActiveHwToSubmit] = useState<Homework | null>(null);
  const [hwSubmissionText, setHwSubmissionText] = useState("");
  const [isSubmittingHw, setIsSubmittingHw] = useState(false);

  const [portalNotice, setPortalNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<any | null>(null);
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [instituteInfo, setInstituteInfo] = useState<{ name: string; phone?: string | null }>({
    name: "Pradeep Classes",
    phone: "+91 81261 80408",
  });
  const [loading, setLoading] = useState(true);

  const handleSaveStudentPrefs = (e: React.FormEvent) => {
    e.preventDefault();
    saveStudentSettings(studentPrefs);
    setPortalNotice({
      type: "success",
      message: "Student portal preferences saved.",
    });
    setIsStudentSettingsOpen(false);
  };

  const openTab = (tab: PortalTabId) => {
    setActiveTab(tab);
    const pathMap: Record<PortalTabId, string> = {
      overview: "/portal",
      homework: "/portal/homework",
      attendance: "/portal/attendance",
      exams: "/portal/exams",
      fees: "/portal/fees",
      materials: "/portal/materials",
      timetable: "/portal/timetable",
      gamification: "/portal/badges",
      certificates: "/portal/certificates",
      documents: "/portal/documents",
      doubts: "/portal/doubts",
    };
    navigate(pathMap[tab]);
  };

  const loadPortalData = async (forceRefresh = false, explicitWardId?: string) => {
    const reqId = ++requestSeqRef.current;
    if (!supabase || !user) {
      setLoading(false);
      return;
    }

    const activeWardId = explicitWardId ?? selectedWardId;
    const modeTag = impersonation?.isActive ? "preview" : "direct";
    const cacheKey = `portal:${user.id}:${user.role}:${modeTag}:${activeWardId || "primary"}`;
    if (!forceRefresh) {
      const cached = getQueryCache<any>(cacheKey);
      if (cached?.data) {
        const d = cached.data;
        setStudentInfo(d.studentInfo);
        if (d.linkedWards) setLinkedWards(d.linkedWards);
        setAttendanceStats(d.attendanceStats);
        setRecentLogs(d.recentLogs);
        setFeeRecords(d.feeRecords);
        setExamResults(d.examResults);
        setMaterials(d.materials);
        setTimetable(d.timetable);
        setClassSessions(d.classSessions);
        setAnnouncements(d.announcements);
        setGamification(d.gamification);
        setCertificates(d.certificates);
        setStudentDocs(d.studentDocs);
        setDoubts(d.doubts);
        setHomeworkList(d.homeworkList);
        setSubmissions(d.submissions);
        if (d.instituteInfo) setInstituteInfo(d.instituteInfo);
        hasLoadedOnceRef.current = true;
        setLoading(false);
        if (cached.isFresh) return;
      }
    }

    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    setLoadError(null);
    try {
      const studentSelect =
        "id, full_name, admission_no, batch_id, photo_url, is_profile_locked, phone, parent_name, batches(name, course_name)";

      let wardCandidates: any[] = [];
      const { data: directStudent, error: studentErr } = await supabase
        .from("students")
        .select(studentSelect)
        .eq("profile_id", user.id)
        .maybeSingle();

      if (studentErr) throw studentErr;
      if (directStudent) {
        wardCandidates.push(directStudent);
      }

      // Check parent_students links for Parent multi-ward access
      const { data: parentLinks } = await supabase
        .from("parent_students")
        .select(`student_id, students(${studentSelect})`)
        .eq("parent_profile_id", user.id);

      if (Array.isArray(parentLinks)) {
        parentLinks.forEach((link: any) => {
          const st = Array.isArray(link.students) ? link.students[0] : link.students;
          if (st && !wardCandidates.some((w) => w.id === st.id)) {
            wardCandidates.push(st);
          }
        });
      }

      // Fallback to active students ONLY during Owner/Admin synthetic Role Switcher preview
      if (wardCandidates.length === 0 && canUseRolePreviewFallback(impersonation)) {
        const { data: fallbackStudents } = await supabase
          .from("students")
          .select(studentSelect)
          .eq("status", "active")
          .order("created_at", { ascending: true })
          .limit(3);
        if (Array.isArray(fallbackStudents) && fallbackStudents.length > 0) {
          wardCandidates = fallbackStudents;
        }
      }

      if (reqId !== requestSeqRef.current) return;

      const normalizedWards = wardCandidates.map((w: any) => ({
        id: w.id,
        full_name: w.full_name,
        admission_no: w.admission_no,
        batch_id: w.batch_id,
        batch_name: (w.batches as any)?.name || "Assigned Batch",
        course_name: (w.batches as any)?.course_name || "Enrolled Course",
        photo_url: w.photo_url || null,
        is_profile_locked: Boolean(w.is_profile_locked),
        phone: w.phone,
        parent_name: w.parent_name || undefined,
      }));
      setLinkedWards(normalizedWards);

      const targetStudent =
        (activeWardId && wardCandidates.find((w) => w.id === activeWardId)) ||
        wardCandidates[0] ||
        null;
      const targetStudentId = targetStudent?.id;

      if (!targetStudentId || !targetStudent) {
        setStudentInfo(null);
        setLoading(false);
        return;
      }

      if (selectedWardId !== targetStudentId) {
        setSelectedWardId(targetStudentId);
      }

      const nextStudentInfo = {
        id: targetStudentId,
        full_name: targetStudent.full_name,
        admission_no: targetStudent.admission_no,
        batch_id: targetStudent.batch_id,
        batch_name: (targetStudent.batches as any)?.name || "Assigned Batch",
        course_name: (targetStudent.batches as any)?.course_name || "Enrolled Course",
        photo_url: targetStudent.photo_url || null,
        is_profile_locked: Boolean(targetStudent.is_profile_locked),
        phone: targetStudent.phone,
        parent_name: targetStudent.parent_name || undefined,
      };
      setStudentInfo(nextStudentInfo);

      const [
        statsRes,
        logsRes,
        feesRes,
        examsRes,
        matRes,
        timeRes,
        sessionsRes,
        annRes,
        gamifyRes,
        certRes,
        docsRes,
        doubtsRes,
        hwRes,
        subsRes,
        sRes,
      ] = await Promise.all([
        attendanceService.getStudentAttendanceSummary(targetStudentId).catch(() => null),
        attendanceService.getStudentRecentAttendance(targetStudentId, 10).catch(() => []),
        feesService.getStudentFeeRecords(targetStudentId).catch(() => []),
        academicsService.getStudentExamResults(targetStudentId).catch(() => []),
        materialsService.getStudyMaterials(targetStudent.batch_id).catch(() => ({ data: [] })),
        timetableService.getTimetable(targetStudent.batch_id).catch(() => ({ data: [] })),
        diaryService.getClassSessions(targetStudent.batch_id).catch(() => ({ data: [] })),
        announcementsService.getAnnouncements(targetStudent.batch_id).catch(() => ({ data: [] })),
        diaryService.getStudentGamification(targetStudentId).catch(() => ({
          streak: null,
          badges: [],
          points: [],
          totalPoints: 0,
        })),
        diaryService.getStudentCertificates(targetStudentId).catch(() => []),
        supabase
          .from("student_documents")
          .select("*")
          .eq("student_id", targetStudentId)
          .order("created_at", { ascending: false }),
        materialsService.getStudentDoubts(targetStudentId).catch(() => ({ data: [] })),
        materialsService.getHomework(targetStudent.batch_id).catch(() => ({ data: [] })),
        materialsService.getHomeworkSubmissions(undefined, targetStudentId).catch(() => ({ data: [] })),
        settingsService.getInstituteSettings().catch(() => null),
      ]);

      if (reqId !== requestSeqRef.current) return;
      if (statsRes) setAttendanceStats(statsRes);
      setRecentLogs(logsRes);
      setFeeRecords(feesRes);
      setExamResults(examsRes);
      setMaterials(matRes.data);
      setTimetable(timeRes.data);
      setClassSessions(sessionsRes.data || []);
      setAnnouncements(annRes.data || []);
      setGamification(gamifyRes);
      setCertificates(certRes);
      setStudentDocs(docsRes?.data || []);
      setDoubts(doubtsRes.data || []);
      setHomeworkList(hwRes.data || []);

      const nextInstituteInfo = sRes?.data
        ? {
            name: sRes.data.institute_name || "Pradeep Classes",
            phone: sRes.data.phone || "+91 81261 80408",
          }
        : instituteInfo;
      if (sRes?.data) {
        setInstituteInfo(nextInstituteInfo);
      }

      const subMap: Record<string, HomeworkSubmission> = {};
      (subsRes.data || []).forEach((s) => {
        subMap[s.homework_id] = s;
      });
      setSubmissions(subMap);

      setQueryCache(cacheKey, {
        studentInfo: nextStudentInfo,
        linkedWards: normalizedWards,
        instituteInfo: nextInstituteInfo,
        attendanceStats: statsRes,
        recentLogs: logsRes,
        feeRecords: feesRes,
        examResults: examsRes,
        materials: matRes.data,
        timetable: timeRes.data,
        classSessions: sessionsRes.data || [],
        announcements: annRes.data || [],
        gamification: gamifyRes,
        certificates: certRes,
        studentDocs: docsRes?.data || [],
        doubts: doubtsRes.data || [],
        homeworkList: hwRes.data || [],
        submissions: subMap,
      });
    } catch (err: any) {
      if (reqId !== requestSeqRef.current) return;
      console.error("Error loading student portal data:", err);
      setLoadError(err?.message || "Failed to load your student portal data. Please retry.");
    } finally {
      if (reqId === requestSeqRef.current) {
        hasLoadedOnceRef.current = true;
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadPortalData();
  }, [user?.id, user?.role, impersonation?.isActive]);

  useEffect(() => {
    const onRefresh = () => {
      loadPortalData(true);
    };
    window.addEventListener("pc:refresh", onRefresh);
    return () => window.removeEventListener("pc:refresh", onRefresh);
  }, [user?.id, user?.role, impersonation?.isActive]);

  const handleUploadStudentDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentInfo || !docFile || !docTitle.trim() || !supabase) return;

    const validation = validateStudentDocumentFile(docFile);
    if (!validation.valid || !validation.extension) {
      setPortalNotice({ type: "error", message: validation.error || "Invalid document file." });
      return;
    }

    const sigValidation = await validateDocumentBinarySignature(docFile, validation.extension);
    if (!sigValidation.valid) {
      setPortalNotice({ type: "error", message: sigValidation.error || "Document binary signature check failed." });
      return;
    }

    setIsUploadingDoc(true);
    setPortalNotice(null);
    try {
      const filePath = buildSafeStudentDocumentPath(studentInfo.id, validation.extension);

      const { error: upErr } = await supabase.storage
        .from("student-documents")
        .upload(filePath, docFile, { contentType: docFile.type || undefined, upsert: false });

      if (upErr) throw upErr;

      const instituteId = await requireInstituteId(supabase, {
        explicitInstituteId: user?.institute_id,
      });

      const { error: insErr } = await supabase.from("student_documents").insert({
        institute_id: instituteId,
        student_id: studentInfo.id,
        document_type: docType,
        title: docTitle.trim(),
        file_url: filePath,
        is_verified: false,
      });

      if (insErr) {
        await supabase.storage.from("student-documents").remove([filePath]).catch(() => {});
        throw insErr;
      }

      setDocTitle("");
      setDocFile(null);
      setPortalNotice({ type: "success", message: "Document uploaded securely to your private vault." });

      const { data: updatedDocs } = await supabase
        .from("student_documents")
        .select("*")
        .eq("student_id", studentInfo.id)
        .order("created_at", { ascending: false });
      setStudentDocs(updatedDocs || []);
      if (user?.id) invalidateQueryCache(`portal:${user.id}`);
    } catch (err: any) {
      setPortalNotice({ type: "error", message: err.message || "Failed to upload document" });
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handleDownloadStudentDoc = async (doc: any) => {
    if (!supabase || !studentInfo) return;
    try {
      const pathCheck = extractSafeStorageObjectPath("student-documents", doc.file_url, {
        studentId: studentInfo.id,
        instituteId: user?.institute_id,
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
      setPortalNotice({
        type: "error",
        message: "Failed to access document: " + (err?.message || "Unknown error"),
      });
    }
  };

  const handleCreateDoubt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentInfo || !doubtQuestion.trim()) return;

    setIsSubmittingDoubt(true);
    setPortalNotice(null);
    try {
      const res = await materialsService.createStudentDoubt({
        student_id: studentInfo.id,
        batch_id: studentInfo.batch_id,
        subject: doubtSubject,
        topic: doubtTopic.trim() || undefined,
        question: doubtQuestion.trim(),
      });

      if (res.error) throw new Error(res.error);

      setDoubtQuestion("");
      setDoubtTopic("");
      setPortalNotice({
        type: "success",
        message: "Doubt submitted to faculty. You will see their answer here.",
      });

      const dRes = await materialsService.getStudentDoubts(studentInfo.id);
      setDoubts(dRes.data || []);
      if (user?.id) invalidateQueryCache(`portal:${user.id}`);
    } catch (err: any) {
      setPortalNotice({ type: "error", message: err.message || "Failed to submit doubt" });
    } finally {
      setIsSubmittingDoubt(false);
    }
  };

  const handleSubmitHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentInfo || !activeHwToSubmit || !hwSubmissionText.trim()) return;

    setIsSubmittingHw(true);
    setPortalNotice(null);
    try {
      const res = await materialsService.submitHomework({
        homework_id: activeHwToSubmit.id,
        student_id: studentInfo.id,
        submission_text: hwSubmissionText.trim(),
      });

      if (res.error) throw new Error(res.error);

      setPortalNotice({ type: "success", message: "Homework solution submitted successfully!" });
      setActiveHwToSubmit(null);
      setHwSubmissionText("");

      const subsRes = await materialsService.getHomeworkSubmissions(undefined, studentInfo.id);
      const subMap: Record<string, HomeworkSubmission> = {};
      (subsRes.data || []).forEach((s) => {
        subMap[s.homework_id] = s;
      });
      setSubmissions(subMap);
      if (user?.id) invalidateQueryCache(`portal:${user.id}`);
    } catch (err: any) {
      setPortalNotice({ type: "error", message: err.message || "Failed to submit homework" });
    } finally {
      setIsSubmittingHw(false);
    }
  };

  const displayName = studentInfo?.full_name || user?.full_name || "Student";
  const admissionNo = studentInfo?.admission_no || "PC-2026-0001";
  const batchName = studentInfo?.batch_name || "Assigned Batch";

  const totalSessions = attendanceStats?.total_sessions ?? 0;
  const attendedSessions = attendanceStats?.attended_sessions ?? 0;
  const attendanceRate = attendanceStats?.percentage ?? 100;
  const isDefaulter = attendanceStats?.is_defaulter ?? false;

  const currentDayName = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ][new Date().getDay()];

  const todayClasses = timetable
    .filter((t) => t.day_of_week.toLowerCase() === currentDayName.toLowerCase())
    .sort((a, b) => a.start_time.localeCompare(b.start_time));

  const totalFeeBilled = feeRecords.reduce(
    (acc, r) => acc + Math.max(0, Number(r.amount || 0) - Number(r.discount_amount || 0)),
    0
  );
  const totalFeePaid = feeRecords.reduce((acc, r) => acc + Number(r.paid_amount || 0), 0);
  const totalFeeDue = feeRecords.reduce(
    (acc, r) => acc + Math.max(0, Number(r.balance_due || 0)),
    0
  );

  const handleOpenReceipt = (rec: FeeRecord) => {
    setActiveReceipt({
      receipt_no: rec.receipt_no || "REC-2026-0000",
      student_name: studentInfo?.full_name || "Student",
      admission_no: studentInfo?.admission_no || "PC-2026-XXXX",
      batch_name: studentInfo?.batch_name || "Batch",
      title: rec.title,
      amount_paid: rec.paid_amount,
      total_amount: rec.amount,
      balance_due: rec.balance_due,
      payment_mode: rec.payment_mode || "UPI",
      transaction_ref: rec.transaction_ref,
      payment_date: rec.paid_date || new Date().toISOString(),
      notes: rec.notes,
    });
  };

  const handleDownloadReportCardPdf = () => {
    if (!studentInfo) return;
    printStudentProgressReportCardPdf({
      studentName: studentInfo.full_name,
      admissionNo: studentInfo.admission_no,
      batchName: studentInfo.batch_name,
      courseName: studentInfo.course_name,
      parentName: studentInfo.parent_name,
      attendanceRate,
      attendedSessions,
      totalSessions,
      examResults,
      instituteName: instituteInfo.name,
      institutePhone: instituteInfo.phone || undefined,
    });
  };

  const handleDownloadFeeStatementPdf = () => {
    if (!studentInfo) return;
    printStudentFeeStatementPdf({
      studentName: studentInfo.full_name,
      admissionNo: studentInfo.admission_no,
      batchName: studentInfo.batch_name,
      parentName: studentInfo.parent_name,
      phone: studentInfo.phone,
      feeRecords,
      totalBilled: totalFeeBilled,
      totalPaid: totalFeePaid,
      totalDue: totalFeeDue,
      instituteName: instituteInfo.name,
      institutePhone: instituteInfo.phone || undefined,
    });
  };

  if (loading) {
    return <BentoSkeleton />;
  }

  if (loadError) {
    return (
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-rose-200 dark:border-rose-800/70 p-8 text-center max-w-lg mx-auto shadow-sm my-8 space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
          <AlertTriangle size={24} />
        </div>
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
          Unable to load student portal
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">{loadError}</p>
        <Button variant="primary" size="sm" onClick={() => loadPortalData(true)}>
          Retry Loading
        </Button>
      </div>
    );
  }

  if (!studentInfo) {
    return (
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-10 sm:p-12 text-center max-w-lg mx-auto shadow-sm my-8">
        <div className="w-16 h-16 bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-amber-200 dark:border-amber-800">
          <GraduationCap size={32} />
        </div>
        <h2 className="text-xl font-extrabold text-slate-800 dark:text-slate-100">
          Student Account Not Linked
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
          Your portal login account ({user?.full_name || "Student"}) is not yet linked to an active student admission record.
        </p>
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-2">
          Please contact Pradeep Classes administration to connect your student admission number with this account.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            to="/settings"
            className="px-4 py-2 bg-[#102f50] text-white text-xs font-bold rounded-lg hover:bg-[#16466f] transition"
          >
            View Account Settings
          </Link>
        </div>
      </div>
    );
  }

  const currentMonthShort = new Intl.DateTimeFormat("en-US", { month: "short" }).format(
    new Date()
  );
  const absentSessions = Math.max(0, totalSessions - attendedSessions);
  const latestAttendanceStatus = recentLogs[0]?.status
    ? recentLogs[0].status.toUpperCase()
    : totalSessions > 0
    ? "TRACKED"
    : "NOT MARKED";
  const latestPaidReceipt = feeRecords.find((r) => r.paid_amount > 0) || null;
  const financePrefs = getFinanceSettings();
  const upiId = financePrefs.instituteUpiId || "pradeepclasses@upi";
  const upiDeepLink = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
    instituteInfo.name || "Pradeep Classes"
  )}&am=${Math.max(1, totalFeeDue)}&cu=INR&tn=${encodeURIComponent(`Fee ${admissionNo}`)}`;
  const hourNow = new Date().getHours();
  const timeGreeting =
    hourNow < 12 ? "Good Morning" : hourNow < 17 ? "Good Afternoon" : "Good Evening";
  const pendingHomeworkCount = homeworkList.filter((hw) => !submissions[hw.id]).length;
  const feeInstruction = buildPortalFeeInstructions({
    totalDue: totalFeeDue,
    instituteName: instituteInfo.name,
    institutePhone: instituteInfo.phone,
  });

  return (
    <div className="space-y-4 max-w-7xl mx-auto max-w-full [overflow-x:clip]">
      {/* Dynamic Greeting + Live Status Chips + Role Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope'] tracking-tight">
              {timeGreeting}, {displayName.split(" ")[0]}
            </h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-indigo-50 text-indigo-800 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800">
              {roleSpec.shortBadge}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {currentDayName} • {todayClasses.length}{" "}
            {todayClasses.length === 1 ? "class" : "classes"} today • Adm #{studentInfo.admission_no}
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {studentPrefs.homeworkReminderBanner && pendingHomeworkCount > 0 && (
            <button
              type="button"
              onClick={() => openTab("homework")}
              className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-300 text-[11px] font-bold hover:bg-amber-100 transition cursor-pointer"
            >
              {pendingHomeworkCount} Homework Due
            </button>
          )}
          <span
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border tabular-nums ${
              totalFeeDue > 0
                ? "bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-950/60 dark:border-rose-800 dark:text-rose-300"
                : "bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300"
            }`}
          >
            {totalFeeDue > 0 ? `Due ₹${totalFeeDue.toLocaleString("en-IN")}` : "Fees Cleared"}
          </span>
        </div>
      </div>

      {/* Profile Chip + Quick Student Actions */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => openTab("overview")}
            className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-xl bg-white dark:bg-slate-900 border border-emerald-400 dark:border-emerald-600 shadow-sm shrink-0 cursor-pointer"
          >
            <span className="w-6 h-6 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[10px] font-extrabold text-[#16466f] dark:text-blue-300">
              {studentInfo.photo_url && sanitizeSafeUrl(studentInfo.photo_url) !== "#" ? (
                <img
                  src={sanitizeSafeUrl(studentInfo.photo_url)}
                  alt={displayName}
                  width={24}
                  height={24}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                displayName
                  .split(" ")
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join("")
                  .toUpperCase()
              )}
            </span>
            <span className="text-[11px] font-extrabold text-slate-800 dark:text-slate-100 tracking-tight">
              {displayName}
            </span>
          </button>

          {gamification.streak && gamification.streak.current_attendance_streak > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-300 text-[11px] font-bold shrink-0">
              <Flame size={13} className="text-amber-500" />
              {gamification.streak.current_attendance_streak}d Streak
            </span>
          )}

          <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300 text-[11px] font-bold shrink-0 tabular-nums">
            <Sparkles size={13} />
            {gamification.totalPoints} Pts
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {!studentInfo.is_profile_locked && (
            <button
              type="button"
              onClick={() => setIsPhotoModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:border-blue-300 transition cursor-pointer"
            >
              <Camera size={13} className="text-blue-600 dark:text-blue-400" />
              <span>ID Photo</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsPayModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm transition cursor-pointer"
          >
            <IndianRupee size={13} />
            <span>Pay Fee</span>
          </button>
          <button
            type="button"
            onClick={() => openTab("doubts")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:border-blue-300 transition cursor-pointer"
          >
            <HelpCircle size={13} className="text-teal-600 dark:text-teal-400" />
            <span>Ask Doubt</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadReportCardPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:border-blue-300 transition cursor-pointer"
          >
            <Printer size={13} className="text-[#16466f] dark:text-blue-400" />
            <span>Report Card PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setIsStudentSettingsOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
              isStudentSettingsOpen
                ? "bg-[#102f50] text-white border-[#102f50] dark:bg-blue-600 dark:border-blue-500"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-300"
            }`}
          >
            <Sliders size={13} />
            <span>Portal Settings</span>
          </button>
        </div>
      </div>

      {/* Parent Multi-Ward Switcher Bar (when multiple wards are linked or in Parent view) */}
      {linkedWards.length > 1 && (
        <div className="bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/80 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold text-indigo-950 dark:text-indigo-200">
            <Users size={15} className="text-indigo-600 dark:text-indigo-400" />
            <span>Parent Ward Switcher ({linkedWards.length} Linked Students):</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {linkedWards.map((ward) => {
              const isSelected = ward.id === studentInfo.id;
              return (
                <button
                  key={ward.id}
                  type="button"
                  onClick={() => {
                    if (!isSelected) {
                      setSelectedWardId(ward.id);
                      loadPortalData(false, ward.id);
                    }
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    isSelected
                      ? "bg-[#102f50] dark:bg-blue-600 text-white shadow-sm"
                      : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100/70"
                  }`}
                >
                  {ward.full_name} ({ward.batch_name})
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Horizontal Portal Module Tab Switcher */}
      <nav
        aria-label="Student portal modules"
        className="flex items-center gap-1.5 overflow-x-auto max-w-full no-scrollbar pb-1"
      >
        {PORTAL_NAV_TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => openTab(t.id)}
              className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                active
                  ? "bg-[#102f50] dark:bg-blue-600 text-white shadow-sm"
                  : "bg-white dark:bg-[#111c2e] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-[#16466f]/40"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </nav>

      {/* Collapsible Student Portal Settings Desk */}
      {isStudentSettingsOpen && (
        <form
          onSubmit={handleSaveStudentPrefs}
          className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#16466f] dark:text-blue-400">
                {roleSpec.displayTitle} • Personal Preferences
              </div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                Student Portal Settings Desk
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Configure alert banners, notification preferences, default portal tab, and ID card photo.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!studentInfo.is_profile_locked && (
                <button
                  type="button"
                  onClick={() => setIsPhotoModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 transition cursor-pointer"
                >
                  <Camera size={13} />
                  <span>Update ID Card Photo</span>
                </button>
              )}
              <Link
                to="/settings"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 transition"
              >
                <KeyRound size={13} />
                <span>Change Password</span>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
              <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Default Portal Start View
              </label>
              <select
                value={studentPrefs.defaultPortalLandingTab}
                onChange={(e) =>
                  setStudentPrefs({
                    ...studentPrefs,
                    defaultPortalLandingTab: e.target.value as StudentPortalSettings["defaultPortalLandingTab"],
                  })
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100"
              >
                <option value="overview">Portal Overview Hub</option>
                <option value="homework">Homework &amp; Assignments</option>
                <option value="attendance">Attendance Calendar</option>
                <option value="exams">Exams &amp; Report Cards</option>
                <option value="fees">Fee Dues &amp; Receipts</option>
              </select>
            </div>

            <label className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800 flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={studentPrefs.parentWhatsAppAlerts}
                onChange={(e) =>
                  setStudentPrefs({ ...studentPrefs, parentWhatsAppAlerts: e.target.checked })
                }
                className="mt-0.5 rounded border-slate-300 text-[#16466f]"
              />
              <div>
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  SMS &amp; WhatsApp Alerts
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Receive daily attendance &amp; fee confirmation alerts on registered mobile number
                </div>
              </div>
            </label>

            <label className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800 flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={studentPrefs.homeworkReminderBanner}
                onChange={(e) =>
                  setStudentPrefs({ ...studentPrefs, homeworkReminderBanner: e.target.checked })
                }
                className="mt-0.5 rounded border-slate-300 text-[#16466f]"
              />
              <div>
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  Homework Due Banner
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Highlight pending homework badge at the top of the student portal
                </div>
              </div>
            </label>

            <label className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800 flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={studentPrefs.examScorecardAlerts}
                onChange={(e) =>
                  setStudentPrefs({ ...studentPrefs, examScorecardAlerts: e.target.checked })
                }
                className="mt-0.5 rounded border-slate-300 text-[#16466f]"
              />
              <div>
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  Weekly Test Score Alerts
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Show instant scorecard &amp; batch rank alert when new marks are published
                </div>
              </div>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsStudentSettingsOpen(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-[#102f50] hover:bg-[#16466f] text-white text-xs font-extrabold shadow-sm transition cursor-pointer"
            >
              Save Portal Preferences
            </button>
          </div>
        </form>
      )}

      {/* Back Bar when drilled into a module */}
      {activeTab !== "overview" && (
        <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2.5 shadow-sm flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => openTab("overview")}
            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#16466f] dark:text-blue-400 hover:underline transition cursor-pointer"
          >
            <ArrowLeft size={15} />
            <span>Back to Portal Home</span>
          </button>
          <Badge variant="blue" size="sm">
            {activeTab.toUpperCase()}
          </Badge>
        </div>
      )}

      {portalNotice && (
        <AlertNotice
          type={portalNotice.type}
          message={portalNotice.message}
          onDismiss={() => setPortalNotice(null)}
        />
      )}

      {/* Active Tab View */}
      {activeTab === "overview" && (
        <PortalOverviewTab
          studentInfo={studentInfo}
          displayName={displayName}
          admissionNo={admissionNo}
          batchName={batchName}
          currentDayName={currentDayName}
          currentMonthShort={currentMonthShort}
          todayClasses={todayClasses}
          timetable={timetable}
          attendedSessions={attendedSessions}
          absentSessions={absentSessions}
          attendanceRate={attendanceRate}
          latestAttendanceStatus={latestAttendanceStatus}
          totalFeeBilled={totalFeeBilled}
          totalFeePaid={totalFeePaid}
          totalFeeDue={totalFeeDue}
          latestPaidReceipt={latestPaidReceipt}
          homeworkList={homeworkList}
          submissions={submissions}
          materials={materials}
          examResults={examResults}
          certificates={certificates}
          doubts={doubts}
          studentDocsCount={studentDocs.length}
          announcements={announcements}
          classSessions={classSessions}
          onOpenTab={openTab}
          onNavigatePath={(path) => navigate(path)}
          onOpenPhotoModal={() => setIsPhotoModalOpen(true)}
          onOpenPayModal={() => setIsPayModalOpen(true)}
          onOpenReceipt={handleOpenReceipt}
        />
      )}

      {activeTab === "homework" && (
        <PortalHomeworkTab
          homeworkList={homeworkList}
          submissions={submissions}
          classSessions={classSessions}
          onStartSubmission={(hw) => {
            setActiveHwToSubmit(hw);
            setHwSubmissionText("");
          }}
        />
      )}

      {(activeTab === "attendance" || activeTab === "exams" || activeTab === "fees") && (
        <PortalAttendanceExamsFeesTab
          activeTab={activeTab}
          attendanceRate={attendanceRate}
          attendedSessions={attendedSessions}
          totalSessions={totalSessions}
          isDefaulter={isDefaulter}
          recentLogs={recentLogs}
          examResults={examResults}
          feeRecords={feeRecords}
          totalFeeBilled={totalFeeBilled}
          totalFeePaid={totalFeePaid}
          totalFeeDue={totalFeeDue}
          onOpenReceipt={handleOpenReceipt}
          onDownloadReportCardPdf={handleDownloadReportCardPdf}
          onDownloadFeeStatementPdf={handleDownloadFeeStatementPdf}
        />
      )}

      {(activeTab === "materials" ||
        activeTab === "timetable" ||
        activeTab === "gamification" ||
        activeTab === "certificates" ||
        activeTab === "documents" ||
        activeTab === "doubts") && (
        <PortalExtrasTab
          activeTab={activeTab}
          batchName={batchName}
          materials={materials}
          timetable={timetable}
          gamification={gamification}
          certificates={certificates}
          studentDocs={studentDocs}
          docTitle={docTitle}
          docType={docType}
          isUploadingDoc={isUploadingDoc}
          onChangeDocTitle={setDocTitle}
          onChangeDocType={setDocType}
          onSelectDocFile={setDocFile}
          onUploadDoc={handleUploadStudentDoc}
          onDownloadDoc={handleDownloadStudentDoc}
          doubts={doubts}
          doubtSubject={doubtSubject}
          doubtTopic={doubtTopic}
          doubtQuestion={doubtQuestion}
          isSubmittingDoubt={isSubmittingDoubt}
          onChangeDoubtSubject={setDoubtSubject}
          onChangeDoubtTopic={setDoubtTopic}
          onChangeDoubtQuestion={setDoubtQuestion}
          onCreateDoubt={handleCreateDoubt}
        />
      )}

      {/* Homework Submission Modal */}
      {activeHwToSubmit && (
        <Modal
          isOpen={!!activeHwToSubmit}
          onClose={() => setActiveHwToSubmit(null)}
          title={`Submit Homework: ${activeHwToSubmit.title}`}
          subtitle={`Subject: ${activeHwToSubmit.subject || "General"} • Due Date: ${activeHwToSubmit.due_date}`}
        >
          <form onSubmit={handleSubmitHomework} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Your Solution / Explanations / Notes *
              </label>
              <textarea
                required
                rows={5}
                placeholder="Type your homework answers, key steps, or reference links here..."
                value={hwSubmissionText}
                onChange={(e) => setHwSubmissionText(e.target.value)}
                className="w-full text-xs p-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#16466f]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setActiveHwToSubmit(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isSubmittingHw}
                icon={<Send size={13} />}
              >
                Submit Assignment
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Fee Due & Payment Instructions Modal */}
      {isPayModalOpen && (
        <Modal
          isOpen={isPayModalOpen}
          onClose={() => setIsPayModalOpen(false)}
          title="Fee Due & Payment Instructions"
          subtitle={`${displayName} • Admission ID: ${admissionNo}`}
        >
          <div className="space-y-4">
            <div
              className={`p-4 rounded-xl border ${
                feeInstruction.hasDue
                  ? "bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-100"
                  : "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100"
              }`}
            >
              <div className="text-sm font-extrabold">{feeInstruction.headline}</div>
              <p className="text-xs mt-1.5 leading-relaxed opacity-90">
                {feeInstruction.instructionText}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs tabular-nums">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Total Fee</div>
                <div className="font-extrabold text-slate-900 dark:text-slate-100 mt-0.5">
                  ₹{totalFeeBilled.toLocaleString("en-IN")}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Paid</div>
                <div className="font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  ₹{totalFeePaid.toLocaleString("en-IN")}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Balance Due</div>
                <div className="font-extrabold text-rose-600 dark:text-rose-400 mt-0.5">
                  ₹{totalFeeDue.toLocaleString("en-IN")}
                </div>
              </div>
            </div>

            {feeInstruction.hasDue && (
              <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-extrabold text-[#102f50] dark:text-blue-200">
                    Direct Institute UPI ID
                  </div>
                  <div className="font-mono font-bold text-blue-700 dark:text-blue-300 mt-0.5">
                    {upiId}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
                        navigator.clipboard.writeText(upiId).catch(() => {});
                        setPortalNotice({ type: "success", message: `Copied UPI ID: ${upiId}` });
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-700 bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 font-bold hover:bg-blue-50 transition"
                  >
                    Copy UPI
                  </button>
                  <a
                    href={upiDeepLink}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold transition"
                  >
                    Pay ₹{totalFeeDue.toLocaleString("en-IN")} via UPI
                  </a>
                  <a
                    href={`https://wa.me/918126180408?text=${encodeURIComponent(
                      `Hello Pradeep Classes, I have paid ₹${totalFeeDue.toLocaleString(
                        "en-IN"
                      )} via UPI (${upiId}) for ${displayName} (${admissionNo}). Please verify & issue my receipt.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold hover:bg-emerald-100 transition"
                  >
                    Send Proof on WhatsApp
                  </a>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setIsPayModalOpen(false)}
              >
                Close
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => {
                  setIsPayModalOpen(false);
                  openTab("fees");
                }}
              >
                View Full Fee Ledger
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Printable Receipt Modal */}
      {activeReceipt && (
        <PrintableReceiptModal
          isOpen={!!activeReceipt}
          onClose={() => setActiveReceipt(null)}
          receipt={activeReceipt}
        />
      )}

      {/* Student Passport Photo Upload & Lock Modal */}
      {isPhotoModalOpen && studentInfo && (
        <StudentPhotoUploadModal
          isOpen={isPhotoModalOpen}
          onClose={() => setIsPhotoModalOpen(false)}
          studentId={studentInfo.id}
          studentName={displayName}
          admissionNo={admissionNo}
          onSuccess={(photoUrl) => {
            setStudentInfo((prev) =>
              prev ? { ...prev, photo_url: photoUrl, is_profile_locked: true } : null
            );
            setPortalNotice({
              type: "success",
              message: "Passport photo uploaded successfully and identity profile is permanently locked.",
            });
          }}
        />
      )}
    </div>
  );
};
