import React, { useEffect, useState, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Users,
  GraduationCap,
  ClipboardCheck,
  BookOpen,
  ArrowUpRight,
  ShieldAlert,
  Calendar,
  Clock,
  BookCheck,
  MessageSquare,
  FileSpreadsheet,
  FolderDown,
  Settings,
  UserPlus,
  Award,
  IndianRupee,
  HelpCircle,
  FileText,
  Sliders,
  KeyRound,
  Activity,
  Database,
  RefreshCw,
  CheckCircle2,
} from "lucide-react";
import { Button, Badge, AlertNotice } from "../components/common";
import {
  WaveHeroCard,
  MiniDonutRing,
  DualKpiRow,
  RemarkStrip,
  LauncherSectionCard,
  BentoSkeleton,
} from "../components/hub";
import { WhatsAppNotificationModal, type NotificationTarget } from "../components/whatsapp/WhatsAppNotificationModal";
import { useAuth } from "../hooks/useAuth";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { feesService } from "../services/feesService";
import { attendanceService } from "../services/attendanceService";
import { getQueryCache, setQueryCache, invalidateQueryCache } from "../utils/queryCache";
import {
  getRoleSpecification,
  getAdminSettings,
  saveAdminSettings,
  getTeacherSettings,
  saveTeacherSettings,
  type AdminGovernanceSettings,
  type TeacherWorkspaceSettings,
} from "../utils/roleCapabilities";
import type { AttendanceDefaulter } from "../types";

export type DashboardPeriod = "today" | "yesterday" | "week" | "month" | "session";

const PERIOD_OPTIONS: Array<{ id: DashboardPeriod; label: string }> = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "7 Days" },
  { id: "month", label: "This Month" },
  { id: "session", label: "Session 26-27" },
];

