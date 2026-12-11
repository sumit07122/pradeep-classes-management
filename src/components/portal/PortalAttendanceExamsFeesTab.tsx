import React, { useMemo } from "react";
import {
  ClipboardCheck,
  CheckCircle2,
  AlertCircle,
  IndianRupee,
  Printer,
  Award,
  TrendingUp,
  FileDown,
} from "lucide-react";
import { StatCard, Badge, Button } from "../common";
import { computeAcademicPerformanceAnalytics } from "../../utils/phase6Analytics";
import type { FeeRecord } from "../../types";
import type { StudentExamResult } from "../../types/academics";

interface PortalAttendanceExamsFeesTabProps {
  activeTab: "attendance" | "exams" | "fees";
  attendanceRate: number;
  attendedSessions: number;
  totalSessions: number;
  isDefaulter: boolean;
  recentLogs: {
    id: string;
    session_date: string;
    batch_name: string;
    status: string;
    note: string | null;
  }[];
  examResults: StudentExamResult[];
  feeRecords: FeeRecord[];
  totalFeeBilled: number;
  totalFeePaid: number;
  totalFeeDue: number;
  onOpenReceipt: (record: FeeRecord) => void;
  onDownloadReportCardPdf?: () => void;
  onDownloadFeeStatementPdf?: () => void;
}

