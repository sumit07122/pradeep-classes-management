import React from "react";
import { Link } from "react-router-dom";
import {
  ShieldAlert,
  BookCheck,
  ArrowUpRight,
  MessageSquare,
  TrendingUp,
  ClipboardCheck,
  UserPlus,
  IndianRupee,
  AlertCircle,
} from "lucide-react";
import { Badge } from "../common";
import {
  WhatsAppNotificationModal,
  type NotificationTarget,
} from "../whatsapp/WhatsAppNotificationModal";
import type { AttendanceDefaulter } from "../../types";

export interface DailyFeeTrendPoint {
  date: string;
  label: string;
  amount: number;
}

export interface ExecutiveDashboardSectionProps {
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
  recentPayments: any[];
  feeTrend7d: DailyFeeTrendPoint[];
  pendingEnquiriesCount: number;
  pendingFeesCount: number;
  periodLabel: string;
  isHistorical: boolean;
  isSingleDay: boolean;
  onOpenDefaulterWhatsApp: () => void;
  whatsappModalData: {
    isOpen: boolean;
    targets: NotificationTarget[];
  };
  onCloseWhatsappModal: () => void;
  onWhatsappSuccess: (count: number) => void;
}

export const ExecutiveDashboardSection: React.FC<ExecutiveDashboardSectionProps> = ({
  studentCount,
  batchCount,
  todayAttendance,
  attendanceThresholdPct,
  defaulters,
  todayDiaryLogs,
  recentPayments,
  feeTrend7d,
  pendingEnquiriesCount,
  pendingFeesCount,
  periodLabel,
  isHistorical,
  isSingleDay,
  onOpenDefaulterWhatsApp,
  whatsappModalData,
  onCloseWhatsappModal,
  onWhatsappSuccess,
}) => {
  const maxTrendAmount = Math.max(1, ...feeTrend7d.map((d) => d.amount));
  const total7dCollection = feeTrend7d.reduce((sum, d) => sum + d.amount, 0);

  const pendingActions = [
    {
      id: "att-defaulters",
      label: `${defaulters.length} attendance defaulter${defaulters.length === 1 ? "" : "s"} below ${attendanceThresholdPct}%`,
      actionText: "Notify / Review",
      to: "/attendance",
      tone: defaulters.length > 0 ? "rose" : "emerald",
      count: defaulters.length,
    },
    {
      id: "fee-dues",
      label: `${pendingFeesCount} unpaid or overdue student fee invoice${pendingFeesCount === 1 ? "" : "s"}`,
      actionText: "Open Fee Desk",
      to: "/fees",
      tone: pendingFeesCount > 0 ? "amber" : "emerald",
      count: pendingFeesCount,
    },
    {
      id: "new-enquiries",
      label: `${pendingEnquiriesCount} new admission enquir${pendingEnquiriesCount === 1 ? "y" : "ies"} awaiting follow-up`,
      actionText: "Call Leads",
      to: "/enquiries",
      tone: pendingEnquiriesCount > 0 ? "blue" : "emerald",
      count: pendingEnquiriesCount,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Compact SaaS KPI + Fee Collection Trend + Pending Actions Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 7-Day Fee Collection Trend */}
        <div className="lg:col-span-5 bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-extrabold text-[#102f50] dark:text-slate-100 text-sm font-['Manrope'] flex items-center gap-1.5">
                <TrendingUp size={15} className="text-emerald-600 dark:text-emerald-400" />
                7-Day Fee Collection Trend
              </h3>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                Daily fee receipts collected across batches
              </p>
            </div>
            <span className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
              ₹{total7dCollection.toLocaleString("en-IN")}
            </span>
          </div>

          {total7dCollection === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
              No fee payments collected in the last 7 days.
            </div>
          ) : (
            <div className="grid grid-cols-7 gap-2 items-end h-32 pt-2">
              {feeTrend7d.map((pt) => {
                const heightPct = Math.max(10, Math.round((pt.amount / maxTrendAmount) * 100));
                const compactAmt =
                  pt.amount >= 1000
                    ? `₹${(pt.amount / 1000).toFixed(pt.amount >= 10000 ? 0 : 1)}k`
                    : pt.amount > 0
                    ? `₹${pt.amount}`
                    : "";
                return (
                  <div
                    key={pt.date}
                    className="flex flex-col items-center justify-end h-full gap-1"
                    title={`${pt.label}: ₹${pt.amount.toLocaleString("en-IN")}`}
                  >
                    <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 tabular-nums h-3 leading-none">
                      {compactAmt}
                    </span>
                    <div className="w-full flex-1 flex items-end justify-center">
                      <div
                        className={`w-full max-w-[26px] rounded-t-md transition-all ${
                          pt.amount > 0
                            ? "bg-[#16466f] dark:bg-blue-500"
                            : "bg-slate-200 dark:bg-slate-800"
                        }`}
                        style={{ height: `${pt.amount > 0 ? heightPct : 8}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                      {pt.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              {studentCount} active students • {batchCount} batches
            </span>
            <Link
              to="/finance"
              className="font-bold text-[#16466f] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              Finance Desk <ArrowUpRight size={13} />
            </Link>
          </div>
        </div>

        {/* Today's Attendance & Pending Actions List */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Today's Attendance Breakdown */}
          <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-col justify-between space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-extrabold text-[#102f50] dark:text-slate-100 text-sm font-['Manrope'] flex items-center gap-1.5">
                  <ClipboardCheck size={15} className="text-[#16466f] dark:text-blue-400" />
                  Attendance ({periodLabel})
                </h3>
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  Campus roll call summary
                </p>
              </div>
              <Badge
                variant={todayAttendance.total === 0 ? "neutral" : todayAttendance.percentage >= 80 ? "green" : "amber"}
                size="sm"
              >
                {todayAttendance.total > 0 ? `${todayAttendance.percentage.toFixed(0)}%` : "Pending"}
              </Badge>
            </div>

            {todayAttendance.total === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 dark:text-slate-500 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
                No roll calls marked yet for {periodLabel.toLowerCase()}.
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                <div className="p-2.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60">
                  <div className="text-base font-extrabold text-emerald-700 dark:text-emerald-300">
                    {todayAttendance.present}
                  </div>
                  <div className="text-[10px] font-bold uppercase text-emerald-700/80 dark:text-emerald-400">
                    Present
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-800/60">
                  <div className="text-base font-extrabold text-rose-700 dark:text-rose-300">
                    {todayAttendance.absent}
                  </div>
                  <div className="text-[10px] font-bold uppercase text-rose-700/80 dark:text-rose-400">
                    Absent
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/60">
                  <div className="text-base font-extrabold text-amber-700 dark:text-amber-300">
                    {todayAttendance.late}
                  </div>
                  <div className="text-[10px] font-bold uppercase text-amber-700/80 dark:text-amber-400">
                    Late
                  </div>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                {todayAttendance.total} student logs
              </span>
              <Link
                to="/attendance"
                className="font-bold text-[#16466f] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
              >
                Open Roll Call <ArrowUpRight size={13} />
              </Link>
            </div>
          </div>

          {/* Pending Actions List */}
          <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-col justify-between space-y-3">
            <div>
              <h3 className="font-extrabold text-[#102f50] dark:text-slate-100 text-sm font-['Manrope'] flex items-center gap-1.5">
                <AlertCircle size={15} className="text-amber-600 dark:text-amber-400" />
                Pending Campus Actions
              </h3>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                Daily priority queue for administration
              </p>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-xl overflow-hidden">
              {pendingActions.map((item) => {
                const badgeTone =
                  item.count === 0
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : item.tone === "rose"
                    ? "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                    : item.tone === "amber"
                    ? "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                    : "bg-blue-50 text-[#16466f] dark:bg-blue-950/60 dark:text-blue-300";
                return (
                  <Link
                    key={item.id}
                    to={item.to}
                    className="flex items-center justify-between gap-2.5 p-2.5 bg-white dark:bg-[#111c2e] hover:bg-slate-50 dark:hover:bg-slate-800/60 transition text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-md font-extrabold text-[11px] tabular-nums inline-flex items-center justify-center shrink-0 ${badgeTone}`}
                      >
                        {item.count}
                      </span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {item.label}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-[#16466f] dark:text-blue-400 shrink-0 whitespace-nowrap">
                      {item.actionText} →
                    </span>
                  </Link>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <Link
                to="/enquiries"
                className="font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1"
              >
                <UserPlus size={12} /> Enquiries
              </Link>
              <Link
                to="/fees"
                className="font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1"
              >
                <IndianRupee size={12} /> Fee Desk
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Defaulters + Class Diary Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="font-extrabold text-[#102f50] dark:text-slate-100 text-sm font-['Manrope'] flex items-center gap-1.5">
                  <ShieldAlert size={15} className="text-rose-600 dark:text-rose-400 shrink-0" />
                  <span className="truncate">
                    Attendance Defaulters (&lt;{attendanceThresholdPct}%)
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
                <div className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">
                  All enrolled students maintain compliance above {attendanceThresholdPct}%.
                </div>
              ) : (
                defaulters.map((d) => (
                  <div
                    key={d.student_id}
                    className="py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <b className="text-slate-800 dark:text-slate-100 block truncate">
                        {d.student_name}
                      </b>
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
              onClick={onOpenDefaulterWhatsApp}
              className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              <MessageSquare size={13} />
              <span>WhatsApp Defaulters ({defaulters.length})</span>
            </button>
            <Link
              to="/attendance"
              className="min-h-[36px] inline-flex items-center text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline"
            >
              Audit Attendance Register →
            </Link>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="font-extrabold text-[#102f50] dark:text-slate-100 text-sm font-['Manrope'] flex items-center gap-1.5">
                  <BookCheck size={15} className="text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate">
                    {isSingleDay
                      ? isHistorical
                        ? `${periodLabel} Lectures & Diary`
                        : "Today's Lectures & Diary"
                      : `Lectures & Diary (${periodLabel})`}
                  </span>
                </h3>
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  Logged class topics &amp; syllabus progress
                </p>
              </div>
              <Link
                to="/diary"
                className="min-h-[36px] text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline inline-flex items-center gap-1 shrink-0"
              >
                Diary <ArrowUpRight size={13} />
              </Link>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 mt-3">
              {todayDiaryLogs.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">
                  No class diary logs submitted for this period.
                </div>
              ) : (
                todayDiaryLogs.map((dl) => (
                  <div key={dl.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <b className="text-slate-800 dark:text-slate-100 truncate">{dl.subject}</b>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                        {dl.batches?.name}
                      </span>
                    </div>
                    <p className="text-slate-500 dark:text-slate-400 text-[11px] mt-0.5 truncate">
                      {dl.topics_covered || "Topics not specified"}
                    </p>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">
                      Faculty: {dl.teachers?.full_name}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-right">
            <Link
              to="/diary"
              className="min-h-[36px] inline-flex items-center text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline"
            >
              Inspect Full Syllabus Progress →
            </Link>
          </div>
        </div>
      </div>

      {/* Recent Collections Ledger */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h3 className="font-extrabold text-[#102f50] dark:text-slate-100 text-sm font-['Manrope']">
              Recent Fee Collections
            </h3>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              Audited student payment transactions
            </p>
          </div>
          <Link
            to="/fees"
            className="min-h-[36px] text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
          >
            Ledger <ArrowUpRight size={13} />
          </Link>
        </div>

        {recentPayments.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400 dark:text-slate-500">
            No fee payments recorded recently.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
            {recentPayments.map((p) => (
              <div
                key={p.id}
                className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-700/80 text-xs"
              >
                <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                  {(p.students as any)?.full_name || "Student"}
                </div>
                <div className="font-mono text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                  {p.receipt_no} • {p.payment_mode?.toUpperCase()}
                </div>
                <div
                  className={`mt-2 font-bold tabular-nums ${
                    p.is_reversal
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {p.is_reversal ? "- " : "+ "}₹{Number(p.amount).toLocaleString("en-IN")}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <WhatsAppNotificationModal
        isOpen={whatsappModalData.isOpen}
        onClose={onCloseWhatsappModal}
        type="fee_reminder"
        targets={whatsappModalData.targets}
        onSuccess={onWhatsappSuccess}
      />
    </div>
  );
};
