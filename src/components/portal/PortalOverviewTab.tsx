import React from "react";
import {
  Clock,
  Bell,
  BookOpen,
  BookCheck,
  FolderDown,
  IndianRupee,
  Receipt,
  CreditCard,
  Award,
  FileCheck2,
  HelpCircle,
  Trophy,
  GraduationCap,
  FileText,
  ArrowUpRight,
} from "lucide-react";
import { Badge } from "../common";
import {
  WaveHeroCard,
  MiniDonutRing,
  DualKpiRow,
  RemarkStrip,
  LauncherSectionCard,
} from "../hub";
import { computePortalFirstScreenSummary } from "../../utils/portalHubHelpers";
import type { Announcement, FeeRecord } from "../../types";
import type { StudentExamResult } from "../../types/academics";
import type { StudyMaterial, Homework, StudentDoubt, HomeworkSubmission } from "../../types/materials";
import type { TimetableEntry } from "../../types/timetable";
import type { StudentCertificate, ClassSession } from "../../types/diary";
import type { PortalTabId } from "../../pages/Portal";

interface PortalOverviewTabProps {
  studentInfo: {
    id: string;
    full_name: string;
    admission_no: string;
    batch_name: string;
    photo_url?: string | null;
  };
  displayName: string;
  admissionNo: string;
  batchName: string;
  currentDayName: string;
  currentMonthShort: string;
  todayClasses: TimetableEntry[];
  timetable: TimetableEntry[];
  attendedSessions: number;
  absentSessions: number;
  attendanceRate: number;
  latestAttendanceStatus: string;
  totalFeeBilled: number;
  totalFeePaid: number;
  totalFeeDue: number;
  latestPaidReceipt: FeeRecord | null;
  homeworkList: Homework[];
  submissions: Record<string, HomeworkSubmission>;
  materials: StudyMaterial[];
  examResults: StudentExamResult[];
  certificates: StudentCertificate[];
  doubts: StudentDoubt[];
  studentDocsCount: number;
  announcements: Announcement[];
  classSessions: ClassSession[];
  onOpenTab: (tab: PortalTabId) => void;
  onNavigatePath: (path: string) => void;
  onOpenPhotoModal: () => void;
  onOpenPayModal: () => void;
  onOpenReceipt: (record: FeeRecord) => void;
}