export const PortalAttendanceExamsFeesTab: React.FC<PortalAttendanceExamsFeesTabProps> = ({
  activeTab,
  attendanceRate,
  attendedSessions,
  totalSessions,
  isDefaulter,
  recentLogs,
  examResults,
  feeRecords,
  totalFeeBilled,
  totalFeePaid,
  totalFeeDue,
  onOpenReceipt,
  onDownloadReportCardPdf,
  onDownloadFeeStatementPdf,
}) => {
  const academicAnalytics = useMemo(
    () => computeAcademicPerformanceAnalytics({ examResults }),
    [examResults]
  );

  if (activeTab === "attendance") {
    return (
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

        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base">
              Recent Daily Attendance Sessions
            </h3>
            {onDownloadReportCardPdf && (
              <Button
                variant="outline"
                size="sm"
                icon={<FileDown size={13} />}
                onClick={onDownloadReportCardPdf}
              >
                Download Progress Report PDF
              </Button>
            )}
          </div>

          {recentLogs.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">
              No recent attendance records logged.
            </div>
          ) : (
            <>
              <div className="md:hidden space-y-2.5">
                {recentLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                        {log.session_date}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {log.batch_name} {log.note ? `• ${log.note}` : ""}
                      </div>
                    </div>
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
                  </div>
                ))}
              </div>

              <div className="hidden md:block max-h-[60vh] overflow-auto rounded-xl border border-slate-200/70 dark:border-slate-800">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 uppercase font-semibold text-[11px] border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Batch</th>
                      <th className="py-2.5 px-4">Attendance Status</th>
                      <th className="py-2.5 px-4">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {recentLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-medium text-slate-800 dark:text-slate-100 tabular-nums">
                          {log.session_date}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          {log.batch_name}
                        </td>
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
                        <td className="py-3 px-4 text-slate-400 dark:text-slate-500">
                          {log.note || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  if (activeTab === "exams") {
    return (
      <div className="space-y-5">
        {/* Academic Performance Analytics KPIs */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatCard
            title="Cumulative Exam Average"
            value={`${academicAnalytics.overallAveragePercentage.toFixed(1)}%`}
            note={`Across ${academicAnalytics.totalEvaluations} evaluated tests`}
            icon={TrendingUp}
            tone="blue"
          />
          <StatCard
            title="Highest Test Percentage"
            value={`${academicAnalytics.topScorePercentage.toFixed(1)}%`}
            note="Personal best score"
            icon={Award}
            tone="green"
          />
          <StatCard
            title="Overall Pass Rate"
            value={`${academicAnalytics.overallPassRatePercent.toFixed(1)}%`}
            note="Tests cleared above passing mark"
            icon={CheckCircle2}
            tone={academicAnalytics.overallPassRatePercent >= 75 ? "green" : "amber"}
          />
        </div>

        {/* Subject-Wise Mastery Breakdown */}
        {academicAnalytics.subjectBreakdown.length > 0 && (
          <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base">
                  Subject-Wise Academic Mastery
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Average and peak scores tracked by subject across published exams.
                </p>
              </div>
              {onDownloadReportCardPdf && (
                <Button
                  variant="primary"
                  size="sm"
                  icon={<FileDown size={13} />}
                  onClick={onDownloadReportCardPdf}
                >
                  Download Official Report Card PDF
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {academicAnalytics.subjectBreakdown.map((sub) => (
                <div
                  key={sub.subject}
                  className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {sub.subject}
                    </span>
                    <span className="font-mono font-bold text-[#16466f] dark:text-blue-400 tabular-nums">
                      Avg {sub.averagePercentage.toFixed(1)}%
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#16466f] dark:bg-blue-500 rounded-full"
                      style={{ width: `${Math.min(100, sub.averagePercentage)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{sub.assessmentsCount} test(s)</span>
                    <span>Best: {sub.highestPercentage.toFixed(1)}%</span>
                    <span>Pass: {sub.passRatePercent.toFixed(0)}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base mb-0.5">
                Published Exam Results &amp; Scorecards
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Official grades and performance marks authorized by institute faculty.
              </p>
            </div>
            {onDownloadReportCardPdf && academicAnalytics.subjectBreakdown.length === 0 && (
              <Button
                variant="outline"
                size="sm"
                icon={<FileDown size={13} />}
                onClick={onDownloadReportCardPdf}
              >
                Download Report Card PDF
              </Button>
            )}
          </div>

          {examResults.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 dark:text-slate-500">
              No published exam results available at this time.
            </div>
          ) : (
            <>
              <div className="md:hidden space-y-3">
                {examResults.map((res) => (
                  <div
                    key={res.exam_id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {res.exam_title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {res.subject} • {res.exam_date}
                        </div>
                      </div>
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
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-700 tabular-nums">
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        {res.is_absent ? "ABSENT" : `${res.marks_obtained} / ${res.total_marks} (${res.percentage.toFixed(1)}%)`}
                      </span>
                      <span className="text-[11px] font-bold text-[#16466f] dark:text-blue-400">
                        {res.rank ? `Rank #${res.rank}` : "—"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block max-h-[60vh] overflow-auto rounded-xl border border-slate-200/70 dark:border-slate-800">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 uppercase font-semibold text-[11px] border-b border-slate-200 dark:border-slate-700">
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
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {examResults.map((res) => (
                      <tr key={res.exam_id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100">
                          {res.exam_title}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          {res.subject}
                        </td>
                        <td className="py-3 px-4 text-slate-500 dark:text-slate-400 tabular-nums">
                          {res.exam_date}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                          {res.is_absent ? "ABS" : `${res.marks_obtained} / ${res.total_marks}`}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold tabular-nums">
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
                        <td className="py-3 px-4 text-center font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                          {res.rank ? `#${res.rank}` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard
          title="Total Billed"
          value={`₹${totalFeeBilled.toLocaleString("en-IN")}`}
          note="Gross fee amount"
          icon={IndianRupee}
          tone="blue"
        />
        <StatCard
          title="Total Paid"
          value={`₹${totalFeePaid.toLocaleString("en-IN")}`}
          note="Settled installments"
          icon={CheckCircle2}
          tone="green"
        />
        <StatCard
          title="Outstanding Balance"
          value={`₹${totalFeeDue.toLocaleString("en-IN")}`}
          note={totalFeeDue === 0 ? "All fees settled" : "Due for payment"}
          icon={AlertCircle}
          tone={totalFeeDue > 0 ? "rose" : "green"}
        />
      </div>

      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base">
            Official Invoices &amp; Receipts
          </h3>
          {onDownloadFeeStatementPdf && (
            <Button
              variant="outline"
              size="sm"
              icon={<FileDown size={13} />}
              onClick={onDownloadFeeStatementPdf}
            >
              Download Fee Statement PDF
            </Button>
          )}
        </div>

        {feeRecords.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 dark:text-slate-500">
            No fee invoices recorded for your account.
          </div>
        ) : (
          <>
            <div className="md:hidden space-y-3">
              {feeRecords.map((r) => (
                <div
                  key={r.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-slate-100">{r.title}</div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {r.receipt_no || "Invoice"}
                      </div>
                    </div>
                    <Badge
                      variant={
                        r.status === "paid" ? "green" : r.status === "partial" ? "amber" : "red"
                      }
                      size="sm"
                    >
                      {r.status.toUpperCase()}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px] tabular-nums pt-2 border-t border-slate-200/70 dark:border-slate-700">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Total</span>
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        ₹{r.amount.toLocaleString("en-IN")}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Paid</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        ₹{r.paid_amount.toLocaleString("en-IN")}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Due</span>
                      <span className="font-bold text-rose-600 dark:text-rose-400">
                        ₹{r.balance_due.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>
                  {r.paid_amount > 0 && (
                    <div className="pt-1">
                      <Button
                        variant="outline"
                        size="sm"
                        icon={<Printer size={13} />}
                        onClick={() => onOpenReceipt(r)}
                      >
                        View Receipt
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="hidden md:block max-h-[60vh] overflow-auto rounded-xl border border-slate-200/70 dark:border-slate-800">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 uppercase font-semibold text-[11px] border-b border-slate-200 dark:border-slate-700">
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
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {feeRecords.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono font-bold text-slate-800 dark:text-slate-100">
                        {r.receipt_no || "—"}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{r.title}</td>
                      <td className="py-3 px-4 text-right font-medium tabular-nums">
                        ₹{r.amount.toLocaleString("en-IN")}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        ₹{r.paid_amount.toLocaleString("en-IN")}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                        ₹{r.balance_due.toLocaleString("en-IN")}
                      </td>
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
                            onClick={() => onOpenReceipt(r)}
                          >
                            Receipt
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
