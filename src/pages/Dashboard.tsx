import React, { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Users,
  GraduationCap,
  ClipboardCheck,
  BookOpen,
  ShieldAlert,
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
  RefreshCw,
  AlertTriangle,
} from "lucide-react";
import { Badge, AlertNotice, Button } from "../components/common";
import {
  WaveHeroCard,
  MiniDonutRing,
  DualKpiRow,
  RemarkStrip,
  LauncherSectionCard,
  BentoSkeleton,
} from "../components/hub";
import { DashboardRoleSettingsPanel } from "../components/dashboard/DashboardRoleSettingsPanel";
import { InstituteOnboardingWizard } from "../components/onboarding/InstituteOnboardingWizard";
import { TeacherDashboardSection } from "../components/dashboard/TeacherDashboardSection";
import { AdminDashboardSection } from "../components/dashboard/AdminDashboardSection";
import { ManagerDashboardSection } from "../components/dashboard/ManagerDashboardSection";
import {
  ExecutiveDashboardSection,
  type DailyFeeTrendPoint,
} from "../components/dashboard/ExecutiveDashboardSection";
import type { NotificationTarget } from "../components/whatsapp/WhatsAppNotificationModal";
import { useAuth } from "../hooks/useAuth";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { attendanceService } from "../services/attendanceService";
import { settingsService } from "../services/settingsService";
import { getQueryCache, setQueryCache, invalidateQueryCache } from "../utils/queryCache";
import { getLocalIsoDate } from "../utils/dateHelpers";
import {
  getRoleSpecification,
  canUseRolePreviewFallback,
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

function build7DayFeeTrend(rows: Array<{ payment_date: string; amount: number; is_reversal?: boolean }>): DailyFeeTrendPoint[] {
  const days: DailyFeeTrendPoint[] = [];
  const totals: Record<string, number> = {};
  rows.forEach((r) => {
    if (r.is_reversal) return;
    const key = (r.payment_date || "").slice(0, 10);
    if (key) {
      totals[key] = (totals[key] || 0) + (Number(r.amount) || 0);
    }
  });

  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const iso = getLocalIsoDate(d);
    const label = new Intl.DateTimeFormat("en-IN", { weekday: "short" }).format(d).slice(0, 2);
    days.push({
      date: iso,
      label,
      amount: totals[iso] || 0,
    });
  }
  return days;
}

