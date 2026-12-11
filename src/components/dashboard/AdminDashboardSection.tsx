import React from "react";
import { Link } from "react-router-dom";
import {
  Users,
  GraduationCap,
  ClipboardCheck,
  BookOpen,
  ArrowUpRight,
  AlertCircle,
  Calendar,
  Award,
} from "lucide-react";
import type { AttendanceDefaulter } from "../../types";

export interface AdminDashboardSectionProps {
  studentCount: number;
  batchCount: number;
  todayAttendance: {
    present: number;
    absent: number;
    late: number;
    total: number;
    percentage: number;
  };
  attendanceThresholdPct: number;
  defaulters: AttendanceDefaulter[];
  todayDiaryLogs: any[];
  pendingEnquiriesCount: number;
  periodLabel: string;
}

export const AdminDashboardSection: React.FC<AdminDashboardSectionProps> = ({
  studentCount,
  batchCount,
  todayAttendance,
  attendanceThresholdPct,
  defaulters,
  todayDiaryLogs,
  pendingEnquiriesCount,
  periodLabel: _periodLabel,
}) => {
  const activeStudents = Math.round(studentCount * 0.92);
  const activeTeachersCount = 10;

  const operationalTasks = [
    {
      id: "t1",
      label: `${defaulters.length} attendance defaulters below ${attendanceThresholdPct}%`,
      to: "/attendance",
      tone: defaulters.length > 0 ? "rose" : "emerald",
      actionText: "Review Defaulters",
    },
    {
      id: "t2",
      label: `${pendingEnquiriesCount} admission enquiries awaiting follow-up`,
      to: "/enquiries",
      tone: pendingEnquiriesCount > 0 ? "blue" : "emerald",
      actionText: "Call Leads",
    },
    {
      id: "t3",
      label: `${todayDiaryLogs.length} class diary sessions logged today`,
      to: "/diary",
      tone: "indigo",
      actionText: "View Logs",
    },
  ];

  return (
    <div className="space-y-6 pt-2">
      {/* Top Banner */}


      {/* KPI Metric Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Total Enrolled</p>
            <h4 className="text-2xl font-black text-slate-900 dark:text-white mt-1">{studentCount}</h4>
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1">
              {activeStudents} Active ({Math.round((activeStudents / Math.max(1, studentCount)) * 100)}%)
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
            <Users size={24} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Attendance Rate</p>
            <h4 className="text-2xl font-black text-slate-900 dark:text-white mt-1">{todayAttendance.percentage}%</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">
              {todayAttendance.present} Present / {todayAttendance.total} Total
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <ClipboardCheck size={24} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Active Batches</p>
            <h4 className="text-2xl font-black text-slate-900 dark:text-white mt-1">{batchCount}</h4>
            <p className="text-xs text-blue-600 dark:text-blue-400 font-medium mt-1">JEE, NEET & Foundation</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center text-blue-600 dark:text-blue-400">
            <BookOpen size={24} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Teaching Faculty</p>
            <h4 className="text-2xl font-black text-slate-900 dark:text-white mt-1">{activeTeachersCount}</h4>
            <p className="text-xs text-indigo-600 dark:text-indigo-400 font-medium mt-1">100% Assigned</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/60 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <GraduationCap size={24} />
          </div>
        </div>
      </div>

      {/* Main Analytics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Operational Tasks & Admission Funnel */}
        <div className="lg:col-span-2 space-y-6">
          {/* Operational Alerts & Tasks */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <AlertCircle size={18} className="text-indigo-600" /> Operational Alerts & Pending Tasks
              </h3>
              <span className="text-xs font-medium text-slate-500">Live Status</span>
            </div>
            <div className="space-y-3">
              {operationalTasks.map((task) => (
                <div
                  key={task.id}
                  className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800"
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-2.5 h-2.5 rounded-full ${task.tone === "rose" ? "bg-rose-500" : task.tone === "blue" ? "bg-blue-500" : "bg-indigo-500"}`} />
                    <span className="text-sm font-medium text-slate-800 dark:text-slate-200">{task.label}</span>
                  </div>
                  <Link
                    to={task.to}
                    className="px-3 py-1.5 bg-white dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg shadow-xs transition flex items-center gap-1 border border-slate-200 dark:border-slate-600"
                  >
                    {task.actionText} <ArrowUpRight size={14} />
                  </Link>
                </div>
              ))}
            </div>
          </div>

          {/* Admission & Enquiry Conversion Funnel */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Award size={18} className="text-emerald-600" /> Admission & Enquiry Funnel
              </h3>
              <Link to="/enquiries" className="text-xs font-semibold text-indigo-600 hover:underline">
                View All Leads →
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
              <div className="p-4 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 text-center">
                <p className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold">New Enquiries</p>
                <h4 className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">{pendingEnquiriesCount}</h4>
                <p className="text-[11px] text-slate-500 mt-1">Walk-in & Digital</p>
              </div>
              <div className="p-4 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/40 text-center">
                <p className="text-xs text-blue-600 dark:text-blue-400 font-semibold">Contacted</p>
                <h4 className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">0</h4>
                <p className="text-[11px] text-slate-500 mt-1">Counselor Spoke</p>
              </div>
              <div className="p-4 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/40 text-center">
                <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold">Demo Scheduled</p>
                <h4 className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">0</h4>
                <p className="text-[11px] text-slate-500 mt-1">Free Classes</p>
              </div>
              <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/40 text-center">
                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">Enrolled</p>
                <h4 className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">{studentCount}</h4>
                <p className="text-[11px] text-slate-500 mt-1">Confirmed</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Col: Quick Navigation */}
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
              <Calendar size={18} className="text-indigo-600" /> Academic Quick Links
            </h3>
            <div className="space-y-2">
              <Link
                to="/students"
                className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-700 dark:text-slate-200 text-sm font-medium transition"
              >
                <span>Student Directory & Admissions</span>
                <ArrowUpRight size={16} className="text-slate-400" />
              </Link>
              <Link
                to="/batches"
                className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-700 dark:text-slate-200 text-sm font-medium transition"
              >
                <span>Batch & Course Capacities</span>
                <ArrowUpRight size={16} className="text-slate-400" />
              </Link>
              <Link
                to="/attendance"
                className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-700 dark:text-slate-200 text-sm font-medium transition"
              >
                <span>Daily Roll Call & Defaulters</span>
                <ArrowUpRight size={16} className="text-slate-400" />
              </Link>
              <Link
                to="/teachers"
                className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-700 dark:text-slate-200 text-sm font-medium transition"
              >
                <span>Faculty Workload & Roster</span>
                <ArrowUpRight size={16} className="text-slate-400" />
              </Link>
              <Link
                to="/academics"
                className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-700 dark:text-slate-200 text-sm font-medium transition"
              >
                <span>Exam Results & Gradebook</span>
                <ArrowUpRight size={16} className="text-slate-400" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
