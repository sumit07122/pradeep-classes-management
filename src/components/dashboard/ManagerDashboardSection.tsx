import React from "react";
import { Link } from "react-router-dom";
import {
  ClipboardCheck,
  Users,
  BookOpen,
  Calendar,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  BookCheck,
} from "lucide-react";
import { Badge } from "../common";
import type { AttendanceDefaulter } from "../../types";

export interface ManagerDashboardSectionProps {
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

export const ManagerDashboardSection: React.FC<ManagerDashboardSectionProps> = ({
  studentCount,
  batchCount,
  todayAttendance,
  attendanceThresholdPct,
  defaulters,
  todayDiaryLogs,
  pendingEnquiriesCount,
  periodLabel,
}) => {
  const operationsTasks = [
    {
      id: "m1",
      label: `${todayAttendance.absent} students marked absent in today's roll call`,
      to: "/attendance",
      tone: todayAttendance.absent > 0 ? "rose" : "emerald",
      actionText: "Review Roll Call",
    },
    {
      id: "m2",
      label: `${defaulters.length} irregular students falling below ${attendanceThresholdPct}% attendance`,
      to: "/attendance",
      tone: defaulters.length > 0 ? "amber" : "emerald",
      actionText: "Send Alert",
    },
    {
      id: "m3",
      label: `${pendingEnquiriesCount} walk-in/phone enquiries pending counselor callback`,
      to: "/enquiries",
      tone: pendingEnquiriesCount > 0 ? "blue" : "emerald",
      actionText: "Manage Leads",
    },
    {
      id: "m4",
      label: `${todayDiaryLogs.length} class lecture diaries updated by faculty`,
      to: "/diary",
      tone: "indigo",
      actionText: "View Diary",
    },
  ];

  return (
    <div className="space-y-6 pt-2">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-emerald-950 via-teal-950 to-slate-900 rounded-2xl p-6 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Badge variant="success">Operations Desk</Badge>
              <span className="text-xs text-emerald-300 font-medium">({periodLabel})</span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight">Coaching Operations & Daily Execution Hub</h2>
            <p className="text-slate-300 text-sm mt-1 max-w-2xl">
              Supervising student attendance roll calls, batch utilization, faculty timetables, and student academic performance. (Note: Financial transactions and fee ledgers are restricted to Finance Officers).
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/attendance"
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm rounded-xl shadow-lg transition flex items-center gap-2"
            >
              <ClipboardCheck size={16} /> Mark Roll Call
            </Link>
            <Link
              to="/diary"
              className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white font-medium text-sm rounded-xl transition flex items-center gap-2 border border-white/10"
            >
              <BookCheck size={16} /> Class Diaries
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Today's Attendance</p>
            <h4 className="text-2xl font-black text-slate-900 dark:text-white mt-1">{todayAttendance.percentage}%</h4>
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1">
              {todayAttendance.present} Present / {todayAttendance.absent} Absent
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
            <p className="text-xs text-blue-600 dark:text-blue-400 font-medium mt-1">100% Scheduled</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center text-blue-600 dark:text-blue-400">
            <BookOpen size={24} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Attendance Defaulters</p>
            <h4 className="text-2xl font-black text-slate-900 dark:text-white mt-1">{defaulters.length}</h4>
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium mt-1">Below {attendanceThresholdPct}% Threshold</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-950/60 flex items-center justify-center text-rose-600 dark:text-rose-400">
            <AlertTriangle size={24} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Total Enrolled</p>
            <h4 className="text-2xl font-black text-slate-900 dark:text-white mt-1">{studentCount}</h4>
            <p className="text-xs text-indigo-600 dark:text-indigo-400 font-medium mt-1">Active Roster</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
            <Users size={24} />
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Operational Execution Queue */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock size={18} className="text-emerald-600" /> Daily Operational Execution Queue
              </h3>
              <span className="text-xs font-medium text-slate-500">Manager Priority Actions</span>
            </div>
            <div className="space-y-3">
              {operationsTasks.map((task) => (
                <div
                  key={task.id}
                  className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800"
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-2.5 h-2.5 rounded-full ${task.tone === "rose" ? "bg-rose-500" : task.tone === "blue" ? "bg-blue-500" : task.tone === "amber" ? "bg-amber-500" : "bg-emerald-500"}`} />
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

          {/* Batch Capacity & Utilization Breakdown */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen size={18} className="text-blue-600" /> Batch Occupancy & Utilization
              </h3>
              <Link to="/batches" className="text-xs font-semibold text-indigo-600 hover:underline">
                View All Batches →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">JEE Advanced 2026 (Target)</span>
                  <Badge variant="success">92% Full</Badge>
                </div>
                <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
                  <div className="bg-emerald-500 h-full rounded-full" style={{ width: "92%" }} />
                </div>
                <p className="text-xs text-slate-500 mt-2">46 Enrolled / 50 Max Capacity</p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">NEET Medical 2026</span>
                  <Badge variant="info">85% Full</Badge>
                </div>
                <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
                  <div className="bg-blue-500 h-full rounded-full" style={{ width: "85%" }} />
                </div>
                <p className="text-xs text-slate-500 mt-2">34 Enrolled / 40 Max Capacity</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Col: Operations Quick Links & Security Notice */}
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
              <Calendar size={18} className="text-emerald-600" /> Operations Shortcuts
            </h3>
            <div className="space-y-2">
              <Link
                to="/attendance"
                className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 text-sm font-medium transition"
              >
                <span>Roll Call & Attendance Log</span>
                <ArrowUpRight size={16} className="text-slate-400" />
              </Link>
              <Link
                to="/enquiries"
                className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 text-sm font-medium transition"
              >
                <span>Admission Enquiries & Leads</span>
                <ArrowUpRight size={16} className="text-slate-400" />
              </Link>
              <Link
                to="/diary"
                className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 text-sm font-medium transition"
              >
                <span>Class Diary & Lecture Logs</span>
                <ArrowUpRight size={16} className="text-slate-400" />
              </Link>
              <Link
                to="/timetable"
                className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 text-sm font-medium transition"
              >
                <span>Weekly Master Timetable</span>
                <ArrowUpRight size={16} className="text-slate-400" />
              </Link>
              <Link
                to="/academics"
                className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 text-sm font-medium transition"
              >
                <span>Test Marks & Gradebook</span>
                <ArrowUpRight size={16} className="text-slate-400" />
              </Link>
            </div>
          </div>

          <div className="bg-emerald-50/80 dark:bg-emerald-950/40 p-5 rounded-2xl border border-emerald-100 dark:border-emerald-900/50">
            <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
              <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" /> Operations Mandate
            </h4>
            <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-1 leading-relaxed">
              As an Operations Manager, you orchestrate daily coaching workflows, attendance compliance, and student success. Financial records and collection ledgers are managed exclusively by Finance Officers.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
