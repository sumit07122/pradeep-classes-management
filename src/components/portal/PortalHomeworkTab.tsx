import React from "react";
import { Send } from "lucide-react";
import { Badge, Button } from "../common";
import type { Homework, HomeworkSubmission } from "../../types/materials";
import type { ClassSession } from "../../types/diary";

interface PortalHomeworkTabProps {
  homeworkList: Homework[];
  submissions: Record<string, HomeworkSubmission>;
  classSessions: ClassSession[];
  onStartSubmission: (hw: Homework) => void;
}

export const PortalHomeworkTab: React.FC<PortalHomeworkTabProps> = ({
  homeworkList,
  submissions,
  classSessions,
  onStartSubmission,
}) => {
  return (
    <div className="space-y-6">
      {/* Homework Assignments & Online Submissions */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
        <div className="border-b border-slate-100 dark:border-slate-800 pb-4 mb-4 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base">
              Homework Tasks &amp; Submissions
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Submit your solutions online and view faculty grades and corrections.
            </p>
          </div>
          <Badge variant="blue" size="sm">
            {homeworkList.length} Tasks
          </Badge>
        </div>

        {homeworkList.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
            No formal homework tasks assigned yet for your batch.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {homeworkList.map((hw) => {
              const submission = submissions[hw.id];
              return (
                <div
                  key={hw.id}
                  className="p-4 bg-slate-50/70 dark:bg-slate-800/50 rounded-xl border border-slate-200/80 dark:border-slate-700 space-y-3 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-bold text-[#16466f] dark:text-blue-400">
                        {hw.subject || "General"}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono text-[11px] tabular-nums">
                        Due: {hw.due_date}
                      </span>
                    </div>
                    <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                      {hw.title}
                    </h4>
                    {hw.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-3 leading-relaxed">
                        {hw.description}
                      </p>
                    )}
                    {hw.max_marks && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
                        Max Marks: <b>{hw.max_marks}</b>
                      </span>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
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
                            {submission.status === "graded"
                              ? `Graded: ${submission.grade}`
                              : submission.status.toUpperCase()}
                          </Badge>
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                            Submitted {new Date(submission.submitted_at).toLocaleDateString()}
                          </span>
                        </div>
                        {submission.remarks && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-[#0f1a2c] p-2 rounded border border-slate-200 dark:border-slate-700 mt-1">
                            <b>Faculty:</b> {submission.remarks}
                          </p>
                        )}
                      </div>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<Send size={13} />}
                        onClick={() => onStartSubmission(hw)}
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

      {/* All Class Diary Entries & Lectures */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
        <div className="border-b border-slate-100 dark:border-slate-800 pb-4 mb-4">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base">
            All Class Diary Entries &amp; Lectures
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track every lecture taught, topics covered, and assigned homework in your batch.
          </p>
        </div>

        {classSessions.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 dark:text-slate-500">
            No class diary sessions found for your batch.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {classSessions.map((sess) => (
              <div key={sess.id} className="py-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#16466f] dark:text-blue-400 text-sm">
                      {sess.subject}
                    </span>
                    <Badge variant="blue" size="sm">
                      {sess.teacher_name}
                    </Badge>
                  </div>
                  <span className="text-slate-400 dark:text-slate-500 font-mono text-[11px] tabular-nums">
                    {sess.session_date}
                  </span>
                </div>

                {sess.diary ? (
                  <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200/80 dark:border-slate-700 text-xs space-y-1.5">
                    <div>
                      <b className="text-slate-800 dark:text-slate-100">Chapter: </b>
                      <span className="text-slate-700 dark:text-slate-300">
                        {sess.diary.chapter_name || "Standard Chapter"}
                      </span>
                    </div>
                    <div>
                      <b className="text-slate-800 dark:text-slate-100">Topics Covered: </b>
                      <span className="text-slate-600 dark:text-slate-300">
                        {sess.diary.topics_covered || "Lecture delivered"}
                      </span>
                    </div>
                    {sess.diary.teaching_remarks && (
                      <div>
                        <b className="text-slate-800 dark:text-slate-100">Teacher Remarks: </b>
                        <span className="text-slate-500 dark:text-slate-400">
                          {sess.diary.teaching_remarks}
                        </span>
                      </div>
                    )}
                    {sess.diary.homework_notes && (
                      <div className="mt-2 p-2.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-md text-amber-900 dark:text-amber-200">
                        <b className="text-amber-800 dark:text-amber-400 block text-[11px] uppercase tracking-wide">
                          Assigned Homework:
                        </b>
                        <p className="mt-0.5">{sess.diary.homework_notes}</p>
                      </div>
                    )}
                    {sess.diary.next_planned_topic && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                        <b>Next Planned Topic: </b> {sess.diary.next_planned_topic}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    Lecture conducted; awaiting diary submission by faculty.
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
