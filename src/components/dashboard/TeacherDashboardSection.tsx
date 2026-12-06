import React from "react";
import { Link } from "react-router-dom";
import { Calendar, Clock, BookOpen, BookCheck, ArrowUpRight } from "lucide-react";
import { Badge, Button } from "../common";

export interface TeacherDashboardSectionProps {
  todayClasses: any[];
  teacherBatches: any[];
  teacherDiaryLogs: any[];
}

export const TeacherDashboardSection: React.FC<TeacherDashboardSectionProps> = ({
  todayClasses,
  teacherBatches,
  teacherDiaryLogs,
}) => {
  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Calendar className="text-[#16466f] dark:text-blue-400" size={18} />
            <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
              Today&apos;s Scheduled Classes ({todayClasses.length})
            </h3>
          </div>
          <Link
            to="/timetable"
            className="min-h-[36px] inline-flex items-center text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline"
          >
            Full Timetable →
          </Link>
        </div>

        {todayClasses.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400 dark:text-slate-500">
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
                    <span className="font-bold text-[#16466f] dark:text-blue-300 flex items-center gap-1 font-mono tabular-nums">
                      <Clock size={12} />
                      {c.start_time?.slice(0, 5)} - {c.end_time?.slice(0, 5)}
                    </span>
                    <Badge variant="blue" size="sm">
                      {c.room_number || "Room 101"}
                    </Badge>
                  </div>
                  <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm">{c.subject}</h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {c.batches?.name || "Assigned Batch"}
                  </p>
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
              <Link
                to="/batches"
                className="min-h-[36px] inline-flex items-center text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline"
              >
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
                    <div className="text-[11px] text-blue-700 dark:text-blue-300 truncate">
                      {b.course_name}
                    </div>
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
            <p className="text-xs text-slate-400 dark:text-slate-500">
              Your latest syllabus &amp; lecture logs
            </p>
          </div>
          <Link
            to="/diary"
            className="min-h-[36px] text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
          >
            Open Diary <ArrowUpRight size={13} />
          </Link>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 mt-3">
          {teacherDiaryLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
              No diary entries logged yet. Record your lecture topics in Class Diary after class.
            </div>
          ) : (
            teacherDiaryLogs.map((dl) => (
              <div key={dl.id} className="py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <b className="text-slate-800 dark:text-slate-100">{dl.subject}</b>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0 tabular-nums">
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
    </div>
  );
};
