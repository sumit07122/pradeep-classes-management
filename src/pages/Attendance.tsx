import React, { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ClipboardCheck,
  Calendar,
  AlertTriangle,
  Users,
  GraduationCap,
  CheckCircle2,
  MessageSquare,
  Download,
} from "lucide-react";
import { Button, AlertNotice, LoadingSpinner, EmptyState, confirmAction } from "../components/common";
import { AttendanceStats, RollCallTable, AttendanceDefaultersModal } from "../components/attendance";
import { TeacherAttendanceTable } from "../components/attendance/TeacherAttendanceTable";
import { WhatsAppNotificationModal, type NotificationTarget } from "../components/whatsapp/WhatsAppNotificationModal";
import { batchesService } from "../services/batchesService";
import { attendanceService } from "../services/attendanceService";
import { whatsappAutomationService } from "../services/whatsappAutomationService";
import { useAuth } from "../hooks/useAuth";
import { getLocalIsoDate } from "../utils/dateHelpers";
import { computeAttendanceAnalytics, type AttendanceAnalyticsReport } from "../utils/phase6Analytics";
import type {
  Batch,
  RollCallStudent,
  AttendanceSummary,
  AttendanceSession,
  AttendanceStatus,
} from "../types";

export const Attendance: React.FC = () => {
  const { role, user } = useAuth();
  const [searchParams] = useSearchParams();
  const requestedBatchId = searchParams.get("batchId");
  const [attendanceModuleTab, setAttendanceModuleTab] = useState<"student" | "teacher">("student");

  const getTodayDateString = () => getLocalIsoDate();

  const getYesterdayDateString = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return getLocalIsoDate(d);
  };

  const [batches, setBatches] = useState<Batch[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string>("");
  const [sessionDate, setSessionDate] = useState<string>(getTodayDateString());

  const [students, setStudents] = useState<RollCallStudent[]>([]);
  const [summary, setSummary] = useState<AttendanceSummary>({
    total_enrolled: 0,
    present_count: 0,
    absent_count: 0,
    late_count: 0,
    leave_count: 0,
    attendance_rate: 100,
  });
  const [session, setSession] = useState<AttendanceSession | null>(null);

  const [loadingBatches, setLoadingBatches] = useState(true);
  const [loadingRollCall, setLoadingRollCall] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error" | "info"; message: string } | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isDefaultersOpen, setIsDefaultersOpen] = useState(false);
  const [complianceAnalytics, setComplianceAnalytics] = useState<AttendanceAnalyticsReport | null>(null);
  const [whatsappModalData, setWhatsappModalData] = useState<{
    isOpen: boolean;
    type: "absent_alert";
    targets: NotificationTarget[];
  }>({
    isOpen: false,
    type: "absent_alert",
    targets: [],
  });

  const batchesReqIdRef = useRef(0);

  // 1. Load Batches
  useEffect(() => {
    loadBatches();
  }, [role, user?.teacher_db_id]);

  const loadBatches = async () => {
    const reqId = ++batchesReqIdRef.current;
    setLoadingBatches(true);
    try {
      let data: Batch[] = [];
      let fetchError: string | undefined;
      if (role === "teacher" && user?.teacher_db_id) {
        // Teacher: only load their assigned batches
        const res = await batchesService.getTeacherBatches(user.teacher_db_id);
        fetchError = res.error;
        data = res.data || [];
      } else {
        const res = await batchesService.getBatches();
        fetchError = res.error;
        data = (res.data || []).filter((b) => b.status === "active");
      }
      if (reqId !== batchesReqIdRef.current) return;
      if (fetchError) {
        setNotice({ type: "error", message: fetchError });
      }
      setBatches(data);
      if (data.length > 0) {
        setSelectedBatchId((prev) => {
          if (requestedBatchId && data.some((b) => b.id === requestedBatchId)) {
            return requestedBatchId;
          }
          return prev && data.some((b) => b.id === prev) ? prev : data[0].id;
        });
      } else {
        setSelectedBatchId("");
      }
    } catch (err: any) {
      if (reqId !== batchesReqIdRef.current) return;
      console.error("Error loading batches for attendance:", err);
      setNotice({ type: "error", message: err?.message || "Failed to load active institute batches." });
    } finally {
      if (reqId === batchesReqIdRef.current) {
        setLoadingBatches(false);
      }
    }
  };

  // 2. Load Roll Call when batch or date changes
  useEffect(() => {
    if (selectedBatchId && sessionDate) {
      loadRollCall(selectedBatchId, sessionDate);
    } else {
      setStudents([]);
      setSession(null);
    }
  }, [selectedBatchId, sessionDate]);

  const rollCallReqIdRef = useRef(0);

  const loadRollCall = async (batchId: string, date: string) => {
    const reqId = ++rollCallReqIdRef.current;
    setLoadingRollCall(true);
    setHasUnsavedChanges(false);
    // Clear stale roster immediately so a failed load cannot overwrite another batch
    setStudents([]);
    setSession(null);
    try {
      const [data, allDefaulters] = await Promise.all([
        attendanceService.getBatchRollCall(batchId, date),
        attendanceService.getBatchDefaulters(batchId, 101.0).catch(() => []),
      ]);
      if (reqId !== rollCallReqIdRef.current) return;
      setSession(data.session);
      setStudents(data.students);
      setSummary(data.summary);
      setComplianceAnalytics(computeAttendanceAnalytics(allDefaulters));
    } catch (err: any) {
      if (reqId !== rollCallReqIdRef.current) return;
      console.error("Error loading roll call:", err);
      setSession(null);
      setStudents([]);
      setSummary({
        total_enrolled: 0,
        present_count: 0,
        absent_count: 0,
        late_count: 0,
        leave_count: 0,
        attendance_rate: 100,
      });
      setNotice({ type: "error", message: err.message || "Failed to load batch roll call." });
    } finally {
      if (reqId === rollCallReqIdRef.current) {
        setLoadingRollCall(false);
      }
    }
  };

  const confirmSwitchIfUnsaved = async (): Promise<boolean> => {
    if (!hasUnsavedChanges) return true;
    return confirmAction({
      title: "Discard Unsaved Attendance?",
      message: "You have unsaved attendance changes for the current batch/date. Discard them and continue?",
      confirmLabel: "Discard Changes",
      variant: "warning",
    });
  };

  const handleBatchChange = async (nextBatchId: string) => {
    if (nextBatchId === selectedBatchId) return;
    if (!(await confirmSwitchIfUnsaved())) return;
    setSelectedBatchId(nextBatchId);
  };

  const handleDateChange = async (nextDate: string) => {
    if (!nextDate || nextDate === sessionDate) return;
    if (nextDate > getTodayDateString()) {
      setNotice({ type: "error", message: "Attendance cannot be marked for future dates." });
      return;
    }
    if (attendanceModuleTab === "student" && !(await confirmSwitchIfUnsaved())) return;
    setSessionDate(nextDate);
  };

  // 3. Roll call state mutations
  const handleStatusChange = (studentId: string, newStatus: AttendanceStatus) => {
    setStudents((prev) => {
      const updated = prev.map((s) => (s.student_id === studentId ? { ...s, status: newStatus } : s));
      recalculateSummary(updated);
      return updated;
    });
    setHasUnsavedChanges(true);
  };

  const handleNoteChange = (studentId: string, note: string) => {
    setStudents((prev) =>
      prev.map((s) => (s.student_id === studentId ? { ...s, note: note || undefined } : s))
    );
    setHasUnsavedChanges(true);
  };

  const handleBulkStatusChange = (bulkStatus: AttendanceStatus) => {
    setStudents((prev) => {
      const updated = prev.map((s) => ({ ...s, status: bulkStatus }));
      recalculateSummary(updated);
      return updated;
    });
    setHasUnsavedChanges(true);
  };

  const recalculateSummary = (list: RollCallStudent[]) => {
    let p = 0;
    let a = 0;
    let l = 0;
    let e = 0;
    list.forEach((s) => {
      if (s.status === "present") p++;
      else if (s.status === "absent") a++;
      else if (s.status === "late") l++;
      else if (s.status === "leave") e++;
    });
    const total = list.length;
    const rate = total > 0 ? Math.round(((p + l) / total) * 100) : 100;
    setSummary({
      total_enrolled: total,
      present_count: p,
      absent_count: a,
      late_count: l,
      leave_count: e,
      attendance_rate: rate,
    });
  };

  // 4. Save Attendance
  const handleSaveAttendance = async () => {
    if (!selectedBatchId || saving) return;
    if (sessionDate > getTodayDateString()) {
      setNotice({ type: "error", message: "Attendance cannot be submitted for future dates." });
      return;
    }
    if (students.length === 0) {
      setNotice({ type: "info", message: "No students in this batch to record attendance for." });
      return;
    }

    setSaving(true);
    try {
      const res = await attendanceService.saveBatchAttendance({
        batch_id: selectedBatchId,
        session_date: sessionDate,
        records: students.map((s) => ({
          student_id: s.student_id,
          status: s.status,
          note: s.note,
        })),
      });

      setHasUnsavedChanges(false);

      let autoMsg = "";
      if (res.absent_count > 0) {
        try {
          const absentStudents = students
            .filter((s) => s.status === "absent")
            .map((s) => ({
              student_id: s.student_id,
              student_name: s.full_name,
              parent_phone: s.parent_phone,
              phone: s.phone,
            }));

          const autoRes = await whatsappAutomationService.scheduleBatchAttendance5MinDispatch({
            batchId: selectedBatchId,
            batchName: currentBatch?.name || "Batch",
            sessionDate: sessionDate,
            absentStudents,
          });
          if (autoRes.queuedCount > 0) {
            autoMsg = ` • Scheduled 5-minute delayed WhatsApp absent notices for ${autoRes.queuedCount} parents.`;
          }
        } catch (autoErr) {
          console.warn("Auto-dispatch error:", autoErr);
        }
      }

      setNotice({
        type: "success",
        message: `Attendance submitted successfully for ${res.total_marked} students (${res.present_count} present, ${res.absent_count} absent).${autoMsg}`,
      });

      // Reload to get updated session info and record IDs
      await loadRollCall(selectedBatchId, sessionDate);
    } catch (err: any) {
      console.error("Failed to save attendance:", err);
      setNotice({ type: "error", message: err.message || "Failed to record attendance." });
    } finally {
      setSaving(false);
    }
  };

  const handleNotifySingleStudent = (s: RollCallStudent) => {
    setWhatsappModalData({
      isOpen: true,
      type: "absent_alert",
      targets: [
        {
          student_id: s.student_id,
          student_name: s.full_name,
          batch_name: currentBatch?.name,
          date: sessionDate,
          phone: s.phone,
          parent_name: s.parent_name,
          parent_phone: s.parent_phone,
          parent_relation: s.parent_relation,
        },
      ],
    });
  };

  const handleNotifyAllAbsent = () => {
    const absentStudents = students.filter((s) => s.status === "absent");
    if (absentStudents.length === 0) return;
    setWhatsappModalData({
      isOpen: true,
      type: "absent_alert",
      targets: absentStudents.map((s) => ({
        student_id: s.student_id,
        student_name: s.full_name,
        batch_name: currentBatch?.name,
        date: sessionDate,
        phone: s.phone,
        parent_name: s.parent_name,
        parent_phone: s.parent_phone,
        parent_relation: s.parent_relation,
      })),
    });
  };

  const currentBatch = batches.find((b) => b.id === selectedBatchId);

  return (
    <div className="space-y-5">
      {notice && (
        <AlertNotice
          type={notice.type}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Top Header */}
      <div className="welcome-row">
        <div>
          <div className="eyebrow">DAILY ACADEMIC OPERATIONS</div>
          <h1>Batch Attendance Register</h1>
          <p>
            {role === "teacher"
              ? "Record and manage student attendance for your assigned batches."
              : "Audit and verify daily roll call across all coaching institute batches."}
          </p>
        </div>

        {attendanceModuleTab === "student" && (
          <div className="flex flex-wrap items-center gap-2">
            {selectedBatchId && students.length > 0 && (
              <Button
                variant="outline"
                onClick={() =>
                  attendanceService.exportAttendanceToCsv(
                    currentBatch?.name || "Batch",
                    sessionDate,
                    students
                  )
                }
                icon={<Download size={15} className="text-slate-600" />}
              >
                Export CSV
              </Button>
            )}

            {selectedBatchId && summary.absent_count > 0 && (
              <Button
                variant="outline"
                onClick={handleNotifyAllAbsent}
                icon={<MessageSquare size={15} className="text-emerald-600 dark:text-emerald-400" />}
                className="border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
              >
                Notify Absent ({summary.absent_count})
              </Button>
            )}

            {selectedBatchId && (
              <Button
                variant="outline"
                onClick={() => setIsDefaultersOpen(true)}
                icon={<AlertTriangle size={15} className="text-amber-500" />}
              >
                Defaulters (&lt;75%)
              </Button>
            )}

            <Button
              variant="primary"
              onClick={handleSaveAttendance}
              isLoading={saving}
              disabled={saving || loadingRollCall || students.length === 0 || (!hasUnsavedChanges && session !== null)}
              icon={<ClipboardCheck size={16} />}
            >
              {session ? (hasUnsavedChanges ? "Update Attendance Roll" : "Saved & Verified") : "Save Attendance Roll"}
            </Button>
          </div>
        )}
      </div>

      {/* Module Sub-Tabs (Student Roll Call vs Teacher Attendance) */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
        <button
          type="button"
          onClick={() => setAttendanceModuleTab("student")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            attendanceModuleTab === "student"
              ? "bg-[#102f50] dark:bg-blue-600 text-amber-300 dark:text-white shadow-sm"
              : "bg-white dark:bg-[#111c2e] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700"
          }`}
        >
          <Users size={15} />
          Student Roll Call
        </button>

        {role !== "teacher" && (
          <button
            type="button"
            onClick={() => setAttendanceModuleTab("teacher")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              attendanceModuleTab === "teacher"
                ? "bg-[#102f50] dark:bg-blue-600 text-amber-300 dark:text-white shadow-sm"
                : "bg-white dark:bg-[#111c2e] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700"
            }`}
          >
            <GraduationCap size={15} />
            Faculty & Staff Attendance
          </button>
        )}
      </div>

      {attendanceModuleTab === "teacher" ? (
        <div className="space-y-4">
          {/* Teacher Date Selector */}
          <div className="bg-white dark:bg-[#111c2e] p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shrink-0">
                <Calendar size={15} className="text-[#16466f] dark:text-blue-400" />
                Attendance Date:
              </label>
              <input
                type="date"
                max={getTodayDateString()}
                value={sessionDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 bg-white dark:bg-[#0f1a2c] font-mono outline-none focus:border-[#16466f] dark:focus:border-blue-500"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleDateChange(getYesterdayDateString())}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Yesterday
              </button>
              <button
                type="button"
                onClick={() => handleDateChange(getTodayDateString())}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 cursor-pointer"
              >
                Today
              </button>
            </div>
          </div>

          <TeacherAttendanceTable sessionDate={sessionDate} />
        </div>
      ) : (
        <>
          {/* Controls & Filter Bar */}
          <section className="bg-white dark:bg-[#111c2e] p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Batch Selection */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shrink-0">
            <Users size={15} className="text-[#16466f] dark:text-blue-400" />
            Select Batch:
          </label>
          {loadingBatches ? (
            <div className="h-9 px-3 flex items-center text-xs text-slate-400">Loading batches...</div>
          ) : batches.length === 0 ? (
            <div className="text-xs text-rose-600 dark:text-rose-400 font-semibold">No active batches available</div>
          ) : (
            <select
              value={selectedBatchId}
              onChange={(e) => handleBatchChange(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-[#0f1a2c] outline-none focus:border-[#16466f] dark:focus:border-blue-500 min-w-[200px]"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.course_name})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Date Selection */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shrink-0">
            <Calendar size={15} className="text-[#16466f] dark:text-blue-400" />
            Session Date:
          </label>
          <input
            type="date"
            value={sessionDate}
            onChange={(e) => handleDateChange(e.target.value)}
            max={getTodayDateString()}
            className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 bg-white dark:bg-[#0f1a2c] outline-none focus:border-[#16466f] dark:focus:border-blue-500"
          />
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleDateChange(getTodayDateString())}
              className={`px-2.5 py-1.5 text-xs rounded-lg font-semibold transition-colors cursor-pointer ${
                sessionDate === getTodayDateString()
                  ? "bg-[#16466f] dark:bg-blue-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => handleDateChange(getYesterdayDateString())}
              className={`px-2.5 py-1.5 text-xs rounded-lg font-semibold transition-colors cursor-pointer ${
                sessionDate === getYesterdayDateString()
                  ? "bg-[#16466f] dark:bg-blue-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              Yesterday
            </button>
          </div>
        </div>
      </section>

      {/* KPI Stats Banner */}
      {selectedBatchId && students.length > 0 && (
        <AttendanceStats summary={summary} />
      )}

      {/* Phase 6: Cumulative Batch Attendance Compliance Analytics Tiers */}
      {selectedBatchId && complianceAnalytics && complianceAnalytics.totalTrackedStudents > 0 && (
        <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#16466f] dark:text-blue-400 block">
              Cumulative Batch Compliance Analytics ({complianceAnalytics.totalTrackedStudents} Tracked)
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-300">
              Mean Attendance: <b>{complianceAnalytics.averageAttendanceRate}%</b> • Below 75% Policy:{" "}
              <b className="text-rose-600 dark:text-rose-400">{complianceAnalytics.defaulterCount} students</b>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {complianceAnalytics.tiers.map((t) => {
              const badgeClass =
                t.tier === "exemplary"
                  ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"
                  : t.tier === "compliant"
                  ? "bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-300"
                  : t.tier === "watchlist"
                  ? "bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300"
                  : "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300";
              return (
                <span key={t.tier} className={`px-2.5 py-1 rounded-lg border font-bold ${badgeClass}`}>
                  {t.label} ({t.thresholdLabel}): {t.count}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Audit Banner if session was previously taken */}
      {session && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/80 flex items-center justify-between text-xs text-emerald-900 dark:text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Attendance roll recorded for <b>{sessionDate}</b>
              {session.taken_by_name && (
                <> by <b>{session.taken_by_name}</b></>
              )}
            </span>
          </div>
          {hasUnsavedChanges && (
            <span className="font-bold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 rounded-md text-[11px]">
              Unsaved Changes
            </span>
          )}
        </div>
      )}

      {/* Roll Call Table / States */}
      {loadingRollCall ? (
        <div className="py-20 flex flex-col items-center justify-center bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200/80 dark:border-slate-800">
          <LoadingSpinner size="lg" />
          <span className="mt-3 text-xs text-slate-500 dark:text-slate-400 font-medium">Fetching batch roll call...</span>
        </div>
      ) : batches.length === 0 ? (
        <EmptyState
          title="No Active Batches"
          description="Create and activate student batches to begin recording daily attendance."
        />
      ) : students.length === 0 ? (
        <EmptyState
          title="No Students Enrolled"
          description={`There are currently no active students assigned to ${currentBatch?.name || "this batch"}. Enroll students to record attendance.`}
        />
      ) : (
        <RollCallTable
          students={students}
          batchName={currentBatch?.name || "Batch"}
          onStatusChange={handleStatusChange}
          onNoteChange={handleNoteChange}
          onBulkStatusChange={handleBulkStatusChange}
          onNotifyStudent={handleNotifySingleStudent}
        />
      )}
        </>
      )}

      {/* Defaulters Modal */}
      {selectedBatchId && (
        <AttendanceDefaultersModal
          isOpen={isDefaultersOpen}
          onClose={() => setIsDefaultersOpen(false)}
          batchId={selectedBatchId}
          batchName={currentBatch?.name || "Batch"}
        />
      )}

      {/* WhatsApp One-Click Notification Modal */}
      <WhatsAppNotificationModal
        isOpen={whatsappModalData.isOpen}
        onClose={() => setWhatsappModalData((prev) => ({ ...prev, isOpen: false }))}
        type={whatsappModalData.type}
        targets={whatsappModalData.targets}
        onSuccess={(count) => {
          setNotice({
            type: "success",
            message: `${count} WhatsApp notification(s) successfully queued for dispatch.`,
          });
        }}
      />
    </div>
  );
};
