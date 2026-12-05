import React, { useEffect, useState, useTransition } from "react";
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
  Plus,
  TrendingUp,
} from "lucide-react";
import { StatCard, Button, Badge, AlertNotice } from "../components/common";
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
  const [, startTransition] = useTransition();
  const [loading, setLoading] = useState(true);
  const [selectedPeriod, setSelectedPeriod] = useState<DashboardPeriod>("today");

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
  const isExecutive = role === "owner" || role === "admin" || role === "super_admin";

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
      loadDashboardMetrics();
    };
    window.addEventListener("pc:refresh", onRefresh);
    return () => window.removeEventListener("pc:refresh", onRefresh);
  }, [user?.id, role, selectedPeriod]);

  const loadDashboardMetrics = async () => {
    setLoading(true);

    if (!isSupabaseConfigured || !supabase) {
      setStudentCount(0);
      setTeacherCount(0);
      setBatchCount(0);
      setTodayAttendance({ present: 0, absent: 0, late: 0, total: 0, percentage: 0 });
      setTeacherBatches([]);
      setTodayClasses([]);
      setTeacherDiaryLogs([]);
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
          setTeacherAttendance({
            present: presentCount,
            total: totalRecords,
            percentage: totalRecords > 0 ? (presentCount / totalRecords) * 100 : 100,
          });
        } else {
          setTeacherAttendance({ present: 0, total: 0, percentage: 100 });
        }

        setLoading(false);
        return;
      }

      // Executive (Owner / Admin / Super Admin) load
      if (!isExecutive) {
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
        attendanceService.getAttendanceDefaulters(75.0).catch(() => []),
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

      setStudentCount(sCount ?? 0);
      setTeacherCount(tCount ?? 0);
      setBatchCount(bCount ?? 0);
      setDefaulters(defaultersRes.slice(0, 5));
      setTodayDiaryLogs(diaryRows || []);

      let p = 0;
      let a = 0;
      let l = 0;
      let tot = 0;
      if (periodSessions && periodSessions.length > 0) {
        periodSessions.forEach((sess: any) => {
          (sess.attendance_records || []).forEach((r: any) => {
            tot++;
            if (r.status === "present") p++;
            else if (r.status === "absent") a++;
            else if (r.status === "late") l++;
          });
        });
        setTodayAttendance({
          present: p,
          absent: a,
          late: l,
          total: tot,
          percentage: tot > 0 ? (p / tot) * 100 : 100,
        });
      } else {
        setTodayAttendance({
          present: 0,
          absent: 0,
          late: 0,
          total: 0,
          percentage: isHistorical && isSingleDay ? 0 : 100,
        });
      }

      if (periodPayments && periodPayments.length > 0) {
        setRecentPayments(periodPayments.slice(0, 5));
      } else {
        const { data: recents } = await supabase
          .from("fee_payments")
          .select("id, amount, receipt_no, payment_mode, payment_date, is_reversal, students(full_name)")
          .lte("payment_date", endDate)
          .order("payment_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(5);
        setRecentPayments(recents || []);
      }

      // Warm up fee summary cache quietly for executive navigation without exposing unused state
      await feesService.getFeeSummary().catch(() => null);
    } catch (err) {
      console.error("Error loading dashboard metrics:", err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <BentoSkeleton />;
  }

  const attendancePct =
    todayAttendance.total > 0 ? todayAttendance.percentage : 0;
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

      {/* Dynamic Greeting + Period Switcher Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-0.5">
        <div>
          <h1 className="text-base sm:text-lg font-extrabold text-slate-900 font-['Manrope']">
            {timeGreeting}, {firstName}
          </h1>
          <p className="text-[11px] text-slate-500">
            {todayAttendance.present}/{todayAttendance.total} marked • {defaulters.length} defaulters
          </p>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {PERIOD_OPTIONS.map((pill) => {
          const active = selectedPeriod === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => startTransition(() => setSelectedPeriod(pill.id))}
              className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition shrink-0 ${
                active
                  ? "bg-white border-2 border-emerald-500 text-slate-900 shadow-xs"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {pill.label}
            </button>
          );
        })}
        </div>
      </div>

      {/* Bento Row 1: Hero Card + Dual KPIs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-7">
          <WaveHeroCard
            avatarUrl="/logo.webp"
            avatarFallback="PC"
            isOnline={true}
            title="Pradeep Classes"
            badgeText={
              isTeacher
                ? "FACULTY WORKSPACE"
                : isExecutive
                ? "EXECUTIVE SUITE"
                : "ADMIN OPERATIONS"
            }
            metaLines={[
              { label: "Active Students", value: `${studentCount} • Batches: ${batchCount}`, tone: "accent" },
              { label: "Faculty Staff", value: `${teacherCount} Active`, tone: "success" },
            ]}
            rightLegend={[
              { label: "P", value: todayAttendance.present, dotColor: "#22c55e" },
              { label: "Ab", value: todayAttendance.absent, dotColor: "#f43f5e" },
            ]}
            donut={
              <MiniDonutRing
                segments={[
                  { value: todayAttendance.present, color: "#22c55e", label: "P" },
                  { value: todayAttendance.absent, color: "#f43f5e", label: "Ab" },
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
              footerRight: `${todayAttendance.present}/${todayAttendance.total} present`,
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
                    dueLabel: "Defaulters",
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
                    dueLabel: "Defaulters",
                    dueValue: `${defaulters.length}`,
                    ctaLabel: "Roll Call",
                    onCtaClick: () => navigate("/attendance"),
                  }
            }
          />
        </div>
      </div>

      {/* Compact Alert Strip */}
      <RemarkStrip
        left={{
          icon: ShieldAlert,
          label: "Defaulters (<75%):",
          value: `${defaulters.length} flagged`,
          onClick: () => navigate("/attendance"),
        }}
        right={{
          icon: BookCheck,
          label: "Class Diary:",
          value: `${todayDiaryLogs.length} logged`,
          onClick: () => navigate("/diary"),
        }}
      />

      {/* Bento Row 3: Categorized 4-Column Quick Launchers (Strict RBAC Preserved) */}
      <div className={`grid grid-cols-1 md:grid-cols-2 ${isExecutive ? "xl:grid-cols-3" : ""} gap-4`}>
      <LauncherSectionCard
        title="Daily Operations"
        icon={ClipboardCheck}
        actionLabel="Attendance"
        onActionClick={() => navigate("/attendance")}
        items={
          isTeacher
            ? [
                {
                  id: "roll-call",
                  label: "Roll Call",
                  icon: ClipboardCheck,
                  iconBgClass: "bg-emerald-50",
                  iconColorClass: "text-emerald-700",
                  onClick: () => navigate("/attendance"),
                },
                {
                  id: "batches",
                  label: "Batches",
                  icon: BookOpen,
                  iconBgClass: "bg-blue-50",
                  iconColorClass: "text-blue-700",
                  onClick: () => navigate("/batches"),
                },
                {
                  id: "timetable",
                  label: "Timetable",
                  icon: Clock,
                  iconBgClass: "bg-indigo-50",
                  iconColorClass: "text-indigo-700",
                  onClick: () => navigate("/timetable"),
                },
                {
                  id: "diary",
                  label: "Class Diary",
                  icon: BookCheck,
                  iconBgClass: "bg-amber-50",
                  iconColorClass: "text-amber-700",
                  onClick: () => navigate("/diary"),
                },
              ]
            : [
                {
                  id: "roll-call",
                  label: "Roll Call",
                  icon: ClipboardCheck,
                  iconBgClass: "bg-emerald-50",
                  iconColorClass: "text-emerald-700",
                  onClick: () => navigate("/attendance"),
                },
                {
                  id: "students",
                  label: "Students",
                  icon: Users,
                  iconBgClass: "bg-blue-50",
                  iconColorClass: "text-blue-700",
                  onClick: () => navigate("/students"),
                },
                {
                  id: "enquiries",
                  label: "Leads & CRM",
                  icon: UserPlus,
                  iconBgClass: "bg-indigo-50",
                  iconColorClass: "text-indigo-700",
                  onClick: () => navigate("/enquiries"),
                },
                {
                  id: "batches",
                  label: "Batches",
                  icon: BookOpen,
                  iconBgClass: "bg-amber-50",
                  iconColorClass: "text-amber-700",
                  onClick: () => navigate("/batches"),
                },
              ]
        }
      />

      <LauncherSectionCard
        title="Academics & Messaging"
        icon={Award}
        actionLabel="View More"
        onActionClick={() => navigate("/academics")}
        items={[
          {
            id: "exams",
            label: "Exams & Marks",
            icon: Award,
            iconBgClass: "bg-purple-50",
            iconColorClass: "text-purple-700",
            onClick: () => navigate("/academics"),
          },
          {
            id: "diary",
            label: "Class Diary",
            icon: BookCheck,
            iconBgClass: "bg-sky-50",
            iconColorClass: "text-sky-700",
            onClick: () => navigate("/diary"),
          },
          {
            id: "materials",
            label: "Materials",
            icon: FolderDown,
            iconBgClass: "bg-indigo-50",
            iconColorClass: "text-indigo-700",
            onClick: () => navigate("/materials"),
          },
          {
            id: "announcements",
            label: "Broadcast",
            icon: MessageSquare,
            iconBgClass: "bg-rose-50",
            iconColorClass: "text-rose-700",
            onClick: () => navigate("/announcements"),
          },
        ]}
      />

      {isExecutive && (
        <LauncherSectionCard
          title="Reports & Administration"
          icon={FileSpreadsheet}
          actionLabel="Reports"
          onActionClick={() => navigate("/reports")}
          items={[
            {
              id: "reports",
              label: "Reports",
              icon: FileSpreadsheet,
              iconBgClass: "bg-emerald-50",
              iconColorClass: "text-emerald-700",
              onClick: () => navigate("/reports"),
            },
            {
              id: "timetable",
              label: "Timetable",
              icon: Clock,
              iconBgClass: "bg-blue-50",
              iconColorClass: "text-blue-700",
              onClick: () => navigate("/timetable"),
            },
            {
              id: "teachers",
              label: "Faculty",
              icon: GraduationCap,
              iconBgClass: "bg-violet-50",
              iconColorClass: "text-violet-700",
              onClick: () => navigate("/teachers"),
            },
            {
              id: "settings",
              label: "Settings",
              icon: Settings,
              iconBgClass: "bg-slate-100",
              iconColorClass: "text-slate-700",
              onClick: () => navigate("/settings"),
            },
          ]}
        />
      )}
      </div>

      {/* =================================================================== */}
      {/* STRICTLY ISOLATED FACULTY / TEACHER WORKSPACE                         */}
      {/* =================================================================== */}
      {isTeacher && (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <StatCard
              title="Assigned Batches"
              value={String(teacherBatches.length).padStart(2, "0")}
              note="your active sections"
              icon={BookOpen}
              tone="blue"
            />
            <StatCard
              title="Classes Today"
              value={String(todayClasses.length).padStart(2, "0")}
              note="scheduled timetable slots"
              icon={Calendar}
              tone="amber"
            />
            <StatCard
              title={`Batch Attendance (${periodInfo.periodLabel})`}
              value={`${teacherAttendance.percentage.toFixed(0)}%`}
              note={`${teacherAttendance.present}/${teacherAttendance.total} marked present`}
              icon={ClipboardCheck}
              tone="green"
            />
            <StatCard
              title="Recent Diary Logs"
              value={String(teacherDiaryLogs.length).padStart(2, "0")}
              note="submitted lecture notes"
              icon={BookCheck}
              tone="violet"
            />
          </section>

          <div className="bg-white rounded-2xl border border-blue-200/80 p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Calendar className="text-[#16466f]" size={18} />
                <h3 className="font-bold text-slate-900 text-sm">
                  Today's Scheduled Classes ({todayClasses.length})
                </h3>
              </div>
              <Link to="/timetable" className="text-xs font-bold text-[#16466f] hover:underline">
                Full Timetable →
              </Link>
            </div>

            {todayClasses.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 italic">
                No classes scheduled for you today. Check your weekly timetable for upcoming lectures.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {todayClasses.map((c) => (
                  <div
                    key={c.id}
                    className="p-3.5 bg-slate-50/80 rounded-xl border border-slate-200 flex flex-col justify-between space-y-3"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                        <span className="font-bold text-[#16466f] flex items-center gap-1 font-mono">
                          <Clock size={12} />
                          {c.start_time?.slice(0, 5)} - {c.end_time?.slice(0, 5)}
                        </span>
                        <Badge variant="blue" size="sm">
                          {c.room_number || "Room 101"}
                        </Badge>
                      </div>
                      <h4 className="font-bold text-slate-900 text-sm">{c.subject}</h4>
                      <p className="text-xs text-slate-600 mt-0.5">{c.batches?.name || "Assigned Batch"}</p>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-200/60">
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
              <div className="pt-3 border-t border-slate-100">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <BookOpen size={13} className="text-[#16466f]" />
                    <span className="font-bold">Your Assigned Batches ({teacherBatches.length}):</span>
                  </div>
                  <Link to="/batches" className="text-xs font-bold text-[#16466f] hover:underline">
                    View All Batches →
                  </Link>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {teacherBatches.map((b) => (
                    <Link
                      key={b.id}
                      to={`/attendance?batchId=${b.id}`}
                      className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-blue-50/70 hover:bg-blue-100/80 text-blue-950 border border-blue-200 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{b.name}</div>
                        <div className="text-[11px] text-blue-700 truncate">{b.course_name}</div>
                      </div>
                      <span className="text-[11px] font-bold text-[#16466f] shrink-0 ml-2">
                        Mark Attendance →
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-extrabold text-[#102f50] text-sm font-['Manrope'] flex items-center gap-1.5">
                  <BookCheck size={15} className="text-blue-600" />
                  My Recent Class Diary Entries
                </h3>
                <p className="text-xs text-slate-400">Your latest syllabus &amp; lecture logs</p>
              </div>
              <Link to="/diary" className="text-xs font-bold text-[#16466f] hover:underline flex items-center gap-1">
                Open Diary <ArrowUpRight size={13} />
              </Link>
            </div>
            <div className="divide-y divide-slate-100 mt-3">
              {teacherDiaryLogs.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 italic">
                  No diary entries logged yet. Record your lecture topics in Class Diary after class.
                </div>
              ) : (
                teacherDiaryLogs.map((dl) => (
                  <div key={dl.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <b className="text-slate-800">{dl.subject}</b>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {dl.batches?.name} • {dl.date}
                      </span>
                    </div>
                    <p className="text-slate-500 text-[11px] mt-0.5 truncate">
                      {dl.topics_covered || "Topics logged"}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}

      {/* =================================================================== */}
      {/* EXECUTIVE / ADMIN / OWNER WORKSPACE                                   */}
      {/* =================================================================== */}
      {isExecutive && (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <StatCard
              title="Active Students"
              value={String(studentCount).padStart(2, "0")}
              note="enrolled & attending"
              icon={Users}
              tone="blue"
            />
            <StatCard
              title="Active Batches"
              value={String(batchCount).padStart(2, "0")}
              note="active course sections"
              icon={BookOpen}
              tone="amber"
            />
            <StatCard
              title="Faculty Members"
              value={String(teacherCount).padStart(2, "0")}
              note="active teaching staff"
              icon={GraduationCap}
              tone="violet"
            />
            <StatCard
              title={
                periodInfo.isSingleDay
                  ? periodInfo.isHistorical
                    ? `Attendance (${periodInfo.periodLabel})`
                    : "Today's Attendance"
                  : `Attendance (${periodInfo.periodLabel})`
              }
              value={
                todayAttendance.total > 0
                  ? `${todayAttendance.percentage.toFixed(0)}%`
                  : periodInfo.isSingleDay && periodInfo.isHistorical
                  ? "0%"
                  : "100%"
              }
              note={`${todayAttendance.present} present (${todayAttendance.total} total)`}
              icon={ClipboardCheck}
              tone="green"
            />
          </section>

          <div className="bg-gradient-to-br from-[#102f50] to-[#1c4b77] text-white rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                Institute Command Shortcuts
              </span>
              <h3 className="text-lg font-bold font-['Manrope'] mt-0.5">
                Institute Management Shortcuts
              </h3>
              <p className="text-xs text-slate-200 leading-relaxed mt-1">
                Admit students, organize batches, mark daily roll call, broadcast notices, or open the Finance Executive Desk.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-xs shrink-0">
              <Link to="/students">
                <button className="w-full px-3 py-2.5 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl font-bold flex items-center justify-center gap-1.5 transition">
                  <Plus size={14} /> Admit Student
                </button>
              </Link>
              <Link to="/batches">
                <button className="w-full px-3 py-2.5 bg-amber-400 hover:bg-amber-500 text-[#102f50] rounded-xl font-bold flex items-center justify-center gap-1.5 transition">
                  <BookOpen size={14} /> Batches
                </button>
              </Link>
              <Link to="/attendance">
                <button className="w-full px-3 py-2.5 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl font-bold flex items-center justify-center gap-1.5 transition">
                  <ClipboardCheck size={14} /> Roll Call
                </button>
              </Link>
              <Link to="/announcements">
                <button className="w-full px-3 py-2.5 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl font-bold flex items-center justify-center gap-1.5 transition">
                  <MessageSquare size={14} /> Broadcast
                </button>
              </Link>
              <Link to="/finance" className="col-span-2 sm:col-span-1">
                <button className="w-full px-3 py-2.5 bg-emerald-500/90 hover:bg-emerald-500 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 transition">
                  <TrendingUp size={14} /> Finance Desk
                </button>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Attendance Defaulters */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="font-extrabold text-[#102f50] text-sm font-['Manrope'] flex items-center gap-1.5">
                      <ShieldAlert size={15} className="text-rose-600" />
                      Attendance Defaulters (&lt;75%)
                    </h3>
                    <p className="text-xs text-slate-400">Students flagged below mandatory threshold</p>
                  </div>
                  <Badge variant={defaulters.length > 0 ? "red" : "green"} size="sm">
                    {defaulters.length} Flagged
                  </Badge>
                </div>

                <div className="divide-y divide-slate-100 mt-3">
                  {defaulters.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400 italic">
                      Excellent! All enrolled students maintain compliance above 75%.
                    </div>
                  ) : (
                    defaulters.map((d) => (
                      <div key={d.student_id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <b className="text-slate-800 block truncate">{d.student_name}</b>
                          <span className="text-slate-400 font-mono text-[11px] block truncate">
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

              <div className="pt-3 border-t border-slate-100 text-right">
                <Link to="/attendance" className="text-xs font-bold text-[#16466f] hover:underline">
                  Audit Attendance Register →
                </Link>
              </div>
            </div>

            {/* Lectures & Diary */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="font-extrabold text-[#102f50] text-sm font-['Manrope'] flex items-center gap-1.5">
                      <BookCheck size={15} className="text-blue-600" />
                      {periodInfo.isSingleDay
                        ? periodInfo.isHistorical
                          ? `${periodInfo.periodLabel} Lectures & Diary`
                          : "Today's Lectures & Diary"
                        : `Lectures & Diary (${periodInfo.periodLabel})`}
                    </h3>
                    <p className="text-xs text-slate-400">Logged class topics & syllabus progress</p>
                  </div>
                  <Link to="/diary" className="text-xs font-bold text-[#16466f] hover:underline flex items-center gap-1">
                    Diary <ArrowUpRight size={13} />
                  </Link>
                </div>

                <div className="divide-y divide-slate-100 mt-3">
                  {todayDiaryLogs.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400 italic">
                      No class diary logs submitted for this period. Teachers submit entries after concluding lectures.
                    </div>
                  ) : (
                    todayDiaryLogs.map((dl) => (
                      <div key={dl.id} className="py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <b className="text-slate-800 truncate">{dl.subject}</b>
                          <span className="text-[11px] text-slate-400 shrink-0">{dl.batches?.name}</span>
                        </div>
                        <p className="text-slate-500 text-[11px] mt-0.5 truncate">
                          {dl.topics_covered || "Topics not specified"}
                        </p>
                        <span className="text-[10px] text-slate-400">Faculty: {dl.teachers?.full_name}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 text-right">
                <Link to="/diary" className="text-xs font-bold text-[#16466f] hover:underline">
                  Inspect Full Syllabus Progress →
                </Link>
              </div>
            </div>
          </div>

          {/* Recent Collections Ledger — strictly Executive only */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-extrabold text-[#102f50] text-sm font-['Manrope']">
                  Recent Fee Collections
                </h3>
                <p className="text-xs text-slate-400">Audited student payment transactions</p>
              </div>
              <Link to="/fees" className="text-xs font-bold text-[#16466f] hover:underline flex items-center gap-1">
                Ledger <ArrowUpRight size={13} />
              </Link>
            </div>

            {recentPayments.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 italic">
                No fee payments recorded recently.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
                {recentPayments.map((p) => (
                  <div key={p.id} className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs">
                    <div className="font-bold text-slate-800 truncate">
                      {(p.students as any)?.full_name || "Student"}
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 mt-0.5 truncate">
                      {p.receipt_no} • {p.payment_mode?.toUpperCase()}
                    </div>
                    <div className={`mt-2 font-bold ${p.is_reversal ? "text-rose-600" : "text-emerald-700"}`}>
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