export const Dashboard: React.FC = () => {
  const { role, user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const hasLoadedOnceRef = useRef(false);
  const [selectedPeriod, setSelectedPeriod] = useState<DashboardPeriod>("today");
  const [isRoleSettingsOpen, setIsRoleSettingsOpen] = useState(false);

  const roleSpec = getRoleSpecification(role);
  const [adminPrefs, setAdminPrefs] = useState<AdminGovernanceSettings>(() => getAdminSettings());
  const [teacherPrefs, setTeacherPrefs] = useState<TeacherWorkspaceSettings>(() => getTeacherSettings());

  const getPeriodInfo = () => {
    const today = new Date().toLocaleDateString("en-CA");
    const dToday = new Date();

    if (selectedPeriod === "today") {
      return {
        startDate: today,
        endDate: today,
        periodLabel: "Today",
        isHistorical: false,
        isSingleDay: true,
      };
    }
    if (selectedPeriod === "yesterday") {
      const dYest = new Date();
      dYest.setDate(dYest.getDate() - 1);
      const yestStr = dYest.toLocaleDateString("en-CA");
      return {
        startDate: yestStr,
        endDate: yestStr,
        periodLabel: "Yesterday",
        isHistorical: true,
        isSingleDay: true,
      };
    }
    if (selectedPeriod === "week") {
      const dWeek = new Date();
      dWeek.setDate(dWeek.getDate() - 6);
      return {
        startDate: dWeek.toLocaleDateString("en-CA"),
        endDate: today,
        periodLabel: "This Week",
        isHistorical: true,
        isSingleDay: false,
      };
    }
    if (selectedPeriod === "month") {
      const dMonth = new Date(dToday.getFullYear(), dToday.getMonth(), 1);
      return {
        startDate: dMonth.toLocaleDateString("en-CA"),
        endDate: today,
        periodLabel: "This Month",
        isHistorical: true,
        isSingleDay: false,
      };
    }
    return {
      startDate: "2026-04-01",
      endDate: "2027-03-31",
      periodLabel: "Session 2026-27",
      isHistorical: false,
      isSingleDay: false,
    };
  };

  const periodInfo = getPeriodInfo();
  const isTeacher = role === "teacher";
  const isExecutive = role === "owner" || role === "admin";

  // Executive statistics
  const [studentCount, setStudentCount] = useState<number>(0);
  const [teacherCount, setTeacherCount] = useState<number>(0);
  const [batchCount, setBatchCount] = useState<number>(0);
  const [todayAttendance, setTodayAttendance] = useState<{
    present: number;
    absent: number;
    late: number;
    total: number;
    percentage: number;
  }>({ present: 0, absent: 0, late: 0, total: 0, percentage: 100 });

  const [defaulters, setDefaulters] = useState<AttendanceDefaulter[]>([]);
  const [todayDiaryLogs, setTodayDiaryLogs] = useState<any[]>([]);
  const [recentPayments, setRecentPayments] = useState<any[]>([]);

  // Teacher-isolated statistics
  const [teacherBatches, setTeacherBatches] = useState<any[]>([]);
  const [todayClasses, setTodayClasses] = useState<any[]>([]);
  const [teacherDiaryLogs, setTeacherDiaryLogs] = useState<any[]>([]);
  const [teacherAttendance, setTeacherAttendance] = useState<{
    present: number;
    total: number;
    percentage: number;
  }>({ present: 0, total: 0, percentage: 100 });

  // WhatsApp One-Click Modal (Executive only)
  const [whatsappModalData, setWhatsappModalData] = useState<{
    isOpen: boolean;
    targets: NotificationTarget[];
  }>({
    isOpen: false,
    targets: [],
  });

  const [notice, setNotice] = useState<{ type: "success" | "info"; message: string } | null>(null);

  useEffect(() => {
    loadDashboardMetrics();
  }, [user?.id, role, selectedPeriod]);

  useEffect(() => {
    const onRefresh = () => {
      loadDashboardMetrics(true);
    };
    window.addEventListener("pc:refresh", onRefresh);
    return () => window.removeEventListener("pc:refresh", onRefresh);
  }, [user?.id, role, selectedPeriod]);

  const handleOpenDefaulterWhatsApp = () => {
    if (defaulters.length === 0) {
      setNotice({
        type: "info",
        message: `All active students currently meet the ${adminPrefs.attendanceThresholdPct}% attendance compliance threshold.`,
      });
      return;
    }
    setWhatsappModalData({
      isOpen: true,
      targets: defaulters.map((d) => ({
        student_id: d.student_id,
        student_name: d.student_name,
        batch_name: d.batch_name,
        phone: (d as any).phone || (d as any).parent_phone || "",
        parent_phone: (d as any).parent_phone || (d as any).phone || "",
        attendance_percentage: d.percentage,
      })),
    });
  };

  const handleSaveAdminPrefs = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveAdminSettings(adminPrefs);
    setAdminPrefs(saved);
    invalidateQueryCache("dashboard:");
    setNotice({
      type: "success",
      message: `Admin governance settings saved (Defaulter Threshold: ${saved.attendanceThresholdPct}%, Session: ${saved.academicSession}).`,
    });
    loadDashboardMetrics(true);
  };

  const handleSaveTeacherPrefs = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveTeacherSettings(teacherPrefs);
    setTeacherPrefs(saved);
    setNotice({
      type: "success",
      message: `Faculty teaching preferences saved (Default Roll Call: ${saved.defaultRollCallStatus.toUpperCase()}, Homework Window: ${saved.defaultHomeworkDueDays} days).`,
    });
  };

  const loadDashboardMetrics = async (forceRefresh = false) => {
    const threshold = adminPrefs.attendanceThresholdPct || 75.0;
    const cacheKey = `dashboard:${role}:${user?.id || "anon"}:${selectedPeriod}:${threshold}`;
    if (!forceRefresh) {
      const cached = getQueryCache<any>(cacheKey);
      if (cached?.data) {
        const d = cached.data;
        if (role === "teacher") {
          setTeacherBatches(d.teacherBatches || []);
          setTodayClasses(d.todayClasses || []);
          setTeacherDiaryLogs(d.teacherDiaryLogs || []);
          setTeacherAttendance(d.teacherAttendance || { present: 0, total: 0, percentage: 100 });
        } else {
          setStudentCount(d.studentCount ?? 0);
          setTeacherCount(d.teacherCount ?? 0);
          setBatchCount(d.batchCount ?? 0);
          setDefaulters(d.defaulters || []);
          setTodayDiaryLogs(d.todayDiaryLogs || []);
          setTodayAttendance(d.todayAttendance || { present: 0, absent: 0, late: 0, total: 0, percentage: 100 });
          setRecentPayments(d.recentPayments || []);
        }
        hasLoadedOnceRef.current = true;
        setLoading(false);
        if (cached.isFresh) return;
      }
    }

    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }

    if (!isSupabaseConfigured || !supabase) {
      setStudentCount(0);
      setTeacherCount(0);
      setBatchCount(0);
      setTodayAttendance({ present: 0, absent: 0, late: 0, total: 0, percentage: 0 });
      setTeacherBatches([]);
      setTodayClasses([]);
      setTeacherDiaryLogs([]);
      hasLoadedOnceRef.current = true;
      setLoading(false);
      return;
    }

    try {
      const { startDate, endDate, isHistorical, isSingleDay } = getPeriodInfo();

      // Strictly isolated Faculty Academic load — never touches fees/payroll/expenses
      if (role === "teacher") {
        setRecentPayments([]);
        setDefaulters([]);

        if (!user?.id) {
          setTeacherBatches([]);
          setTodayClasses([]);
          setTeacherDiaryLogs([]);
          hasLoadedOnceRef.current = true;
          setLoading(false);
          return;
        }

        const { data: tRow } = await supabase
          .from("teachers")
          .select("id, full_name")
          .eq("profile_id", user.id)
          .maybeSingle();

        if (!tRow) {
          setTeacherBatches([]);
          setTodayClasses([]);
          setTeacherDiaryLogs([]);
          setTeacherAttendance({ present: 0, total: 0, percentage: 100 });
          hasLoadedOnceRef.current = true;
          setLoading(false);
          return;
        }

        const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
        const currentDay = days[new Date().getDay()];

        const [{ data: tb }, { data: todaySlots }, { data: myDiaries }] = await Promise.all([
          supabase
            .from("teacher_batches")
            .select("batch_id, batches(id, name, course_name, max_capacity, timing, room_number)")
            .eq("teacher_id", tRow.id),
          supabase
            .from("timetables")
            .select("id, batch_id, subject, start_time, end_time, room_number, batches(id, name)")
            .eq("teacher_id", tRow.id)
            .ilike("day_of_week", currentDay)
            .order("start_time"),
          supabase
            .from("class_diaries")
            .select("id, subject, topics_covered, date, batches(name)")
            .eq("teacher_id", tRow.id)
            .order("date", { ascending: false })
            .limit(6),
        ]);

        const batchesList = (tb || []).map((x: any) => x.batches).filter(Boolean);
        const batchIds = batchesList.map((b: any) => b.id).filter(Boolean);

        setTeacherBatches(batchesList);
        setTodayClasses(todaySlots || []);
        setTeacherDiaryLogs(myDiaries || []);

        let nextTeacherAttendance = { present: 0, total: 0, percentage: 100 };
        if (batchIds.length > 0) {
          const { data: mySessions } = await supabase
            .from("attendance_sessions")
            .select("id, session_date, attendance_records(status)")
            .in("batch_id", batchIds)
            .gte("session_date", startDate)
            .lte("session_date", endDate);

          let presentCount = 0;
          let totalRecords = 0;
          (mySessions || []).forEach((sess: any) => {
            (sess.attendance_records || []).forEach((rec: any) => {
              totalRecords++;
              if (rec.status === "present") presentCount++;
            });
          });
          nextTeacherAttendance = {
            present: presentCount,
            total: totalRecords,
            percentage: totalRecords > 0 ? (presentCount / totalRecords) * 100 : 100,
          };
        }
        setTeacherAttendance(nextTeacherAttendance);
        setQueryCache(cacheKey, {
          teacherBatches: batchesList,
          todayClasses: todaySlots || [],
          teacherDiaryLogs: myDiaries || [],
          teacherAttendance: nextTeacherAttendance,
        });
        hasLoadedOnceRef.current = true;
        setLoading(false);
        return;
      }

      // Executive (Owner / Admin / Super Admin) load
      if (!isExecutive) {
        hasLoadedOnceRef.current = true;
        setLoading(false);
        return;
      }

      const [
        { count: sCount },
        { count: tCount },
        { count: bCount },
        defaultersRes,
        { data: periodSessions },
        { data: periodPayments },
        { data: diaryRows },
      ] = await Promise.all([
        supabase.from("students").select("id", { count: "exact", head: true }).eq("status", "active"),
        supabase.from("teachers").select("id", { count: "exact", head: true }).eq("is_active", true),
        supabase.from("batches").select("id", { count: "exact", head: true }),
        attendanceService.getAttendanceDefaulters(threshold).catch(() => []),
        supabase
          .from("attendance_sessions")
          .select("id, session_date, attendance_records(status)")
          .gte("session_date", startDate)
          .lte("session_date", endDate),
        supabase
          .from("fee_payments")
          .select("id, amount, receipt_no, payment_mode, payment_date, is_reversal, students(full_name)")
          .gte("payment_date", startDate)
          .lte("payment_date", endDate)
          .order("payment_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(5),
        supabase
          .from("class_diaries")
          .select("id, subject, topics_covered, date, batches(name), teachers(full_name)")
          .gte("date", startDate)
          .lte("date", endDate)
          .order("date", { ascending: false })
          .limit(5),
      ]);

      const nextSCount = sCount ?? 0;
      const nextTCount = tCount ?? 0;
      const nextBCount = bCount ?? 0;
      const nextDefaulters = defaultersRes.slice(0, 5);
      const nextDiaryLogs = diaryRows || [];

      setStudentCount(nextSCount);
      setTeacherCount(nextTCount);
      setBatchCount(nextBCount);
      setDefaulters(nextDefaulters);
      setTodayDiaryLogs(nextDiaryLogs);

      let p = 0;
      let a = 0;
      let l = 0;
      let tot = 0;
      let nextTodayAttendance = {
        present: 0,
        absent: 0,
        late: 0,
        total: 0,
        percentage: isHistorical && isSingleDay ? 0 : 100,
      };
      if (periodSessions && periodSessions.length > 0) {
        periodSessions.forEach((sess: any) => {
          (sess.attendance_records || []).forEach((r: any) => {
            tot++;
            if (r.status === "present") p++;
            else if (r.status === "absent") a++;
            else if (r.status === "late") l++;
          });
        });
        nextTodayAttendance = {
          present: p,
          absent: a,
          late: l,
          total: tot,
          percentage: tot > 0 ? (p / tot) * 100 : 100,
        };
      }
      setTodayAttendance(nextTodayAttendance);

      let nextRecentPayments: any[] = [];
      if (periodPayments && periodPayments.length > 0) {
        nextRecentPayments = periodPayments.slice(0, 5);
      } else {
        const { data: recents } = await supabase
          .from("fee_payments")
          .select("id, amount, receipt_no, payment_mode, payment_date, is_reversal, students(full_name)")
          .lte("payment_date", endDate)
          .order("payment_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(5);
        nextRecentPayments = recents || [];
      }
      setRecentPayments(nextRecentPayments);

      setQueryCache(cacheKey, {
        studentCount: nextSCount,
        teacherCount: nextTCount,
        batchCount: nextBCount,
        defaulters: nextDefaulters,
        todayDiaryLogs: nextDiaryLogs,
        todayAttendance: nextTodayAttendance,
        recentPayments: nextRecentPayments,
      });

      // Warm up fee summary cache quietly in background (non-blocking)
      feesService.getFeeSummary().catch(() => null);
    } catch (err) {
      console.error("Error loading dashboard metrics:", err);
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
    }
  };

  if (loading && !hasLoadedOnceRef.current) {
    return <BentoSkeleton />;
  }

  const activeAttendance = isTeacher ? teacherAttendance : todayAttendance;
  const activeAbsent = isTeacher
    ? Math.max(0, teacherAttendance.total - teacherAttendance.present)
    : todayAttendance.absent;
  const attendancePct =
    activeAttendance.total > 0 ? activeAttendance.percentage : 0;
  const hourNow = new Date().getHours();
  const timeGreeting = hourNow < 12 ? "Good Morning" : hourNow < 17 ? "Good Afternoon" : "Good Evening";
  const firstName = (user?.full_name || "Admin").split(" ")[0];

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      {notice && (
        <AlertNotice
          type={notice.type}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Dynamic Greeting + Role Specification Badge + Period Switcher Pills */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 px-0.5">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
              {timeGreeting}, {firstName}
            </h1>
            <Badge variant={isTeacher ? "amber" : "blue"} size="sm">
              {roleSpec.shortBadge}
            </Badge>
          </div>
          <p className="text-xs sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {roleSpec.displayTitle} • {activeAttendance.present}/{activeAttendance.total} marked
            {isExecutive ? ` • ${defaulters.length} defaulters (<${adminPrefs.attendanceThresholdPct}%)` : ` • ${teacherBatches.length} assigned batches`}
          </p>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-0.5 -mx-0.5 px-0.5">
          {PERIOD_OPTIONS.map((pill) => {
            const active = selectedPeriod === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setSelectedPeriod(pill.id)}
                className={`min-h-[40px] sm:min-h-0 px-3.5 py-1.5 rounded-full text-xs font-extrabold transition active:scale-95 shrink-0 snap-start ${
                  active
                    ? "bg-white dark:bg-[#111c2e] border-2 border-emerald-500 dark:border-emerald-400 text-slate-900 dark:text-slate-100 shadow-sm"
                    : "bg-white dark:bg-[#111c2e] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setIsRoleSettingsOpen((v) => !v)}
            className={`min-h-[40px] sm:min-h-0 px-3.5 py-1.5 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 transition active:scale-95 shrink-0 snap-start ${
              isRoleSettingsOpen
                ? "bg-[#16466f] text-white border border-[#16466f]"
                : "bg-white dark:bg-[#111c2e] border border-slate-200 dark:border-slate-700 text-[#16466f] dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800"
            }`}
          >
            <Sliders size={13} />
            <span>{isTeacher ? "Faculty Settings" : "Admin Settings"}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Role-Specific Settings & Policy Desk right on Dashboard */}
      {isRoleSettingsOpen && (
        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Sliders size={16} className="text-[#16466f] dark:text-blue-400" />
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                  {isTeacher
                    ? "Faculty Workspace Settings & Teaching Preferences"
                    : `${roleSpec.displayTitle} — Campus Governance & Security Settings`}
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {roleSpec.scopeSummary}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <Link
                to="/settings"
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <KeyRound size={13} />
                <span>Profile &amp; Password</span>
              </Link>
              {isExecutive && (
                <>
                  <Link
                    to="/settings/users"
                    className="px-3 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/50 text-xs font-bold text-[#16466f] dark:text-blue-300 hover:bg-blue-100/70 inline-flex items-center gap-1.5"
                  >
                    <Users size={13} />
                    <span>User Logins</span>
                  </Link>
                  <Link
                    to="/settings/whatsapp"
                    className="px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/50 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 inline-flex items-center gap-1.5"
                  >
                    <MessageSquare size={13} />
                    <span>WhatsApp API</span>
                  </Link>
                  <Link
                    to="/settings/activity"
                    className="px-3 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/50 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 inline-flex items-center gap-1.5"
                  >
                    <Activity size={13} />
                    <span>Audit Log</span>
                  </Link>
                  {role === "owner" && (
                    <Link
                      to="/settings/backup"
                      className="px-3 py-1.5 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/70 dark:bg-purple-950/50 text-xs font-bold text-purple-800 dark:text-purple-300 hover:bg-purple-100/70 inline-flex items-center gap-1.5"
                    >
                      <Database size={13} />
                      <span>Backups</span>
                    </Link>
                  )}
                </>
              )}
            </div>
          </div>

          {isExecutive ? (
            <form onSubmit={handleSaveAdminPrefs} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Defaulter Attendance Threshold (%)
                  </label>
                  <input
                    type="number"
                    min={40}
                    max={99}
                    value={adminPrefs.attendanceThresholdPct}
                    onChange={(e) =>
                      setAdminPrefs((p) => ({
                        ...p,
                        attendanceThresholdPct: Number(e.target.value) || 75,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                  <span className="block text-[10px] text-slate-400">
                    Students below this % appear in the Defaulters watchlist.
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Active Academic Session
                  </label>
                  <input
                    type="text"
                    value={adminPrefs.academicSession}
                    onChange={(e) =>
                      setAdminPrefs((p) => ({ ...p, academicSession: e.target.value }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                  <span className="block text-[10px] text-slate-400">
                    Applied to new batch enrollments and fee registers.
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Admission Number Prefix
                  </label>
                  <input
                    type="text"
                    value={adminPrefs.admissionPrefix}
                    onChange={(e) =>
                      setAdminPrefs((p) => ({ ...p, admissionPrefix: e.target.value }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-mono font-bold text-slate-900 dark:text-slate-100"
                  />
                  <span className="block text-[10px] text-slate-400">
                    Format prefix for auto-generated student IDs.
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-200">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={adminPrefs.autoWhatsAppAbsentAlert}
                      onChange={(e) =>
                        setAdminPrefs((p) => ({ ...p, autoWhatsAppAbsentAlert: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-[#16466f]"
                    />
                    <span>Auto-queue WhatsApp alerts on Absent roll call</span>
                  </label>

                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={adminPrefs.lockStudentProfileEdits}
                      onChange={(e) =>
                        setAdminPrefs((p) => ({ ...p, lockStudentProfileEdits: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-[#16466f]"
                    />
                    <span>Lock student self-photo updates after verification</span>
                  </label>
                </div>

                <Button type="submit" variant="primary" size="sm" icon={<CheckCircle2 size={14} />}>
                  Save Admin Policy
                </Button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSaveTeacherPrefs} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Default Roll Call Marking
                  </label>
                  <select
                    value={teacherPrefs.defaultRollCallStatus}
                    onChange={(e) =>
                      setTeacherPrefs((p) => ({
                        ...p,
                        defaultRollCallStatus: e.target.value as "present" | "absent",
                      }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold text-slate-900 dark:text-slate-100"
                  >
                    <option value="present">Mark All Present by Default</option>
                    <option value="absent">Mark All Absent by Default</option>
                  </select>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Default Homework Due Window (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={14}
                    value={teacherPrefs.defaultHomeworkDueDays}
                    onChange={(e) =>
                      setTeacherPrefs((p) => ({
                        ...p,
                        defaultHomeworkDueDays: Number(e.target.value) || 2,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Default Weekly Test Max Marks
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={200}
                    value={teacherPrefs.defaultExamMaxMarks}
                    onChange={(e) =>
                      setTeacherPrefs((p) => ({
                        ...p,
                        defaultExamMaxMarks: Number(e.target.value) || 50,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-200">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={teacherPrefs.autoPublishDiaryToPortal}
                      onChange={(e) =>
                        setTeacherPrefs((p) => ({
                          ...p,
                          autoPublishDiaryToPortal: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300 text-[#16466f]"
                    />
                    <span>Auto-publish Class Diary topics to Student Portal</span>
                  </label>

                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={teacherPrefs.doubtDeskInstantAlert}
                      onChange={(e) =>
                        setTeacherPrefs((p) => ({
                          ...p,
                          doubtDeskInstantAlert: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300 text-[#16466f]"
                    />
                    <span>Highlight new Student Doubt Desk queries</span>
                  </label>
                </div>

                <Button type="submit" variant="primary" size="sm" icon={<CheckCircle2 size={14} />}>
                  Save Faculty Preferences
                </Button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Bento Row 1: Hero Card + Dual KPIs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-7">
          <WaveHeroCard
            avatarUrl="/logo.webp"
            avatarFallback="PC"
            isOnline={true}
            title="Pradeep Classes"
            badgeText={roleSpec.shortBadge}
            metaLines={
              isTeacher
                ? [
                    { label: "Assigned Batches", value: `${teacherBatches.length} Active`, tone: "accent" },
                    { label: "Today's Lectures", value: `${todayClasses.length} Scheduled`, tone: "success" },
                  ]
                : [
                    { label: "Active Students", value: `${studentCount} • Batches: ${batchCount}`, tone: "accent" },
                    { label: "Faculty Staff", value: `${teacherCount} Active • Session ${adminPrefs.academicSession}`, tone: "success" },
                  ]
            }
            rightLegend={[
              { label: "P", value: activeAttendance.present, dotColor: "#22c55e" },
              { label: "Ab", value: activeAbsent, dotColor: "#f43f5e" },
            ]}
            donut={
              <MiniDonutRing
                segments={[
                  { value: activeAttendance.present, color: "#22c55e", label: "P" },
                  { value: activeAbsent, color: "#f43f5e", label: "Ab" },
                ]}
                centerLabel={
                  selectedPeriod === "today"
                    ? "Today"
                    : selectedPeriod === "week"
                    ? "7d"
                    : "Month"
                }
              />
            }
          />
        </div>

        <div className="lg:col-span-5 flex flex-col justify-center">
          <DualKpiRow
            left={{
              icon: ClipboardCheck,
              title: `Attendance (${periodInfo.periodLabel})`,
              valueText: `${attendancePct.toFixed(1)}%`,
              progressPercent: attendancePct,
              footerLeft: periodInfo.periodLabel,
              footerRight: `${activeAttendance.present}/${activeAttendance.total} present`,
              onClick: () => navigate("/attendance"),
            }}
            right={
              isExecutive
                ? {
                    icon: Users,
                    primaryLabel: "Students",
                    primaryValue: `${studentCount}`,
                    secondaryLabel: "Batches",
                    secondaryValue: `${batchCount}`,
                    dueLabel: `Defaulters (<${adminPrefs.attendanceThresholdPct}%)`,
                    dueValue: `${defaulters.length}`,
                    ctaLabel: "Roll Call",
                    onCtaClick: () => navigate("/attendance"),
                  }
                : {
                    icon: BookOpen,
                    primaryLabel: "Today Classes",
                    primaryValue: `${todayClasses.length}`,
                    secondaryLabel: "My Batches",
                    secondaryValue: `${teacherBatches.length}`,
                    dueLabel: "Diary Logs",
                    dueValue: `${teacherDiaryLogs.length}`,
                    ctaLabel: "Roll Call",
                    onCtaClick: () => navigate("/attendance"),
                  }
            }
          />
        </div>
      </div>

      {/* Compact Alert Strip */}
      <RemarkStrip
        left={
          isTeacher
            ? {
                icon: HelpCircle,
                label: "Student Doubt Desk:",
                value: "Answer subject queries",
                onClick: () => navigate("/materials/doubts"),
              }
            : {
                icon: ShieldAlert,
                label: `Defaulters (<${adminPrefs.attendanceThresholdPct}%):`,
                value: `${defaulters.length} flagged`,
                onClick: () => navigate("/attendance"),
              }
        }
        right={{
          icon: BookCheck,
          label: "Class Diary:",
          value: `${isTeacher ? teacherDiaryLogs.length : todayDiaryLogs.length} logged`,
          onClick: () => navigate("/diary"),
        }}
      />

      {/* Bento Row 3: Categorized 3-Column Role-Specific Action & Settings Launchers */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <LauncherSectionCard
          title={isTeacher ? "Classroom & Roll Call" : "Admissions & Operations"}
          icon={ClipboardCheck}
          actionLabel="Attendance"
          onActionClick={() => navigate("/attendance")}
          items={
            isTeacher
              ? [
                  {
                    id: "roll-call",
                    label: "Mark Roll Call",
                    icon: ClipboardCheck,
                    iconBgClass: "bg-emerald-50",
                    iconColorClass: "text-emerald-700",
                    onClick: () => navigate("/attendance"),
                  },
                  {
                    id: "diary",
                    label: "Write Diary",
                    icon: BookCheck,
                    iconBgClass: "bg-amber-50",
                    iconColorClass: "text-amber-700",
                    onClick: () => navigate("/diary"),
                  },
                  {
                    id: "batches",
                    label: "My Batches",
                    icon: BookOpen,
                    iconBgClass: "bg-blue-50",
                    iconColorClass: "text-blue-700",
                    badgeCount: teacherBatches.length,
                    onClick: () => navigate("/batches"),
                  },
                  {
                    id: "timetable",
                    label: "My Timetable",
                    icon: Clock,
                    iconBgClass: "bg-indigo-50",
                    iconColorClass: "text-indigo-700",
                    badgeCount: todayClasses.length,
                    onClick: () => navigate("/timetable"),
                  },
                ]
              : [
                  {
                    id: "admit-student",
                    label: "Admit Student",
                    icon: Users,
                    iconBgClass: "bg-blue-50",
                    iconColorClass: "text-blue-700",
                    badgeCount: studentCount,
                    onClick: () => navigate("/students"),
                  },
                  {
                    id: "enquiries",
                    label: "Walk-In Leads",
                    icon: UserPlus,
                    iconBgClass: "bg-indigo-50",
                    iconColorClass: "text-indigo-700",
                    onClick: () => navigate("/enquiries"),
                  },
                  {
                    id: "roll-call",
                    label: "Take Roll Call",
                    icon: ClipboardCheck,
                    iconBgClass: "bg-emerald-50",
                    iconColorClass: "text-emerald-700",
                    onClick: () => navigate("/attendance"),
                  },
                  {
                    id: "batches",
                    label: "Batches",
                    icon: BookOpen,
                    iconBgClass: "bg-amber-50",
                    iconColorClass: "text-amber-700",
                    badgeCount: batchCount,
                    onClick: () => navigate("/batches"),
                  },
                ]
          }
        />

        <LauncherSectionCard
          title={isTeacher ? "Homework, Notes & Doubts" : "Academics, Faculty & Alerts"}
          icon={Award}
          actionLabel={isTeacher ? "Homework" : "Academics"}
          onActionClick={() => navigate(isTeacher ? "/materials/homework" : "/academics")}
          items={
            isTeacher
              ? [
                  {
                    id: "assign-homework",
                    label: "Homework",
                    icon: FileText,
                    iconBgClass: "bg-amber-50",
                    iconColorClass: "text-amber-700",
                    onClick: () => navigate("/materials/homework"),
                  },
                  {
                    id: "upload-materials",
                    label: "Upload Notes",
                    icon: FolderDown,
                    iconBgClass: "bg-indigo-50",
                    iconColorClass: "text-indigo-700",
                    onClick: () => navigate("/materials"),
                  },
                  {
                    id: "doubt-desk",
                    label: "Doubt Desk",
                    icon: HelpCircle,
                    iconBgClass: "bg-sky-50",
                    iconColorClass: "text-sky-700",
                    onClick: () => navigate("/materials/doubts"),
                  },
                  {
                    id: "exams",
                    label: "Exams & Marks",
                    icon: Award,
                    iconBgClass: "bg-purple-50",
                    iconColorClass: "text-purple-700",
                    onClick: () => navigate("/academics"),
                  },
                ]
              : [
                  {
                    id: "teachers",
                    label: "Faculty Roster",
                    icon: GraduationCap,
                    iconBgClass: "bg-violet-50",
                    iconColorClass: "text-violet-700",
                    badgeCount: teacherCount,
                    onClick: () => navigate("/teachers"),
                  },
                  {
                    id: "exams",
                    label: "Exams & Marks",
                    icon: Award,
                    iconBgClass: "bg-purple-50",
                    iconColorClass: "text-purple-700",
                    onClick: () => navigate("/academics"),
                  },
                  {
                    id: "timetable",
                    label: "Timetable",
                    icon: Clock,
                    iconBgClass: "bg-sky-50",
                    iconColorClass: "text-sky-700",
                    onClick: () => navigate("/timetable"),
                  },
                  {
                    id: "announcements",
                    label: "Broadcast",
                    icon: MessageSquare,
                    iconBgClass: "bg-rose-50",
                    iconColorClass: "text-rose-700",
                    onClick: () => navigate("/announcements"),
                  },
                ]
          }
        />

        {isExecutive ? (
          <LauncherSectionCard
            title="Admin Control, Finance & Settings"
            icon={Settings}
            actionLabel="All Settings"
            onActionClick={() => navigate("/settings")}
            items={[
              {
                id: "finance-desk",
                label: "Finance & P&L",
                icon: IndianRupee,
                iconBgClass: "bg-emerald-50",
                iconColorClass: "text-emerald-700",
                onClick: () => navigate("/finance"),
              },
              {
                id: "user-logins",
                label: "User Logins",
                icon: KeyRound,
                iconBgClass: "bg-blue-50",
                iconColorClass: "text-blue-700",
                onClick: () => navigate("/settings/users"),
              },
              {
                id: "whatsapp-defaulters",
                label: "WhatsApp Alert",
                icon: MessageSquare,
                iconBgClass: "bg-amber-50",
                iconColorClass: "text-amber-700",
                badgeCount: defaulters.length,
                onClick: handleOpenDefaulterWhatsApp,
              },
              {
                id: "export-reports",
                label: "Export Hub",
                icon: FileSpreadsheet,
                iconBgClass: "bg-purple-50",
                iconColorClass: "text-purple-700",
                onClick: () => navigate("/reports"),
              },
            ]}
          />
        ) : (
          <LauncherSectionCard
            title="Faculty Notices & Settings"
            icon={Settings}
            actionLabel="My Profile"
            onActionClick={() => navigate("/settings")}
            items={[
              {
                id: "announcements",
                label: "Class Notices",
                icon: MessageSquare,
                iconBgClass: "bg-rose-50",
                iconColorClass: "text-rose-700",
                onClick: () => navigate("/announcements"),
              },
              {
                id: "faculty-prefs",
                label: "Preferences",
                icon: Sliders,
                iconBgClass: "bg-blue-50",
                iconColorClass: "text-blue-700",
                onClick: () => setIsRoleSettingsOpen(true),
              },
              {
                id: "account-security",
                label: "My Password",
                icon: KeyRound,
                iconBgClass: "bg-emerald-50",
                iconColorClass: "text-emerald-700",
                onClick: () => navigate("/settings"),
              },
              {
                id: "refresh-schedule",
                label: "Sync Classes",
                icon: RefreshCw,
                iconBgClass: "bg-indigo-50",
                iconColorClass: "text-indigo-700",
                onClick: () => loadDashboardMetrics(true),
              },
            ]}
          />
        )}
      </div>

      {/* STRICTLY ISOLATED FACULTY / TEACHER BENTO DETAILS */}
      {isTeacher && (
        <>
          <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Calendar className="text-[#16466f] dark:text-blue-400" size={18} />
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                  Today's Scheduled Classes ({todayClasses.length})
                </h3>
              </div>
              <Link to="/timetable" className="min-h-[36px] inline-flex items-center text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline">
                Full Timetable →
              </Link>
            </div>

            {todayClasses.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 dark:text-slate-500 italic">
                No classes scheduled for you today. Check your weekly timetable for upcoming lectures.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {todayClasses.map((c) => (
                  <div
                    key={c.id}
                    className="p-3.5 bg-slate-50/80 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 flex flex-col justify-between space-y-3"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                        <span className="font-bold text-[#16466f] dark:text-blue-300 flex items-center gap-1 font-mono">
                          <Clock size={12} />
                          {c.start_time?.slice(0, 5)} - {c.end_time?.slice(0, 5)}
                        </span>
                        <Badge variant="blue" size="sm">
                          {c.room_number || "Room 101"}
                        </Badge>
                      </div>
                      <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm">{c.subject}</h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{c.batches?.name || "Assigned Batch"}</p>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-700">
                      <Link to={`/attendance?batchId=${c.batch_id}`} className="flex-1">
                        <Button variant="primary" size="sm" className="w-full text-xs">
                          Take Attendance
                        </Button>
                      </Link>
                      <Link to="/diary" className="flex-1">
                        <Button variant="outline" size="sm" className="w-full text-xs">
                          Write Diary
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {teacherBatches.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <BookOpen size={13} className="text-[#16466f] dark:text-blue-400" />
                    <span className="font-bold">Your Assigned Batches ({teacherBatches.length}):</span>
                  </div>
                  <Link to="/batches" className="min-h-[36px] inline-flex items-center text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline">
                    View All Batches →
                  </Link>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {teacherBatches.map((b) => (
                    <Link
                      key={b.id}
                      to={`/attendance?batchId=${b.id}`}
                      className="min-h-[52px] flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100/80 dark:hover:bg-blue-950/70 text-blue-950 dark:text-blue-100 border border-blue-200 dark:border-blue-800/70 active:scale-[0.99] transition"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{b.name}</div>
                        <div className="text-[11px] text-blue-700 dark:text-blue-300 truncate">{b.course_name}</div>
                      </div>
                      <span className="text-[11px] font-bold text-[#16466f] dark:text-blue-300 shrink-0 ml-2">
                        Mark Attendance →
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="font-extrabold text-[#102f50] dark:text-slate-100 text-sm font-['Manrope'] flex items-center gap-1.5">
                  <BookCheck size={15} className="text-blue-600 dark:text-blue-400" />
                  My Recent Class Diary Entries
                </h3>
                <p className="text-xs text-slate-400 dark:text-slate-500">Your latest syllabus &amp; lecture logs</p>
              </div>
              <Link to="/diary" className="min-h-[36px] text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline inline-flex items-center gap-1">
                Open Diary <ArrowUpRight size={13} />
              </Link>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 mt-3">
              {teacherDiaryLogs.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500 italic">
                  No diary entries logged yet. Record your lecture topics in Class Diary after class.
                </div>
              ) : (
                teacherDiaryLogs.map((dl) => (
                  <div key={dl.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <b className="text-slate-800 dark:text-slate-100">{dl.subject}</b>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                        {dl.batches?.name} • {dl.date}
                      </span>
                    </div>
                    <p className="text-slate-500 dark:text-slate-400 text-[11px] mt-0.5 truncate">
                      {dl.topics_covered || "Topics logged"}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}

      {/* EXECUTIVE / ADMIN / OWNER BENTO DETAILS */}
      {isExecutive && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Attendance Defaulters */}
            <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="min-w-0">
                    <h3 className="font-extrabold text-[#102f50] dark:text-slate-100 text-sm font-['Manrope'] flex items-center gap-1.5">
                      <ShieldAlert size={15} className="text-rose-600 dark:text-rose-400 shrink-0" />
                      <span className="truncate">
                        Attendance Defaulters (&lt;{adminPrefs.attendanceThresholdPct}%)
                      </span>
                    </h3>
                    <p className="text-xs text-slate-400 dark:text-slate-500">
                      Students flagged below mandatory threshold
                    </p>
                  </div>
                  <Badge variant={defaulters.length > 0 ? "red" : "green"} size="sm">
                    {defaulters.length} Flagged
                  </Badge>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 mt-3">
                  {defaulters.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400 dark:text-slate-500 italic">
                      Excellent! All enrolled students maintain compliance above {adminPrefs.attendanceThresholdPct}%.
                    </div>
                  ) : (
                    defaulters.map((d) => (
                      <div key={d.student_id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <b className="text-slate-800 dark:text-slate-100 block truncate">{d.student_name}</b>
                          <span className="text-slate-400 dark:text-slate-500 font-mono text-[11px] block truncate">
                            {d.admission_no} • {d.batch_name}
                          </span>
                        </div>
                        <Badge variant="red" size="sm">
                          {d.percentage.toFixed(1)}%
                        </Badge>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleOpenDefaulterWhatsApp}
                  className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  <MessageSquare size={13} />
                  <span>WhatsApp Defaulters ({defaulters.length})</span>
                </button>
                <Link to="/attendance" className="min-h-[36px] inline-flex items-center text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline">
                  Audit Attendance Register →
                </Link>
              </div>
            </div>

            {/* Lectures & Diary */}
            <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="min-w-0">
                    <h3 className="font-extrabold text-[#102f50] dark:text-slate-100 text-sm font-['Manrope'] flex items-center gap-1.5">
                      <BookCheck size={15} className="text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="truncate">
                        {periodInfo.isSingleDay
                          ? periodInfo.isHistorical
                            ? `${periodInfo.periodLabel} Lectures & Diary`
                            : "Today's Lectures & Diary"
                          : `Lectures & Diary (${periodInfo.periodLabel})`}
                      </span>
                    </h3>
                    <p className="text-xs text-slate-400 dark:text-slate-500">Logged class topics &amp; syllabus progress</p>
                  </div>
                  <Link to="/diary" className="min-h-[36px] text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline inline-flex items-center gap-1 shrink-0">
                    Diary <ArrowUpRight size={13} />
                  </Link>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 mt-3">
                  {todayDiaryLogs.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400 dark:text-slate-500 italic">
                      No class diary logs submitted for this period. Teachers submit entries after concluding lectures.
                    </div>
                  ) : (
                    todayDiaryLogs.map((dl) => (
                      <div key={dl.id} className="py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <b className="text-slate-800 dark:text-slate-100 truncate">{dl.subject}</b>
                          <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">{dl.batches?.name}</span>
                        </div>
                        <p className="text-slate-500 dark:text-slate-400 text-[11px] mt-0.5 truncate">
                          {dl.topics_covered || "Topics not specified"}
                        </p>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500">Faculty: {dl.teachers?.full_name}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-right">
                <Link to="/diary" className="min-h-[36px] inline-flex items-center text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline">
                  Inspect Full Syllabus Progress →
                </Link>
              </div>
            </div>
          </div>

          {/* Recent Collections Ledger — strictly Executive only */}
          <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-extrabold text-[#102f50] dark:text-slate-100 text-sm font-['Manrope']">
                  Recent Fee Collections
                </h3>
                <p className="text-xs text-slate-400 dark:text-slate-500">Audited student payment transactions</p>
              </div>
              <Link to="/fees" className="min-h-[36px] text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline inline-flex items-center gap-1">
                Ledger <ArrowUpRight size={13} />
              </Link>
            </div>

            {recentPayments.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 dark:text-slate-500 italic">
                No fee payments recorded recently.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
                {recentPayments.map((p) => (
                  <div key={p.id} className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-700/80 text-xs">
                    <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                      {(p.students as any)?.full_name || "Student"}
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                      {p.receipt_no} • {p.payment_mode?.toUpperCase()}
                    </div>
                    <div className={`mt-2 font-bold tabular-nums ${p.is_reversal ? "text-rose-600 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                      {p.is_reversal ? "- " : "+ "}₹{Number(p.amount).toLocaleString("en-IN")}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <WhatsAppNotificationModal
            isOpen={whatsappModalData.isOpen}
            onClose={() => setWhatsappModalData((prev) => ({ ...prev, isOpen: false }))}
            type="fee_reminder"
            targets={whatsappModalData.targets}
            onSuccess={(count) => {
              setNotice({
                type: "success",
                message: `${count} WhatsApp fee reminder(s) successfully queued for dispatch.`,
              });
            }}
          />
        </>
      )}
    </div>
  );
};