export const PortalOverviewTab: React.FC<PortalOverviewTabProps> = ({
  studentInfo,
  displayName,
  admissionNo,
  batchName,
  currentDayName,
  currentMonthShort,
  todayClasses,
  timetable,
  attendedSessions,
  absentSessions,
  attendanceRate,
  latestAttendanceStatus,
  totalFeeBilled,
  totalFeePaid,
  totalFeeDue,
  latestPaidReceipt,
  homeworkList,
  submissions,
  materials,
  examResults,
  certificates,
  doubts,
  studentDocsCount,
  announcements,
  classSessions,
  onOpenTab,
  onNavigatePath,
  onOpenPhotoModal,
  onOpenPayModal,
  onOpenReceipt,
}) => {
  const firstScreen = computePortalFirstScreenSummary({
    todayClasses,
    weeklyTimetable: timetable,
    homeworkList: homeworkList.map((hw) => ({
      id: hw.id,
      title: hw.title,
      due_date: hw.due_date,
      submitted: Boolean(submissions[hw.id]),
    })),
    totalFeeDue,
    examResults,
  });

  return (
    <div className="space-y-4">
      {/* Mobile-First "First Screen" Summary Row: Next Class, Homework Due, Fee Due, Latest Score */}
      <section
        aria-label="At a glance summary"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        <button
          type="button"
          onClick={() => onOpenTab("timetable")}
          className="text-left bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/85 dark:border-slate-800 hover:border-[#16466f] dark:hover:border-blue-500 p-3.5 sm:p-4 shadow-sm transition cursor-pointer flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Next Class
            </span>
            <Clock size={15} className="text-[#16466f] dark:text-blue-400 shrink-0" />
          </div>
          <div>
            <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 truncate">
              {firstScreen.nextClassTitle}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
              {firstScreen.nextClassSubtitle}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenTab("homework")}
          className="text-left bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/85 dark:border-slate-800 hover:border-amber-400 p-3.5 sm:p-4 shadow-sm transition cursor-pointer flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Homework Due
            </span>
            <BookCheck
              size={15}
              className={
                firstScreen.pendingHomeworkCount > 0
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-emerald-600 dark:text-emerald-400"
              }
            />
          </div>
          <div>
            <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {firstScreen.pendingHomeworkCount > 0
                ? `${firstScreen.pendingHomeworkCount} Pending`
                : "Up to date"}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
              {firstScreen.nextHomeworkDueText}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={firstScreen.hasFeeDue ? onOpenPayModal : () => onOpenTab("fees")}
          className="text-left bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/85 dark:border-slate-800 hover:border-emerald-500 p-3.5 sm:p-4 shadow-sm transition cursor-pointer flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Fee Due
            </span>
            <IndianRupee
              size={15}
              className={
                firstScreen.hasFeeDue
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-emerald-600 dark:text-emerald-400"
              }
            />
          </div>
          <div>
            <div
              className={`text-sm sm:text-base font-extrabold tabular-nums ${
                firstScreen.hasFeeDue
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
            >
              {firstScreen.feeDueFormatted}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1">
              <span>{firstScreen.hasFeeDue ? "Tap for UPI & payment details" : "View paid receipts"}</span>
              <ArrowUpRight size={11} className="shrink-0" />
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenTab("exams")}
          className="text-left bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/85 dark:border-slate-800 hover:border-indigo-400 p-3.5 sm:p-4 shadow-sm transition cursor-pointer flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Latest Score
            </span>
            <Award size={15} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
          </div>
          <div>
            <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums truncate">
              {firstScreen.latestScoreValue}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {firstScreen.latestScoreSubtitle}
            </div>
          </div>
        </button>
      </section>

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
            onAvatarClick={!studentInfo.photo_url ? onOpenPhotoModal : undefined}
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
              onClick: () => onOpenTab("attendance"),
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
              onCtaClick: onOpenPayModal,
            }}
          />
        </div>
      </div>

      <RemarkStrip
        left={{
          icon: FileText,
          label: "Document Remark:",
          value: `${studentDocsCount} files`,
          onClick: () => onOpenTab("documents"),
        }}
        right={{
          icon: Bell,
          label: "General/Fee Remark:",
          value: `${announcements.length} notices`,
          onClick: () => onNavigatePath("/announcements"),
        }}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <LauncherSectionCard
          title="Academics"
          icon={BookOpen}
          actionLabel="View More"
          onActionClick={() => onNavigatePath("/diary")}
          items={[
            {
              id: "homework",
              label: "Homework",
              icon: BookCheck,
              iconBgClass: "bg-indigo-50",
              iconColorClass: "text-indigo-700",
              badgeCount: homeworkList.length,
              onClick: () => onOpenTab("homework"),
            },
            {
              id: "syllabus",
              label: "Syllabus",
              icon: BookOpen,
              iconBgClass: "bg-blue-50",
              iconColorClass: "text-blue-700",
              onClick: () => onNavigatePath("/diary"),
            },
            {
              id: "materials",
              label: "Study Material",
              icon: FolderDown,
              iconBgClass: "bg-sky-50",
              iconColorClass: "text-sky-700",
              badgeCount: materials.length,
              onClick: () => onOpenTab("materials"),
            },
            {
              id: "timetable",
              label: "Timetable",
              icon: Clock,
              iconBgClass: "bg-violet-50",
              iconColorClass: "text-violet-700",
              onClick: () => onOpenTab("timetable"),
            },
          ]}
        />

        <LauncherSectionCard
          title="Fees & Payments"
          icon={IndianRupee}
          actionLabel="View More"
          onActionClick={() => onOpenTab("fees")}
          items={[
            {
              id: "fee-ledger",
              label: "Fee",
              icon: IndianRupee,
              iconBgClass: "bg-emerald-50",
              iconColorClass: "text-emerald-700",
              onClick: () => onOpenTab("fees"),
            },
            {
              id: "fee-receipt",
              label: "Fee Receipt",
              icon: Receipt,
              iconBgClass: "bg-indigo-50",
              iconColorClass: "text-indigo-700",
              onClick: () => {
                if (latestPaidReceipt) {
                  onOpenReceipt(latestPaidReceipt);
                } else {
                  onOpenTab("fees");
                }
              },
            },
            {
              id: "pay-dues",
              label: "Pay Dues",
              icon: CreditCard,
              iconBgClass: "bg-amber-50",
              iconColorClass: "text-amber-700",
              onClick: onOpenPayModal,
            },
            {
              id: "notices",
              label: "Notices",
              icon: Bell,
              iconBgClass: "bg-rose-50",
              iconColorClass: "text-rose-700",
              badgeCount: announcements.length,
              onClick: () => onNavigatePath("/announcements"),
            },
          ]}
        />

        <LauncherSectionCard
          title="Exam & Result"
          icon={Award}
          actionLabel="View More"
          onActionClick={() => onOpenTab("exams")}
          items={[
            {
              id: "exams",
              label: "Exam & Result",
              icon: Award,
              iconBgClass: "bg-purple-50",
              iconColorClass: "text-purple-700",
              badgeCount: examResults.length,
              onClick: () => onOpenTab("exams"),
            },
            {
              id: "certificates",
              label: "Certificates",
              icon: FileCheck2,
              iconBgClass: "bg-emerald-50",
              iconColorClass: "text-emerald-700",
              badgeCount: certificates.length,
              onClick: () => onOpenTab("certificates"),
            },
            {
              id: "doubts",
              label: "Doubt Desk",
              icon: HelpCircle,
              iconBgClass: "bg-sky-50",
              iconColorClass: "text-sky-700",
              badgeCount: doubts.length,
              onClick: () => onOpenTab("doubts"),
            },
            {
              id: "badges",
              label: "Badges & Docs",
              icon: Trophy,
              iconBgClass: "bg-amber-50",
              iconColorClass: "text-amber-700",
              onClick: () => onOpenTab("gamification"),
            },
          ]}
        />
      </div>

      {/* Compact Today's Classes + Notice Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Clock className="text-[#16466f] dark:text-blue-400" size={18} />
              <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm">
                Today&apos;s Classes ({currentDayName})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab("timetable")}
              className="text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline cursor-pointer"
            >
              Full Week →
            </button>
          </div>

          {todayClasses.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
              No classes scheduled for your batch today. Great time for revision and homework!
            </div>
          ) : (
            <div className="space-y-2.5">
              {todayClasses.map((item) => (
                <div
                  key={item.id}
                  className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-bold text-slate-800 dark:text-slate-100 text-xs">
                      {item.subject}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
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

        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Bell className="text-[#16466f] dark:text-blue-400" size={18} />
              <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm">
                Notice Board &amp; Broadcasts
              </h3>
            </div>
            <Badge variant="neutral" size="sm">
              {announcements.length} Notices
            </Badge>
          </div>

          {announcements.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
              No announcements broadcasted yet.
            </div>
          ) : (
            <div className="space-y-3 max-h-64 overflow-y-auto">
              {announcements.slice(0, 3).map((a) => (
                <div
                  key={a.id}
                  className="p-3 bg-slate-50/70 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700 space-y-1"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-900 dark:text-slate-100">{a.title}</span>
                    <span className="text-slate-400 dark:text-slate-500 text-[10px] tabular-nums">
                      {new Date(a.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                    {a.message}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Homework & Class Diary Lessons */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base">
              Recent Class Lectures &amp; Assigned Homework
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Official class diary entries submitted by your faculty
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab("homework")}
            className="text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline cursor-pointer"
          >
            View All Diaries ({classSessions.length}) →
          </button>
        </div>

        {classSessions.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
            No class diary records submitted yet for this batch.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {classSessions.slice(0, 4).map((sess) => (
              <div
                key={sess.id}
                className="p-4 bg-slate-50/70 dark:bg-slate-800/50 rounded-xl border border-slate-200/80 dark:border-slate-700 space-y-2 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                    <span className="font-bold text-[#16466f] dark:text-blue-400">
                      {sess.subject}
                    </span>
                    <span className="text-slate-400 dark:text-slate-500 text-[11px] tabular-nums">
                      {sess.session_date}
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-800 dark:text-slate-100 text-sm">
                    {sess.diary?.chapter_name || "Conducted Lecture"}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">
                    <b>Topics:</b> {sess.diary?.topics_covered || "Classroom lecture completed."}
                  </p>
                </div>

                {sess.diary?.homework_notes && (
                  <div className="mt-2 p-2.5 bg-amber-50 dark:bg-amber-950/50 rounded-lg border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                    <span className="font-bold block text-[10px] uppercase text-amber-700 dark:text-amber-400">
                      Homework Assigned:
                    </span>
                    <p className="mt-0.5 leading-snug">{sess.diary.homework_notes}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
