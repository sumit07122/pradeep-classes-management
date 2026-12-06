import React, { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { openExternalUrl } from "../utils/domHelpers";
import { sanitizeSafeUrl } from "../utils/sanitize";
import { getQueryCache, setQueryCache } from "../utils/queryCache";
import {
  ClipboardCheck,
  IndianRupee,
  Award,
  AlertCircle,
  CheckCircle2,
  Download,
  FolderDown,
  Clock,
  Printer,
  Flame,
  Trophy,
  FileCheck2,
  Sparkles,
  GraduationCap,
  Bell,
  BookCheck,
  FileText,
  HelpCircle,
  Send,
  Upload,
  ExternalLink,
  ArrowLeft,
  BookOpen,
  Receipt,
  CreditCard,
  Sliders,
  KeyRound,
  Camera,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { StatCard, Badge, Button, AlertNotice, Modal } from "../components/common";
import {
  WaveHeroCard,
  MiniDonutRing,
  DualKpiRow,
  RemarkStrip,
  LauncherSectionCard,
  BentoSkeleton,
} from "../components/hub";
import { StudentPhotoUploadModal } from "../components/portal/StudentPhotoUploadModal";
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
import { buildPortalFeeInstructions } from "../utils/portalHubHelpers";
import {
  getRoleSpecification,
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

export interface PortalProps {
  initialTab?: PortalTabId;
}

export const Portal: React.FC<PortalProps> = ({ initialTab = "overview" }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const hasLoadedOnceRef = useRef(false);
  const roleSpec = getRoleSpecification("student");
  const [studentPrefs, setStudentPrefs] = useState<StudentPortalSettings>(() => getStudentSettings());
  const [isStudentSettingsOpen, setIsStudentSettingsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<PortalTabId>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleSaveStudentPrefs = (e: React.FormEvent) => {
    e.preventDefault();
    saveStudentSettings(studentPrefs);
    setPortalNotice({
      type: "success",
      message: "Student & Parent portal preferences saved.",
    });
    setIsStudentSettingsOpen(false);
  };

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
  } | null>(null);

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
  const [activeReceipt, setActiveReceipt] = useState<any | null>(null);
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [instituteInfo, setInstituteInfo] = useState<{ name: string; phone?: string | null }>({
    name: "Pradeep Classes",
    phone: "+91 81261 80408",
  });
  const [loading, setLoading] = useState(true);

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

  useEffect(() => {
    loadPortalData();
  }, [user]);

  useEffect(() => {
    const onRefresh = () => {
      loadPortalData(true);
    };
    window.addEventListener("pc:refresh", onRefresh);
    return () => window.removeEventListener("pc:refresh", onRefresh);
  }, [user]);

  const loadPortalData = async (forceRefresh = false) => {
    if (!supabase || !user) {
      setLoading(false);
      return;
    }

    const cacheKey = `portal:${user.id}`;
    if (!forceRefresh) {
      const cached = getQueryCache<any>(cacheKey);
      if (cached?.data) {
        const d = cached.data;
        setStudentInfo(d.studentInfo);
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
    try {
      // Find the student profile matching current user
      const { data: studentData } = await supabase
        .from("students")
        .select("id, full_name, admission_no, batch_id, photo_url, is_profile_locked, phone, batches(name, course_name)")
        .eq("profile_id", user.id)
        .maybeSingle();

      let targetStudentId = studentData?.id;
      let targetStudent = studentData;

      if (!targetStudentId) {
        setStudentInfo(null);
        setLoading(false);
        return;
      }

      if (targetStudentId && targetStudent) {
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
        };
        setStudentInfo(nextStudentInfo);

        // Parallel fetch for attendance, fees, exams, materials, timetable, sessions, announcements, gamification, certificates, documents, doubts, homework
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
        ] = await Promise.all([
          attendanceService.getStudentAttendanceSummary(targetStudentId).catch(() => null),
          attendanceService.getStudentRecentAttendance(targetStudentId, 10).catch(() => []),
          feesService.getStudentFeeRecords(targetStudentId).catch(() => []),
          academicsService.getStudentExamResults(targetStudentId).catch(() => []),
          materialsService.getStudyMaterials(targetStudent.batch_id).catch(() => ({ data: [] })),
          timetableService.getTimetable(targetStudent.batch_id).catch(() => ({ data: [] })),
          diaryService.getClassSessions(targetStudent.batch_id).catch(() => ({ data: [] })),
          announcementsService.getAnnouncements(targetStudent.batch_id).catch(() => ({ data: [] })),
          diaryService.getStudentGamification(targetStudentId).catch(() => ({ streak: null, badges: [], points: [], totalPoints: 0 })),
          diaryService.getStudentCertificates(targetStudentId).catch(() => []),
          supabase.from("student_documents").select("*").eq("student_id", targetStudentId).order("created_at", { ascending: false }),
          materialsService.getStudentDoubts(targetStudentId).catch(() => ({ data: [] })),
          materialsService.getHomework(targetStudent.batch_id).catch(() => ({ data: [] })),
          materialsService.getHomeworkSubmissions(undefined, targetStudentId).catch(() => ({ data: [] })),
        ]);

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

        settingsService.getInstituteSettings().then((sRes) => {
          if (sRes.data) {
            setInstituteInfo({
              name: sRes.data.institute_name || "Pradeep Classes",
              phone: sRes.data.phone || "+91 81261 80408",
            });
          }
        }).catch(() => {});

        const subMap: Record<string, HomeworkSubmission> = {};
        (subsRes.data || []).forEach((s) => {
          subMap[s.homework_id] = s;
        });
        setSubmissions(subMap);

        setQueryCache(cacheKey, {
          studentInfo: nextStudentInfo,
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
      }
    } catch (err) {
      console.error("Error loading student portal data:", err);
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
    }
  };

  const handleUploadStudentDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentInfo || !docFile || !docTitle.trim() || !supabase) return;

    setIsUploadingDoc(true);
    setPortalNotice(null);
    try {
      const ext = docFile.name.split(".").pop();
      const filePath = `${studentInfo.id}/${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;

      const { error: upErr } = await supabase.storage
        .from("student-documents")
        .upload(filePath, docFile);

      if (upErr) throw upErr;

      const { error: insErr } = await supabase.from("student_documents").insert({
        institute_id: user?.institute_id || "11111111-2222-3333-4444-555555555555",
        student_id: studentInfo.id,
        document_type: docType,
        title: docTitle.trim(),
        file_url: filePath,
        is_verified: false,
      });

      if (insErr) throw insErr;

      setDocTitle("");
      setDocFile(null);
      setPortalNotice({ type: "success", message: "Document uploaded successfully to your vault." });
      
      const { data: updatedDocs } = await supabase
        .from("student_documents")
        .select("*")
        .eq("student_id", studentInfo.id)
        .order("created_at", { ascending: false });
      setStudentDocs(updatedDocs || []);
    } catch (err: any) {
      setPortalNotice({ type: "error", message: err.message || "Failed to upload document" });
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handleDownloadStudentDoc = async (doc: any) => {
    if (!supabase) return;
    try {
      const { data, error } = await supabase.storage
        .from("student-documents")
        .createSignedUrl(doc.file_url, 3600);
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
      setPortalNotice({ type: "success", message: "Doubt submitted to faculty. You will see their answer here." });

      const dRes = await materialsService.getStudentDoubts(studentInfo.id);
      setDoubts(dRes.data || []);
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
    } catch (err: any) {
      setPortalNotice({ type: "error", message: err.message || "Failed to submit homework" });
    } finally {
      setIsSubmittingHw(false);
    }
  };

  const displayName = studentInfo?.full_name || user?.full_name || "Student";
  const admissionNo = studentInfo?.admission_no || "PC-2026-0001";
  const batchName = studentInfo?.batch_name || "Class 10 Science";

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

  // Fee calculation (concession-aware via balance_due)
  const totalFeeBilled = feeRecords.reduce(
    (acc, r) => acc + Math.max(0, Number(r.amount || 0) - Number(r.discount_amount || 0)),
    0
  );
  const totalFeePaid = feeRecords.reduce((acc, r) => acc + Number(r.paid_amount || 0), 0);
  const totalFeeDue = feeRecords.reduce((acc, r) => acc + Math.max(0, Number(r.balance_due || 0)), 0);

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

  if (loading) {
    return <BentoSkeleton />;
  }

  if (!studentInfo) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center max-w-lg mx-auto shadow-sm my-8">
        <div className="w-16 h-16 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-amber-200">
          <GraduationCap size={32} />
        </div>
        <h2 className="text-xl font-extrabold text-slate-800">Student Account Not Linked</h2>
        <p className="text-sm text-slate-500 mt-2 leading-relaxed">
          Your portal login account ({user?.full_name || "Student"}) is not yet linked to an active student admission record.
        </p>
        <p className="text-xs text-slate-400 mt-2">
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

  const currentMonthShort = new Intl.DateTimeFormat("en-US", { month: "short" }).format(new Date());
  const absentSessions = Math.max(0, totalSessions - attendedSessions);
  const latestAttendanceStatus = recentLogs[0]?.status
    ? recentLogs[0].status.toUpperCase()
    : totalSessions > 0
    ? "TRACKED"
    : "NOT MARKED";
  const latestPaidReceipt = feeRecords.find((r) => r.paid_amount > 0) || null;
  const hourNow = new Date().getHours();
  const timeGreeting = hourNow < 12 ? "Good Morning" : hourNow < 17 ? "Good Afternoon" : "Good Evening";
  const pendingHomeworkCount = homeworkList.filter((hw) => !submissions[hw.id]).length;
  const feeInstruction = buildPortalFeeInstructions({
    totalDue: totalFeeDue,
    instituteName: instituteInfo.name,
    institutePhone: instituteInfo.phone,
  });

  return (
    <div className="space-y-4 max-w-7xl mx-auto [overflow-x:clip]">
      {/* Dynamic Greeting + Live Status Chips + Role Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
              {timeGreeting}, {displayName.split(" ")[0]}
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-indigo-50 text-indigo-800 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800">
              {roleSpec.shortBadge}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {currentDayName} • {todayClasses.length} {todayClasses.length === 1 ? "class" : "classes"} today • Adm #{studentInfo.admission_no}
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {studentPrefs.homeworkReminderBanner && pendingHomeworkCount > 0 && (
            <button
              type="button"
              onClick={() => openTab("homework")}
              className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-300 text-[11px] font-bold hover:bg-amber-100 transition cursor-pointer"
            >
              {pendingHomeworkCount} Homework Due
            </button>
          )}
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
              totalFeeDue > 0
                ? "bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-950/60 dark:border-rose-800 dark:text-rose-300"
                : "bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300"
            }`}
          >
            {totalFeeDue > 0 ? `Due ₹${totalFeeDue.toLocaleString("en-IN")}` : "Fees Cleared"}
          </span>
        </div>
      </div>

      {/* Top Profile / Ward Pill Switcher + Quick Student Actions */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => openTab("overview")}
            className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full bg-white dark:bg-slate-900 border-2 border-emerald-500 shadow-sm shrink-0 cursor-pointer"
          >
            <span className="w-6 h-6 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[10px] font-extrabold text-[#16466f] dark:text-blue-300">
              {studentInfo.photo_url && sanitizeSafeUrl(studentInfo.photo_url) !== "#" ? (
                <img
                  src={sanitizeSafeUrl(studentInfo.photo_url)}
                  alt={displayName}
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
            <span className="text-[11px] font-extrabold text-slate-800 dark:text-slate-100 uppercase tracking-tight">
              {displayName}
            </span>
          </button>

          {gamification.streak && gamification.streak.current_attendance_streak > 0 && (
            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-300 text-[11px] font-bold shrink-0">
              <Flame size={13} className="text-amber-500" />
              {gamification.streak.current_attendance_streak}d Streak
            </span>
          )}

          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300 text-[11px] font-bold shrink-0">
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

      {/* Collapsible Student & Parent Portal Settings Desk */}
      {isStudentSettingsOpen && (
        <form
          onSubmit={handleSaveStudentPrefs}
          className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm p-4 sm:p-5 space-y-4 animate-in fade-in duration-150"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#16466f] dark:text-blue-400">
                {roleSpec.displayTitle} • Personal &amp; Parent Preferences
              </div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                Student &amp; Parent Portal Settings Desk
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Configure alert banners, parent notification preferences, default portal tab, and ID card photo.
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
                  Parent Check-In Alerts
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Receive daily attendance &amp; fee confirmation alerts on registered parent phone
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
        <div className="bg-white rounded-xl border border-slate-200 px-3 py-2.5 shadow-sm flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => openTab("overview")}
            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#16466f] hover:text-blue-700 transition"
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

      {/* Tab: Overview (Bento App-Hub Home) */}
      {activeTab === "overview" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-7">
              <WaveHeroCard
                avatarUrl={studentInfo.photo_url}
                avatarFallback={displayName
                  .split(" ")
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join("")
                  .toUpperCase()}
                isOnline={true}
                title={displayName}
                badgeText={batchName}
                onAvatarClick={!studentInfo.photo_url ? () => setIsPhotoModalOpen(true) : undefined}
                metaLines={[
                  { label: "Admission No", value: admissionNo, tone: "accent" },
                  {
                    label: "Attend",
                    value: latestAttendanceStatus,
                    tone:
                      latestAttendanceStatus === "ABSENT" || latestAttendanceStatus === "AB"
                        ? "danger"
                        : "success",
                  },
                ]}
                rightLegend={[
                  { label: "P", value: attendedSessions, dotColor: "#22c55e" },
                  { label: "Ab", value: absentSessions, dotColor: "#f43f5e" },
                ]}
                donut={
                  <MiniDonutRing
                    segments={[
                      { value: attendedSessions, color: "#22c55e", label: "P" },
                      { value: absentSessions, color: "#f43f5e", label: "Ab" },
                    ]}
                    centerLabel={currentMonthShort}
                  />
                }
              />
            </div>

            <div className="lg:col-span-5 flex flex-col justify-center">
              <DualKpiRow
                left={{
                  icon: GraduationCap,
                  title: "Attendance",
                  valueText: `${attendanceRate.toFixed(1)}%`,
                  progressPercent: attendanceRate,
                  footerLeft: "This Month",
                  footerRight: `↑ ${attendanceRate.toFixed(1)}%`,
                  onClick: () => openTab("attendance"),
                }}
                right={{
                  icon: IndianRupee,
                  primaryLabel: "Total Fee",
                  primaryValue: `₹${totalFeeBilled.toLocaleString("en-IN")}`,
                  secondaryLabel: "T. Paid",
                  secondaryValue: `₹${totalFeePaid.toLocaleString("en-IN")}`,
                  dueLabel: "Total due",
                  dueValue: `₹${totalFeeDue.toLocaleString("en-IN")}`,
                  ctaLabel: "Pay",
                  onCtaClick: () => setIsPayModalOpen(true),
                }}
              />
            </div>
          </div>

          <RemarkStrip
            left={{
              icon: FileText,
              label: "Document Remark:",
              value: `${studentDocs.length} files`,
              onClick: () => openTab("documents"),
            }}
            right={{
              icon: Bell,
              label: "General/Fee Remark:",
              value: `${announcements.length} notices`,
              onClick: () => navigate("/announcements"),
            }}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">

          <LauncherSectionCard
            title="Academics"
            icon={BookOpen}
            actionLabel="View More"
            onActionClick={() => navigate("/diary")}
            items={[
              {
                id: "homework",
                label: "Homework",
                icon: BookCheck,
                iconBgClass: "bg-indigo-50",
                iconColorClass: "text-indigo-700",
                badgeCount: homeworkList.length,
                onClick: () => openTab("homework"),
              },
              {
                id: "syllabus",
                label: "Syllabus",
                icon: BookOpen,
                iconBgClass: "bg-blue-50",
                iconColorClass: "text-blue-700",
                onClick: () => navigate("/diary"),
              },
              {
                id: "materials",
                label: "Study Material",
                icon: FolderDown,
                iconBgClass: "bg-sky-50",
                iconColorClass: "text-sky-700",
                badgeCount: materials.length,
                onClick: () => openTab("materials"),
              },
              {
                id: "timetable",
                label: "Timetable",
                icon: Clock,
                iconBgClass: "bg-violet-50",
                iconColorClass: "text-violet-700",
                onClick: () => openTab("timetable"),
              },
            ]}
          />

          <LauncherSectionCard
            title="Fees & Payments"
            icon={IndianRupee}
            actionLabel="View More"
            onActionClick={() => openTab("fees")}
            items={[
              {
                id: "fee-ledger",
                label: "Fee",
                icon: IndianRupee,
                iconBgClass: "bg-emerald-50",
                iconColorClass: "text-emerald-700",
                onClick: () => openTab("fees"),
              },
              {
                id: "fee-receipt",
                label: "Fee Receipt",
                icon: Receipt,
                iconBgClass: "bg-indigo-50",
                iconColorClass: "text-indigo-700",
                onClick: () => {
                  if (latestPaidReceipt) {
                    handleOpenReceipt(latestPaidReceipt);
                  } else {
                    openTab("fees");
                  }
                },
              },
              {
                id: "pay-dues",
                label: "Pay Dues",
                icon: CreditCard,
                iconBgClass: "bg-amber-50",
                iconColorClass: "text-amber-700",
                onClick: () => setIsPayModalOpen(true),
              },
              {
                id: "notices",
                label: "Notices",
                icon: Bell,
                iconBgClass: "bg-rose-50",
                iconColorClass: "text-rose-700",
                badgeCount: announcements.length,
                onClick: () => navigate("/announcements"),
              },
            ]}
          />

          <LauncherSectionCard
            title="Exam & Result"
            icon={Award}
            actionLabel="View More"
            onActionClick={() => openTab("exams")}
            items={[
              {
                id: "exams",
                label: "Exam & Result",
                icon: Award,
                iconBgClass: "bg-purple-50",
                iconColorClass: "text-purple-700",
                badgeCount: examResults.length,
                onClick: () => openTab("exams"),
              },
              {
                id: "certificates",
                label: "Certificates",
                icon: FileCheck2,
                iconBgClass: "bg-emerald-50",
                iconColorClass: "text-emerald-700",
                badgeCount: certificates.length,
                onClick: () => openTab("certificates"),
              },
              {
                id: "doubts",
                label: "Doubt Desk",
                icon: HelpCircle,
                iconBgClass: "bg-sky-50",
                iconColorClass: "text-sky-700",
                badgeCount: doubts.length,
                onClick: () => openTab("doubts"),
              },
              {
                id: "badges",
                label: "Badges & Docs",
                icon: Trophy,
                iconBgClass: "bg-amber-50",
                iconColorClass: "text-amber-700",
                onClick: () => openTab("gamification"),
              },
            ]}
          />
          </div>

          {/* Compact Today's Classes + Notice Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {/* Today's Classes */}
            <div className="bg-white rounded-2xl border border-slate-100 p-3.5 sm:p-4 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Clock className="text-[#16466f]" size={18} />
                  <h3 className="font-bold text-slate-800 text-sm">
                    Today's Classes ({currentDayName})
                  </h3>
                </div>
                <button
                  onClick={() => setActiveTab("timetable")}
                  className="text-xs font-bold text-[#16466f] hover:underline"
                >
                  Full Week →
                </button>
              </div>

              {todayClasses.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 italic">
                  No classes scheduled for your batch today. Perfect time for revision & homework!
                </div>
              ) : (
                <div className="space-y-2.5">
                  {todayClasses.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-bold text-slate-800 text-xs">{item.subject}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {item.teacher_name || "Faculty"} • {item.room_number || "Room 101"}
                        </div>
                      </div>
                      <Badge variant="blue" size="sm">
                        {item.start_time.slice(0, 5)} - {item.end_time.slice(0, 5)}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Institute Announcements */}
            <div className="bg-white rounded-2xl border border-slate-100 p-3.5 sm:p-4 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Bell className="text-[#16466f]" size={18} />
                  <h3 className="font-bold text-slate-800 text-sm">Notice Board & Broadcasts</h3>
                </div>
                <Badge variant="neutral" size="sm">
                  {announcements.length} Notices
                </Badge>
              </div>

              {announcements.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 italic">
                  No announcements broadcasted yet.
                </div>
              ) : (
                <div className="space-y-3 max-h-64 overflow-y-auto">
                  {announcements.slice(0, 3).map((a) => (
                    <div
                      key={a.id}
                      className="p-3 bg-slate-50/70 rounded-xl border border-slate-200/80 space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-slate-900">{a.title}</span>
                        <span className="text-slate-400 text-[10px]">
                          {new Date(a.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {a.message}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Recent Homework & Class Diary Lessons */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-slate-800 text-base">Recent Class Lectures & Assigned Homework</h3>
                <p className="text-xs text-slate-500">Official class diary entries submitted by your faculty</p>
              </div>
              <button
                onClick={() => setActiveTab("homework")}
                className="text-xs font-bold text-[#16466f] hover:underline"
              >
                View All Diaries ({classSessions.length}) →
              </button>
            </div>

            {classSessions.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 italic">
                No class diary records submitted yet for this batch.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {classSessions.slice(0, 4).map((sess) => (
                  <div
                    key={sess.id}
                    className="p-4 bg-slate-50/70 rounded-xl border border-slate-200/80 space-y-2 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                        <span className="font-bold text-[#16466f]">{sess.subject}</span>
                        <span className="text-slate-400 text-[11px]">{sess.session_date}</span>
                      </div>
                      <h4 className="font-bold text-slate-800 text-sm">
                        {sess.diary?.chapter_name || "Conducted Lecture"}
                      </h4>
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                        <b>Topics:</b> {sess.diary?.topics_covered || "Classroom lecture completed."}
                      </p>
                    </div>

                    {sess.diary?.homework_notes && (
                      <div className="mt-2 p-2 bg-amber-50 rounded-lg border border-amber-200 text-xs text-amber-900">
                        <span className="font-bold block text-[10px] uppercase text-amber-700">Homework Assigned:</span>
                        <p className="mt-0.5 leading-snug">{sess.diary.homework_notes}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab: Homework & Class Diary */}
      {activeTab === "homework" && (
        <div className="space-y-6">
          {/* Homework Assignments & Online Submissions */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
            <div className="border-b border-slate-100 pb-4 mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-800 text-base">Homework Tasks & Submissions</h3>
                <p className="text-xs text-slate-500">
                  Submit your solutions online and view faculty grades and corrections.
                </p>
              </div>
              <Badge variant="blue" size="sm">{homeworkList.length} Tasks</Badge>
            </div>

            {homeworkList.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 italic">
                No formal homework tasks assigned yet for your batch.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {homeworkList.map((hw) => {
                  const submission = submissions[hw.id];
                  return (
                    <div
                      key={hw.id}
                      className="p-4 bg-slate-50/70 rounded-xl border border-slate-200/80 space-y-3 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-bold text-[#16466f]">{hw.subject || "General"}</span>
                          <span className="text-slate-400 font-mono text-[11px]">Due: {hw.due_date}</span>
                        </div>
                        <h4 className="font-bold text-slate-900 text-sm">{hw.title}</h4>
                        {hw.description && (
                          <p className="text-xs text-slate-600 mt-1 line-clamp-3 leading-relaxed">
                            {hw.description}
                          </p>
                        )}
                        {hw.max_marks && (
                          <span className="text-[11px] text-slate-400 mt-1 block">
                            Max Marks: <b>{hw.max_marks}</b>
                          </span>
                        )}
                      </div>

                      <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
                        {submission ? (
                          <div className="space-y-1 w-full">
                            <div className="flex items-center justify-between text-xs">
                              <Badge
                                variant={
                                  submission.status === "graded"
                                    ? "success"
                                    : submission.status === "returned"
                                    ? "warning"
                                    : "blue"
                                }
                                size="sm"
                              >
                                {submission.status === "graded" ? `Graded: ${submission.grade}` : submission.status.toUpperCase()}
                              </Badge>
                              <span className="text-[10px] text-slate-400">
                                Submitted {new Date(submission.submitted_at).toLocaleDateString()}
                              </span>
                            </div>
                            {submission.remarks && (
                              <p className="text-[11px] text-slate-600 bg-white p-2 rounded border border-slate-200 mt-1 italic">
                                <b>Faculty:</b> {submission.remarks}
                              </p>
                            )}
                          </div>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<Send size={13} />}
                            onClick={() => {
                              setActiveHwToSubmit(hw);
                              setHwSubmissionText("");
                            }}
                          >
                            Submit Solution
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
            <div className="border-b border-slate-100 pb-4 mb-4">
              <h3 className="font-bold text-slate-800 text-base">All Class Diary Entries & Lectures</h3>
              <p className="text-xs text-slate-500">
                Track every lecture taught, topics covered, and assigned homework in your batch.
              </p>
            </div>

            {classSessions.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 italic">
                No class diary sessions found for your batch.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {classSessions.map((sess) => (
                  <div key={sess.id} className="py-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#16466f] text-sm">{sess.subject}</span>
                        <Badge variant="blue" size="sm">{sess.teacher_name}</Badge>
                      </div>
                      <span className="text-slate-400 font-mono text-[11px]">{sess.session_date}</span>
                    </div>

                    {sess.diary ? (
                      <div className="bg-slate-50 p-3 rounded-lg border border-slate-200/80 text-xs space-y-1.5">
                        <div>
                          <b className="text-slate-800">Chapter: </b>
                          <span className="text-slate-700">{sess.diary.chapter_name || "Standard Chapter"}</span>
                        </div>
                        <div>
                          <b className="text-slate-800">Topics Covered: </b>
                          <span className="text-slate-600">{sess.diary.topics_covered || "Lecture delivered"}</span>
                        </div>
                        {sess.diary.teaching_remarks && (
                          <div>
                            <b className="text-slate-800">Teacher Remarks: </b>
                            <span className="text-slate-500 italic">{sess.diary.teaching_remarks}</span>
                          </div>
                        )}
                        {sess.diary.homework_notes && (
                          <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-md text-amber-900">
                            <b className="text-amber-800 block text-[11px] uppercase tracking-wide">
                              Assigned Homework:
                            </b>
                            <p className="mt-0.5">{sess.diary.homework_notes}</p>
                          </div>
                        )}
                        {sess.diary.next_planned_topic && (
                          <div className="text-[11px] text-slate-500 pt-1">
                            <b>Next Planned Topic: </b> {sess.diary.next_planned_topic}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400 italic">
                        Lecture conducted; awaiting diary submission by faculty.
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 1: Attendance */}
      {activeTab === "attendance" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <StatCard
              title="Attendance Ratio"
              value={`${attendanceRate.toFixed(1)}%`}
              delta={isDefaulter ? "Action Required" : "Compliant"}
              note={`${attendedSessions} of ${totalSessions} sessions attended`}
              icon={ClipboardCheck}
              tone={isDefaulter ? "rose" : "green"}
            />
            <StatCard
              title="Attended Sessions"
              value={String(attendedSessions)}
              note="Total days marked present"
              icon={CheckCircle2}
              tone="blue"
            />
            <StatCard
              title="Absence Count"
              value={String(Math.max(0, totalSessions - attendedSessions))}
              note="Missed classroom lectures"
              icon={AlertCircle}
              tone={isDefaulter ? "rose" : "amber"}
            />
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <h3 className="font-bold text-slate-800 text-base mb-4">Recent Daily Attendance Sessions</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase font-semibold text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Batch</th>
                    <th className="py-2.5 px-4">Attendance Status</th>
                    <th className="py-2.5 px-4">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400 italic">
                        No recent attendance records logged.
                      </td>
                    </tr>
                  ) : (
                    recentLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-4 font-medium text-slate-800">{log.session_date}</td>
                        <td className="py-3 px-4 text-slate-600">{log.batch_name}</td>
                        <td className="py-3 px-4">
                          <Badge
                            variant={
                              log.status === "present"
                                ? "green"
                                : log.status === "late"
                                ? "amber"
                                : "red"
                            }
                            size="sm"
                          >
                            {log.status.toUpperCase()}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-slate-400">{log.note || "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Exams */}
      {activeTab === "exams" && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
            <h3 className="font-bold text-slate-800 text-base mb-1">Published Exam Results & Scorecards</h3>
            <p className="text-xs text-slate-500 mb-4">Official grades and performance marks authorized by institute faculty.</p>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 uppercase font-semibold text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Exam</th>
                    <th className="py-3 px-4">Subject</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4 text-right">Marks Scored</th>
                    <th className="py-3 px-4 text-right">Percentage</th>
                    <th className="py-3 px-4 text-center">Grade</th>
                    <th className="py-3 px-4 text-center">Batch Rank</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {examResults.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400 italic">
                        No published exam results available at this time.
                      </td>
                    </tr>
                  ) : (
                    examResults.map((res) => (
                      <tr key={res.exam_id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-4 font-bold text-slate-900">{res.exam_title}</td>
                        <td className="py-3 px-4 text-slate-600">{res.subject}</td>
                        <td className="py-3 px-4 text-slate-500">{res.exam_date}</td>
                        <td className="py-3 px-4 text-right font-bold text-slate-800">
                          {res.is_absent ? "ABS" : `${res.marks_obtained} / ${res.total_marks}`}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold">
                          {res.is_absent ? "0.0%" : `${res.percentage.toFixed(1)}%`}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <Badge
                            variant={
                              res.is_absent
                                ? "red"
                                : res.grade === "A+" || res.grade === "A"
                                ? "green"
                                : res.grade === "B" || res.grade === "C"
                                ? "blue"
                                : "red"
                            }
                            size="sm"
                          >
                            {res.grade}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-center font-bold text-slate-700">
                          {res.rank ? `#${res.rank}` : "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Fees */}
      {activeTab === "fees" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <StatCard
              title="Total Billed"
              value={`₹${totalFeeBilled.toLocaleString()}`}
              note="Gross fee amount"
              icon={IndianRupee}
              tone="blue"
            />
            <StatCard
              title="Total Paid"
              value={`₹${totalFeePaid.toLocaleString()}`}
              note="Settled installments"
              icon={CheckCircle2}
              tone="green"
            />
            <StatCard
              title="Outstanding Balance"
              value={`₹${totalFeeDue.toLocaleString()}`}
              note={totalFeeDue === 0 ? "All fees settled" : "Due for payment"}
              icon={AlertCircle}
              tone={totalFeeDue > 0 ? "rose" : "green"}
            />
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <h3 className="font-bold text-slate-800 text-base mb-4">Official Invoices & Receipts</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 uppercase font-semibold text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Receipt / Invoice</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4 text-right">Total (INR)</th>
                    <th className="py-3 px-4 text-right">Paid (INR)</th>
                    <th className="py-3 px-4 text-right">Due (INR)</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {feeRecords.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400 italic">
                        No fee invoices recorded for your account.
                      </td>
                    </tr>
                  ) : (
                    feeRecords.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-4 font-mono font-bold text-slate-800">
                          {r.receipt_no || "—"}
                        </td>
                        <td className="py-3 px-4 text-slate-700">{r.title}</td>
                        <td className="py-3 px-4 text-right font-medium">₹{r.amount.toLocaleString()}</td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-700">₹{r.paid_amount.toLocaleString()}</td>
                        <td className="py-3 px-4 text-right font-bold text-slate-800">₹{r.balance_due.toLocaleString()}</td>
                        <td className="py-3 px-4 text-center">
                          <Badge
                            variant={
                              r.status === "paid"
                                ? "green"
                                : r.status === "partial"
                                ? "amber"
                                : "red"
                            }
                            size="sm"
                          >
                            {r.status.toUpperCase()}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {r.paid_amount > 0 && (
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={<Printer size={13} />}
                              onClick={() => handleOpenReceipt(r)}
                            >
                              Receipt
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Study Materials */}
      {activeTab === "materials" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {materials.length === 0 ? (
            <div className="col-span-full py-16 text-center bg-white rounded-xl border border-slate-200">
              <FolderDown size={40} className="mx-auto text-slate-300 mb-2" />
              <h3 className="font-bold text-slate-700">No study materials available yet</h3>
              <p className="text-xs text-slate-500 mt-1">
                Faculty will upload chapter notes and formula sheets for your batch here.
              </p>
            </div>
          ) : (
            materials.map((m) => (
              <div
                key={m.id}
                className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm hover:shadow transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <Badge variant="blue" size="sm">
                      {m.subject}
                    </Badge>
                    <span className="text-[11px] font-semibold uppercase text-slate-400">
                      {m.category}
                    </span>
                  </div>

                  <h3 className="font-bold text-slate-900 text-base">{m.title}</h3>
                  {m.description && (
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                      {m.description}
                    </p>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs text-slate-400">
                    {new Date(m.created_at).toLocaleDateString()}
                  </span>
                  <a
                    href={sanitizeSafeUrl(m.file_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#16466f] hover:underline"
                  >
                    <Download size={13} /> Download
                  </a>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 5: Timetable */}
      {activeTab === "timetable" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <h3 className="font-bold text-slate-800 text-base mb-1">Weekly Class Schedule</h3>
          <p className="text-xs text-slate-500 mb-6">Class timings and room allocations for {batchName}.</p>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {timetable.length === 0 ? (
              <div className="col-span-full py-12 text-center text-slate-400 italic">
                No scheduled classes for your batch this week.
              </div>
            ) : (
              timetable.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 hover:border-[#16466f]/40 transition shadow-sm"
                >
                  <div className="flex items-center justify-between mb-2">
                    <Badge variant="blue" size="sm">
                      {item.day_of_week}
                    </Badge>
                    <span className="text-xs font-mono font-bold text-[#16466f]">
                      {item.start_time.slice(0, 5)} - {item.end_time.slice(0, 5)}
                    </span>
                  </div>

                  <h4 className="font-bold text-slate-900 text-sm">{item.subject}</h4>

                  <div className="mt-3 pt-2 border-t border-slate-200 text-xs text-slate-600 space-y-1">
                    {item.teacher_name && <div>Faculty: <b>{item.teacher_name}</b></div>}
                    {item.room_number && <div>Room: <b>{item.room_number}</b></div>}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab 6: Gamification */}
      {activeTab === "gamification" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <StatCard
              title="Attendance Streak"
              value={`${gamification.streak?.current_attendance_streak || 0} Days`}
              icon={Flame}
              note={`Personal Best: ${gamification.streak?.longest_attendance_streak || 0} Days`}
              tone="amber"
            />
            <StatCard
              title="Badges Unlocked"
              value={gamification.badges.length}
              icon={Trophy}
              note="Academic Milestones"
              tone="amber"
            />
            <StatCard
              title="Total Learning Points"
              value={gamification.totalPoints}
              icon={Sparkles}
              note="Redeemable Rewards"
              tone="violet"
            />
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
            <h3 className="font-bold text-slate-800 text-base mb-1">Earned Badges & Achievements</h3>
            <p className="text-xs text-slate-500 mb-6">Punctuality, test performance, and academic consistency awards.</p>

            {gamification.badges.length === 0 ? (
              <div className="py-8 text-center text-slate-400 italic text-xs">
                No badges unlocked yet. Maintain 100% weekly attendance or score A+ in exams to earn badges!
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {gamification.badges.map((b) => (
                  <div key={b.id} className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold text-lg shrink-0">
                      🏆
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">{b.badge_name}</h4>
                      <p className="text-xs text-slate-600 mt-0.5">{b.description}</p>
                      <span className="text-[10px] text-slate-400 mt-2 block">
                        Earned: {new Date(b.earned_at).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Points Ledger */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
            <h3 className="font-bold text-slate-800 text-base mb-1">Points Activity Ledger</h3>
            <p className="text-xs text-slate-500 mb-4">Chronological record of points earned for attendance, homework, and test scores.</p>

            {gamification.points.length === 0 ? (
              <div className="py-6 text-center text-slate-400 italic text-xs">
                No points activities recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {gamification.points.map((p) => (
                  <div key={p.id} className="py-3 flex justify-between items-center text-xs">
                    <div>
                      <div className="font-bold text-slate-800">{p.reason}</div>
                      <div className="text-[10px] text-slate-400">
                        {new Date(p.created_at).toLocaleDateString()} • {p.event_type}
                      </div>
                    </div>
                    <span className="font-mono font-extrabold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                      +{p.points} PTS
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 7: Certificates */}
      {activeTab === "certificates" && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
          <h3 className="font-bold text-slate-800 text-base mb-1">Official Certificates & Credentials</h3>
          <p className="text-xs text-slate-500 mb-6">Cryptographically signed and verified certificates issued by Pradeep Classes.</p>

          {certificates.length === 0 ? (
            <div className="py-12 text-center text-slate-400 italic text-xs">
              No certificates issued yet. Certificates are published after course completion or milestone tests.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {certificates.map((c) => (
                <div key={c.id} className="border-2 border-slate-200 rounded-xl p-5 bg-gradient-to-br from-slate-50 to-white relative overflow-hidden">
                  <div className="flex justify-between items-start mb-3">
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#16466f] bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                      {c.certificate_type.toUpperCase()}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      #{c.certificate_no}
                    </span>
                  </div>

                  <h4 className="font-extrabold text-[#102f50] text-base">{c.title}</h4>
                  <p className="text-xs text-slate-600 mt-1">Course: <b>{c.course_name}</b></p>

                  <div className="mt-4 pt-3 border-t border-slate-200 flex justify-between items-center text-xs">
                    <span className="text-slate-400 text-[11px]">
                      Issued: {new Date(c.issue_date).toLocaleDateString()}
                    </span>
                    <span className="text-emerald-700 font-bold flex items-center gap-1 text-[11px]">
                      <CheckCircle2 size={13} /> Verified Authentic
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 8: Documents Vault */}
      {activeTab === "documents" && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
            <h3 className="font-bold text-slate-800 text-base mb-1">Upload Student Document</h3>
            <p className="text-xs text-slate-500 mb-4">
              Securely store identity proof, marksheets, and transfer certificates in your private vault.
            </p>

            <form onSubmit={handleUploadStudentDoc} className="space-y-3 max-w-xl">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Document Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Class 10 Board Marksheet / Aadhar Card"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Document Category
                  </label>
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f] bg-white"
                  >
                    <option value="identity_proof">Identity Proof (Aadhar / PAN / Passport)</option>
                    <option value="address_proof">Address Proof</option>
                    <option value="marksheet">Academic Marksheet</option>
                    <option value="transfer_certificate">Transfer Certificate (TC)</option>
                    <option value="other">Other Official Document</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Attach File (PDF, PNG, JPG) *
                  </label>
                  <input
                    type="file"
                    required
                    accept=".pdf,.png,.jpg,.jpeg"
                    onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-500 file:mr-2 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200"
                  />
                </div>
              </div>

              <div className="pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isLoading={isUploadingDoc}
                  icon={<Upload size={13} />}
                >
                  Upload to Vault
                </Button>
              </div>
            </form>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
            <h3 className="font-bold text-slate-800 text-base mb-1">Your Verified Documents ({studentDocs.length})</h3>
            <p className="text-xs text-slate-500 mb-4">
              Cryptographically stored records in Pradeep Classes private storage.
            </p>

            {studentDocs.length === 0 ? (
              <div className="py-12 text-center text-slate-400 italic text-xs">
                No documents uploaded yet. Upload your admission documents above for administrative verification.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {studentDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-4 bg-slate-50/70 rounded-xl border border-slate-200/80 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#16466f] flex items-center justify-center shrink-0">
                        <FileText size={18} />
                      </div>
                      <div>
                        <div className="font-bold text-slate-800 text-sm">{doc.title}</div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5">
                          <span className="capitalize">{doc.document_type.replace(/_/g, " ")}</span>
                          <span>•</span>
                          <span>{new Date(doc.created_at).toLocaleDateString()}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Badge variant={doc.is_verified ? "success" : "neutral"} size="sm">
                        {doc.is_verified ? "Verified ✓" : "Pending Verification"}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => handleDownloadStudentDoc(doc)}
                        className="p-1.5 text-[#16466f] bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition"
                        title="Download / View Signed Document"
                      >
                        <ExternalLink size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 9: Doubt Desk */}
      {activeTab === "doubts" && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
            <h3 className="font-bold text-slate-800 text-base mb-1">Ask a Doubt / Academic Query</h3>
            <p className="text-xs text-slate-500 mb-4">
              Submit your academic questions directly to your batch subject faculties.
            </p>

            <form onSubmit={handleCreateDoubt} className="space-y-3 max-w-xl">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Subject *
                  </label>
                  <select
                    value={doubtSubject}
                    onChange={(e) => setDoubtSubject(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f] bg-white"
                  >
                    <option value="Physics">Physics</option>
                    <option value="Chemistry">Chemistry</option>
                    <option value="Mathematics">Mathematics</option>
                    <option value="Biology">Biology</option>
                    <option value="English">English</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Chapter / Topic (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Thermodynamics, Coordinate Geometry"
                    value={doubtTopic}
                    onChange={(e) => setDoubtTopic(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Your Question / Doubt Details *
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Explain clearly what concept or problem step you need help with..."
                  value={doubtQuestion}
                  onChange={(e) => setDoubtQuestion(e.target.value)}
                  className="w-full text-xs p-3 border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f]"
                />
              </div>

              <div className="pt-1">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isLoading={isSubmittingDoubt}
                  icon={<Send size={13} />}
                >
                  Submit Academic Doubt
                </Button>
              </div>
            </form>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
            <h3 className="font-bold text-slate-800 text-base mb-1">Your Submitted Doubts ({doubts.length})</h3>
            <p className="text-xs text-slate-500 mb-4">
              Real-time answers and resolutions from faculty members.
            </p>

            {doubts.length === 0 ? (
              <div className="py-12 text-center text-slate-400 italic text-xs">
                You haven't submitted any doubts yet. Post any question above for faculty review.
              </div>
            ) : (
              <div className="space-y-4">
                {doubts.map((d) => (
                  <div
                    key={d.id}
                    className="p-5 bg-slate-50/70 rounded-xl border border-slate-200/80 space-y-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <Badge variant="blue" size="sm">{d.subject}</Badge>
                        {d.topic && <span className="font-semibold text-slate-600">• {d.topic}</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-400">
                          {new Date(d.created_at).toLocaleDateString()}
                        </span>
                        <Badge
                          variant={
                            d.status === "resolved"
                              ? "success"
                              : d.status === "in_review"
                              ? "blue"
                              : "warning"
                          }
                          size="sm"
                        >
                          {d.status.toUpperCase()}
                        </Badge>
                      </div>
                    </div>

                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">{d.question}</h4>
                    </div>

                    {d.response ? (
                      <div className="mt-3 p-3.5 bg-emerald-50 rounded-xl border border-emerald-200 text-xs space-y-1">
                        <div className="flex items-center justify-between font-bold text-emerald-900 text-[11px]">
                          <span>Faculty Resolution / Answer:</span>
                          {d.responded_at && (
                            <span className="text-emerald-700 font-normal text-[10px]">
                              Answered {new Date(d.responded_at).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                        <p className="text-emerald-900 leading-relaxed mt-1">{d.response}</p>
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-400 italic flex items-center gap-1.5 pt-1">
                        <Clock size={12} /> Assigned to batch faculty for review.
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Your Solution / Explanations / Notes *
              </label>
              <textarea
                required
                rows={5}
                placeholder="Type your homework answers, key steps, or reference links here..."
                value={hwSubmissionText}
                onChange={(e) => setHwSubmissionText(e.target.value)}
                className="w-full text-xs p-3 border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f]"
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
                  ? "bg-amber-50 border-amber-200 text-amber-950"
                  : "bg-emerald-50 border-emerald-200 text-emerald-950"
              }`}
            >
              <div className="text-sm font-extrabold">{feeInstruction.headline}</div>
              <p className="text-xs mt-1.5 leading-relaxed opacity-90">
                {feeInstruction.instructionText}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
              <div>
                <div className="text-slate-500">Total Fee</div>
                <div className="font-extrabold text-slate-900 mt-0.5">
                  ₹{totalFeeBilled.toLocaleString("en-IN")}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Paid</div>
                <div className="font-extrabold text-emerald-600 mt-0.5">
                  ₹{totalFeePaid.toLocaleString("en-IN")}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Balance Due</div>
                <div className="font-extrabold text-rose-600 mt-0.5">
                  ₹{totalFeeDue.toLocaleString("en-IN")}
                </div>
              </div>
            </div>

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