export const Dashboard: React.FC = () => {
  const { role, user, impersonation } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const hasLoadedOnceRef = useRef(false);
  const requestSeqRef = useRef(0);
  const [selectedPeriod, setSelectedPeriod] = useState<DashboardPeriod>("today");
  const [isRoleSettingsOpen, setIsRoleSettingsOpen] = useState(false);

  const roleSpec = getRoleSpecification(role);
  const [adminPrefs, setAdminPrefs] = useState<AdminGovernanceSettings>(() => getAdminSettings());
  const [teacherPrefs, setTeacherPrefs] = useState<TeacherWorkspaceSettings>(() => getTeacherSettings());

  const getPeriodInfo = () => {
    const today = getLocalIsoDate();
    const dToday = new Date();

    if (selectedPeriod === "today") {
      return { startDate: today, endDate: today, periodLabel: "Today", isHistorical: false, isSingleDay: true };
    }
    if (selectedPeriod === "yesterday") {
      const dYest = new Date();
      dYest.setDate(dYest.getDate() - 1);
      const yestStr = getLocalIsoDate(dYest);
      return { startDate: yestStr, endDate: yestStr, periodLabel: "Yesterday", isHistorical: true, isSingleDay: true };
    }
    if (selectedPeriod === "week") {
      const dWeek = new Date();
      dWeek.setDate(dWeek.getDate() - 6);
      return { startDate: getLocalIsoDate(dWeek), endDate: today, periodLabel: "This Week", isHistorical: true, isSingleDay: false };
    }
    if (selectedPeriod === "month") {
      const dMonth = new Date(dToday.getFullYear(), dToday.getMonth(), 1);
      return { startDate: getLocalIsoDate(dMonth), endDate: today, periodLabel: "This Month", isHistorical: true, isSingleDay: false };
    }
    return { startDate: "2026-04-01", endDate: "2027-03-31", periodLabel: "Session 2026-27", isHistorical: false, isSingleDay: false };
  };

  const periodInfo = getPeriodInfo();
  const isTeacher = role === "teacher";
  const isOwner = role === "admin";
  const isAdmin = role === "admin";
  const isManager = role === "manager";
  const isExecutive = isOwner || isAdmin || isManager;

  const [studentCount, setStudentCount] = useState<number>(0);
  const [teacherCount, setTeacherCount] = useState<number>(0);
  const [batchCount, setBatchCount] = useState<number>(0);
  const [todayAttendance, setTodayAttendance] = useState({
    present: 0,
    absent: 0,
    late: 0,
    total: 0,
    percentage: 100,
  });

  const [defaulters, setDefaulters] = useState<AttendanceDefaulter[]>([]);
  const [todayDiaryLogs, setTodayDiaryLogs] = useState<any[]>([]);
  const [recentPayments, setRecentPayments] = useState<any[]>([]);
  const [feeTrend7d, setFeeTrend7d] = useState<DailyFeeTrendPoint[]>(() => build7DayFeeTrend([]));
  const [pendingEnquiriesCount, setPendingEnquiriesCount] = useState(0);
  const [pendingFeesCount, setPendingFeesCount] = useState(0);

  const [teacherBatches, setTeacherBatches] = useState<any[]>([]);
  const [todayClasses, setTodayClasses] = useState<any[]>([]);
  const [teacherDiaryLogs, setTeacherDiaryLogs] = useState<any[]>([]);
  const [teacherAttendance, setTeacherAttendance] = useState({ present: 0, total: 0, percentage: 100 });

  const [whatsappModalData, setWhatsappModalData] = useState<{
    isOpen: boolean;
    targets: NotificationTarget[];
  }>({ isOpen: false, targets: [] });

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
    void settingsService.syncWorkspacePreferences();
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
    const reqId = ++requestSeqRef.current;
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
          setFeeTrend7d(d.feeTrend7d || build7DayFeeTrend([]));
          setPendingEnquiriesCount(d.pendingEnquiriesCount ?? 0);
          setPendingFeesCount(d.pendingFeesCount ?? 0);
        }
        hasLoadedOnceRef.current = true;
        setLoading(false);
        setLoadError(null);
        if (cached.isFresh) return;
      }
    }

    if (!hasLoadedOnceRef.current) setLoading(true);
    setLoadError(null);

    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      hasLoadedOnceRef.current = true;
      return;
    }

    try {
      const { startDate, endDate, isHistorical, isSingleDay } = getPeriodInfo();

      if (role === "teacher") {
        setRecentPayments([]);
        setDefaulters([]);

        if (!user?.id) {
          hasLoadedOnceRef.current = true;
          setLoading(false);
          return;
        }

        let { data: tRow, error: tErr } = await supabase
          .from("teachers")
          .select("id, full_name")
          .eq("profile_id", user.id)
          .maybeSingle();

        if (reqId !== requestSeqRef.current) return;
        if (tErr) throw tErr;

        if (!tRow && canUseRolePreviewFallback(impersonation)) {
          const { data: fallbackTeacher } = await supabase
            .from("teachers")
            .select("id, full_name")
            .eq("is_active", true)
            .order("created_at", { ascending: true })
            .limit(1)
            .maybeSingle();
          if (reqId !== requestSeqRef.current) return;
          if (fallbackTeacher) {
            tRow = fallbackTeacher;
          }
        }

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

        const [{ data: tb }, { data: todaySlots }, { data: mySessionRows }] = await Promise.all([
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
            .from("class_sessions")
            .select("id, subject, session_date, batches(name), class_diaries(id, chapter_name, topics_covered)")
            .eq("teacher_id", tRow.id)
            .order("session_date", { ascending: false })
            .limit(6),
        ]);

        if (reqId !== requestSeqRef.current) return;
        const batchesList = (tb || []).map((x: any) => x.batches).filter(Boolean);
        const batchIds = batchesList.map((b: any) => b.id).filter(Boolean);
        const myDiaries = (mySessionRows || [])
          .map((s: any) => {
            const d = Array.isArray(s.class_diaries) ? s.class_diaries[0] : s.class_diaries;
            if (!d && !s.subject) return null;
            return {
              id: d?.id || s.id,
              subject: s.subject,
              topics_covered: d?.topics_covered || d?.chapter_name || "Lecture session recorded",
              date: s.session_date,
              batches: s.batches,
            };
          })
          .filter(Boolean);
        setTeacherBatches(batchesList);
        setTodayClasses(todaySlots || []);
        setTeacherDiaryLogs(myDiaries);

        let nextTeacherAttendance = { present: 0, total: 0, percentage: 100 };
        if (batchIds.length > 0) {
          const { data: rpcAtt, error: rpcAttErr } = await supabase.rpc(
            "get_dashboard_attendance_summary",
            {
              p_start_date: startDate,
              p_end_date: endDate,
              p_batch_ids: batchIds,
            }
          );

          if (reqId !== requestSeqRef.current) return;
          if (!rpcAttErr && rpcAtt && typeof rpcAtt === "object") {
            const presentCount = Number((rpcAtt as any).present || 0);
            const totalRecords = Number((rpcAtt as any).total || 0);
            nextTeacherAttendance = {
              present: presentCount,
              total: totalRecords,
              percentage: totalRecords > 0 ? (presentCount / totalRecords) * 100 : 100,
            };
          } else {
            const { data: mySessions } = await supabase
              .from("attendance_sessions")
              .select("id, session_date, attendance_records(status)")
              .in("batch_id", batchIds)
              .gte("session_date", startDate)
              .lte("session_date", endDate);

            if (reqId !== requestSeqRef.current) return;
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
        }
        setTeacherAttendance(nextTeacherAttendance);
        setQueryCache(cacheKey, {
          teacherBatches: batchesList,
          todayClasses: todaySlots || [],
          teacherDiaryLogs: myDiaries || [],
          teacherAttendance: nextTeacherAttendance,
        });
        return;
      }

      if (!isExecutive) return;

      const d7Start = new Date();
      d7Start.setDate(d7Start.getDate() - 6);
      const sevenDaysAgo = getLocalIsoDate(d7Start);

      const [
        { count: sCount },
        { count: tCount },
        { count: bCount },
        defaultersRes,
        rpcAttendanceRes,
        { data: periodPayments },
        { data: diarySessionRows },
        { data: trendPayments },
        { count: newEnqCount },
        { count: unpaidFeesCount },
      ] = await Promise.all([
        supabase.from("students").select("id", { count: "exact", head: true }).eq("status", "active"),
        supabase.from("teachers").select("id", { count: "exact", head: true }).eq("is_active", true),
        supabase.from("batches").select("id", { count: "exact", head: true }),
        attendanceService.getAttendanceDefaulters(threshold).catch(() => []),
        supabase
          .rpc("get_dashboard_attendance_summary", {
            p_start_date: startDate,
            p_end_date: endDate,
            p_batch_ids: null,
          })
          .then(
            (res) => res,
            () => ({ data: null, error: true })
          ),
        supabase
          .from("fee_payments")
          .select("id, amount, receipt_no, payment_mode, payment_date, is_reversal, students(full_name)")
          .lte("payment_date", endDate)
          .order("payment_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(5),
        supabase
          .from("class_sessions")
          .select("id, subject, session_date, batches(name), teachers(full_name), class_diaries(id, chapter_name, topics_covered)")
          .gte("session_date", startDate)
          .lte("session_date", endDate)
          .order("session_date", { ascending: false })
          .limit(5),
        supabase
          .from("fee_payments")
          .select("payment_date, amount, is_reversal")
          .gte("payment_date", sevenDaysAgo),
        supabase.from("admission_enquiries").select("id", { count: "exact", head: true }).eq("status", "new"),
        supabase.from("fee_records").select("id", { count: "exact", head: true }).neq("status", "paid"),
      ]);

      if (reqId !== requestSeqRef.current) return;
      const nextSCount = sCount ?? 0;
      const nextTCount = tCount ?? 0;
      const nextBCount = bCount ?? 0;
      const nextDefaulters = defaultersRes.slice(0, 5);
      const nextDiaryLogs = (diarySessionRows || [])
        .map((s: any) => {
          const d = Array.isArray(s.class_diaries) ? s.class_diaries[0] : s.class_diaries;
          if (!d && !s.subject) return null;
          return {
            id: d?.id || s.id,
            subject: s.subject,
            topics_covered: d?.topics_covered || d?.chapter_name || "Lecture session recorded",
            date: s.session_date,
            batches: s.batches,
            teachers: s.teachers,
          };
        })
        .filter(Boolean);
      const nextTrend = build7DayFeeTrend(trendPayments || []);
      const nextEnqCount = newEnqCount ?? 0;
      const nextUnpaidFees = unpaidFeesCount ?? 0;

      setStudentCount(nextSCount);
      setTeacherCount(nextTCount);
      setBatchCount(nextBCount);
      setDefaulters(nextDefaulters);
      setTodayDiaryLogs(nextDiaryLogs);
      setFeeTrend7d(nextTrend);
      setPendingEnquiriesCount(nextEnqCount);
      setPendingFeesCount(nextUnpaidFees);

      let nextTodayAttendance = {
        present: 0,
        absent: 0,
        late: 0,
        total: 0,
        percentage: isHistorical && isSingleDay ? 0 : 100,
      };

      if (!rpcAttendanceRes?.error && rpcAttendanceRes?.data && typeof rpcAttendanceRes.data === "object") {
        const p = Number((rpcAttendanceRes.data as any).present || 0);
        const a = Number((rpcAttendanceRes.data as any).absent || 0);
        const l = Number((rpcAttendanceRes.data as any).late || 0);
        const tot = Number((rpcAttendanceRes.data as any).total || 0);
        if (tot > 0) {
          nextTodayAttendance = {
            present: p,
            absent: a,
            late: l,
            total: tot,
            percentage: (p / tot) * 100,
          };
        }
      } else {
        const { data: periodSessions } = await supabase
          .from("attendance_sessions")
          .select("id, session_date, attendance_records(status)")
          .gte("session_date", startDate)
          .lte("session_date", endDate);
        if (reqId !== requestSeqRef.current) return;
        if (periodSessions && periodSessions.length > 0) {
          let p = 0;
          let a = 0;
          let l = 0;
          let tot = 0;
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
      }
      setTodayAttendance(nextTodayAttendance);

      const nextRecentPayments = periodPayments || [];
      setRecentPayments(nextRecentPayments);

      setQueryCache(cacheKey, {
        studentCount: nextSCount,
        teacherCount: nextTCount,
        batchCount: nextBCount,
        defaulters: nextDefaulters,
        todayDiaryLogs: nextDiaryLogs,
        todayAttendance: nextTodayAttendance,
        recentPayments: nextRecentPayments,
        feeTrend7d: nextTrend,
        pendingEnquiriesCount: nextEnqCount,
        pendingFeesCount: nextUnpaidFees,
      });
    } catch (err: any) {
      if (reqId !== requestSeqRef.current) return;
      console.error("Error loading dashboard metrics:", err);
      setLoadError(err?.message || "Unable to fetch latest campus metrics.");
    } finally {
      if (reqId === requestSeqRef.current) {
        hasLoadedOnceRef.current = true;
        setLoading(false);
      }
    }
  };

  if (loading && !hasLoadedOnceRef.current) {
    return <BentoSkeleton />;
  }

  const activeAttendance = isTeacher ? teacherAttendance : todayAttendance;
  const activeAbsent = isTeacher
    ? Math.max(0, teacherAttendance.total - teacherAttendance.present)
    : todayAttendance.absent;
  const attendancePct = activeAttendance.total > 0 ? activeAttendance.percentage : 0;
  const hourNow = new Date().getHours();
  const timeGreeting = hourNow < 12 ? "Good Morning" : hourNow < 17 ? "Good Afternoon" : "Good Evening";
  const firstName = (user?.full_name || "Admin").split(" ")[0];

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      {notice && (
        <AlertNotice type={notice.type} message={notice.message} onDismiss={() => setNotice(null)} />
      )}

      {loadError && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle size={16} className="shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => loadDashboardMetrics(true)}>
            Retry
          </Button>
        </div>
      )}

      {/* Header + Period Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-0.5">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope'] tracking-tight">
              {timeGreeting}, {firstName}
            </h1>
            <Badge variant={isTeacher ? "amber" : "blue"} size="sm">
              {roleSpec.shortBadge}
            </Badge>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {roleSpec.displayTitle} • {activeAttendance.present}/{activeAttendance.total} marked
            {isExecutive
              ? ` • ${defaulters.length} defaulters (<${adminPrefs.attendanceThresholdPct}%)`
              : ` • ${teacherBatches.length} assigned batches`}
          </p>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <div className="inline-flex items-center p-1 rounded-xl bg-white dark:bg-[#111c2e] border border-slate-200 dark:border-slate-800 shadow-sm shrink-0">
            {PERIOD_OPTIONS.map((pill) => {
              const active = selectedPeriod === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setSelectedPeriod(pill.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                    active
                      ? "bg-[#102f50] dark:bg-blue-600 text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setIsRoleSettingsOpen((v) => !v)}
            className={`min-h-[40px] sm:min-h-0 sm:h-[42px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition shrink-0 whitespace-nowrap ${
              isRoleSettingsOpen
                ? "bg-[#16466f] text-white border border-[#16466f]"
                : "bg-white dark:bg-[#111c2e] border border-slate-200 dark:border-slate-800 text-[#16466f] dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm"
            }`}
          >
            <Sliders size={13} />
            <span>{isTeacher ? "Faculty Settings" : "Admin Settings"}</span>
          </button>
        </div>
      </div>

      {isRoleSettingsOpen && (
        <DashboardRoleSettingsPanel
          role={role}
          isTeacher={isTeacher}
          isExecutive={isExecutive}
          roleSpec={roleSpec}
          adminPrefs={adminPrefs}
          setAdminPrefs={setAdminPrefs}
          teacherPrefs={teacherPrefs}
          setTeacherPrefs={setTeacherPrefs}
          onSaveAdminPrefs={handleSaveAdminPrefs}
          onSaveTeacherPrefs={handleSaveTeacherPrefs}
        />
      )}

      {isExecutive && <InstituteOnboardingWizard mode="dashboard" canManage={true} />}

      {/* Compact Hero + Dual KPI Strip */}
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
                  selectedPeriod === "today" ? "Today" : selectedPeriod === "week" ? "7d" : "Month"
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

      {/* Categorized 3-Column Launchers */}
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
                    iconBgClass: "bg-emerald-50 dark:bg-emerald-950/50",
                    iconColorClass: "text-emerald-700 dark:text-emerald-300",
                    onClick: () => navigate("/attendance"),
                  },
                  {
                    id: "diary",
                    label: "Write Diary",
                    icon: BookCheck,
                    iconBgClass: "bg-amber-50 dark:bg-amber-950/50",
                    iconColorClass: "text-amber-700 dark:text-amber-300",
                    onClick: () => navigate("/diary"),
                  },
                  {
                    id: "batches",
                    label: "My Batches",
                    icon: BookOpen,
                    iconBgClass: "bg-blue-50 dark:bg-blue-950/50",
                    iconColorClass: "text-blue-700 dark:text-blue-300",
                    badgeCount: teacherBatches.length,
                    onClick: () => navigate("/batches"),
                  },
                  {
                    id: "timetable",
                    label: "My Timetable",
                    icon: Clock,
                    iconBgClass: "bg-indigo-50 dark:bg-indigo-950/50",
                    iconColorClass: "text-indigo-700 dark:text-indigo-300",
                    badgeCount: todayClasses.length,
                    onClick: () => navigate("/timetable"),
                  },
                ]
              : [
                  {
                    id: "admit-student",
                    label: "Admit Student",
                    icon: Users,
                    iconBgClass: "bg-blue-50 dark:bg-blue-950/50",
                    iconColorClass: "text-blue-700 dark:text-blue-300",
                    badgeCount: studentCount,
                    onClick: () => navigate("/students"),
                  },
                  {
                    id: "enquiries",
                    label: "Walk-In Leads",
                    icon: UserPlus,
                    iconBgClass: "bg-indigo-50 dark:bg-indigo-950/50",
                    iconColorClass: "text-indigo-700 dark:text-indigo-300",
                    onClick: () => navigate("/enquiries"),
                  },
                  {
                    id: "roll-call",
                    label: "Take Roll Call",
                    icon: ClipboardCheck,
                    iconBgClass: "bg-emerald-50 dark:bg-emerald-950/50",
                    iconColorClass: "text-emerald-700 dark:text-emerald-300",
                    onClick: () => navigate("/attendance"),
                  },
                  {
                    id: "batches",
                    label: "Batches",
                    icon: BookOpen,
                    iconBgClass: "bg-amber-50 dark:bg-amber-950/50",
                    iconColorClass: "text-amber-700 dark:text-amber-300",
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
                    iconBgClass: "bg-amber-50 dark:bg-amber-950/50",
                    iconColorClass: "text-amber-700 dark:text-amber-300",
                    onClick: () => navigate("/materials/homework"),
                  },
                  {
                    id: "upload-materials",
                    label: "Upload Notes",
                    icon: FolderDown,
                    iconBgClass: "bg-indigo-50 dark:bg-indigo-950/50",
                    iconColorClass: "text-indigo-700 dark:text-indigo-300",
                    onClick: () => navigate("/materials"),
                  },
                  {
                    id: "doubt-desk",
                    label: "Doubt Desk",
                    icon: HelpCircle,
                    iconBgClass: "bg-sky-50 dark:bg-sky-950/50",
                    iconColorClass: "text-sky-700 dark:text-sky-300",
                    onClick: () => navigate("/materials/doubts"),
                  },
                  {
                    id: "exams",
                    label: "Exams & Marks",
                    icon: Award,
                    iconBgClass: "bg-purple-50 dark:bg-purple-950/50",
                    iconColorClass: "text-purple-700 dark:text-purple-300",
                    onClick: () => navigate("/academics"),
                  },
                ]
              : [
                  {
                    id: "teachers",
                    label: "Faculty Roster",
                    icon: GraduationCap,
                    iconBgClass: "bg-violet-50 dark:bg-violet-950/50",
                    iconColorClass: "text-violet-700 dark:text-violet-300",
                    badgeCount: teacherCount,
                    onClick: () => navigate("/teachers"),
                  },
                  {
                    id: "exams",
                    label: "Exams & Marks",
                    icon: Award,
                    iconBgClass: "bg-purple-50 dark:bg-purple-950/50",
                    iconColorClass: "text-purple-700 dark:text-purple-300",
                    onClick: () => navigate("/academics"),
                  },
                  {
                    id: "timetable",
                    label: "Timetable",
                    icon: Clock,
                    iconBgClass: "bg-sky-50 dark:bg-sky-950/50",
                    iconColorClass: "text-sky-700 dark:text-sky-300",
                    onClick: () => navigate("/timetable"),
                  },
                  {
                    id: "announcements",
                    label: "Broadcast",
                    icon: MessageSquare,
                    iconBgClass: "bg-rose-50 dark:bg-rose-950/50",
                    iconColorClass: "text-rose-700 dark:text-rose-300",
                    onClick: () => navigate("/announcements"),
                  },
                ]
          }
        />

        {isExecutive ? (
          <LauncherSectionCard
            title="Admin Control & System Governance"
            icon={Settings}
            actionLabel="All Settings"
            onActionClick={() => navigate("/settings")}
            items={[
              {
                id: "finance-desk",
                label: "Finance Dashboard",
                icon: IndianRupee,
                iconBgClass: "bg-emerald-50 dark:bg-emerald-950/50",
                iconColorClass: "text-emerald-700 dark:text-emerald-300",
                onClick: () => navigate("/finance"),
              },
              {
                id: "user-logins",
                label: "User Logins",
                icon: KeyRound,
                iconBgClass: "bg-blue-50 dark:bg-blue-950/50",
                iconColorClass: "text-blue-700 dark:text-blue-300",
                onClick: () => navigate("/settings/users"),
              },
              {
                id: "whatsapp-defaulters",
                label: "WhatsApp Alert",
                icon: MessageSquare,
                iconBgClass: "bg-amber-50 dark:bg-amber-950/50",
                iconColorClass: "text-amber-700 dark:text-amber-300",
                badgeCount: defaulters.length,
                onClick: handleOpenDefaulterWhatsApp,
              },
              {
                id: "export-reports",
                label: "Export Hub",
                icon: FileSpreadsheet,
                iconBgClass: "bg-purple-50 dark:bg-purple-950/50",
                iconColorClass: "text-purple-700 dark:text-purple-300",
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
                iconBgClass: "bg-rose-50 dark:bg-rose-950/50",
                iconColorClass: "text-rose-700 dark:text-rose-300",
                onClick: () => navigate("/announcements"),
              },
              {
                id: "faculty-prefs",
                label: "Preferences",
                icon: Sliders,
                iconBgClass: "bg-blue-50 dark:bg-blue-950/50",
                iconColorClass: "text-blue-700 dark:text-blue-300",
                onClick: () => setIsRoleSettingsOpen(true),
              },
              {
                id: "account-security",
                label: "My Password",
                icon: KeyRound,
                iconBgClass: "bg-emerald-50 dark:bg-emerald-950/50",
                iconColorClass: "text-emerald-700 dark:text-emerald-300",
                onClick: () => navigate("/settings"),
              },
              {
                id: "refresh-schedule",
                label: "Sync Classes",
                icon: RefreshCw,
                iconBgClass: "bg-indigo-50 dark:bg-indigo-950/50",
                iconColorClass: "text-indigo-700 dark:text-indigo-300",
                onClick: () => loadDashboardMetrics(true),
              },
            ]}
          />
        )}
      </div>

      {isTeacher && (
        <TeacherDashboardSection
          todayClasses={todayClasses}
          teacherBatches={teacherBatches}
          teacherDiaryLogs={teacherDiaryLogs}
        />
      )}

      {isManager && (
        <ManagerDashboardSection
          studentCount={studentCount}
          batchCount={batchCount}
          todayAttendance={todayAttendance}
          attendanceThresholdPct={adminPrefs.attendanceThresholdPct}
          defaulters={defaulters}
          todayDiaryLogs={todayDiaryLogs}
          pendingEnquiriesCount={pendingEnquiriesCount}
          periodLabel={periodInfo.periodLabel}
        />
      )}

      {isAdmin && (
        <AdminDashboardSection
          studentCount={studentCount}
          batchCount={batchCount}
          todayAttendance={todayAttendance}
          attendanceThresholdPct={adminPrefs.attendanceThresholdPct}
          defaulters={defaulters}
          todayDiaryLogs={todayDiaryLogs}
          pendingEnquiriesCount={pendingEnquiriesCount}
          periodLabel={periodInfo.periodLabel}
        />
      )}

      {isOwner && (
        <ExecutiveDashboardSection
          studentCount={studentCount}
          batchCount={batchCount}
          todayAttendance={todayAttendance}
          attendanceThresholdPct={adminPrefs.attendanceThresholdPct}
          defaulters={defaulters}
          todayDiaryLogs={todayDiaryLogs}
          recentPayments={recentPayments}
          feeTrend7d={feeTrend7d}
          pendingEnquiriesCount={pendingEnquiriesCount}
          pendingFeesCount={pendingFeesCount}
          periodLabel={periodInfo.periodLabel}
          isHistorical={periodInfo.isHistorical}
          isSingleDay={periodInfo.isSingleDay}
          onOpenDefaulterWhatsApp={handleOpenDefaulterWhatsApp}
          whatsappModalData={whatsappModalData}
          onCloseWhatsappModal={() => setWhatsappModalData((prev) => ({ ...prev, isOpen: false }))}
          onWhatsappSuccess={(count) => {
            setNotice({
              type: "success",
              message: `${count} WhatsApp fee reminder(s) successfully queued for dispatch.`,
            });
          }}
        />
      )}
    </div>
  );
};
