import React, { useState, useEffect } from "react";
import { GraduationCap, CheckCircle2, XCircle, Clock, AlertCircle, Save } from "lucide-react";
import { Button, AlertNotice, LoadingSpinner } from "../common";
import { attendanceService } from "../../services/attendanceService";

interface TeacherAttendanceTableProps {
  sessionDate: string;
}

export const TeacherAttendanceTable: React.FC<TeacherAttendanceTableProps> = ({ sessionDate }) => {
  const [teachers, setTeachers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    loadTeacherRollCall();
  }, [sessionDate]);

  const loadTeacherRollCall = async () => {
    setLoading(true);
    setNotice(null);
    try {
      const res = await attendanceService.getTeacherAttendance(sessionDate);
      setTeachers(res.teachers);
    } catch (err: any) {
      setNotice({ type: "error", message: err.message || "Failed to load faculty roll call" });
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = (teacherId: string, newStatus: string) => {
    setTeachers((prev) =>
      prev.map((t) => (t.id === teacherId ? { ...t, status: newStatus } : t))
    );
  };

  const handleRemarksChange = (teacherId: string, remarks: string) => {
    setTeachers((prev) =>
      prev.map((t) => (t.id === teacherId ? { ...t, remarks } : t))
    );
  };

  const handleMarkAllPresent = () => {
    setTeachers((prev) => prev.map((t) => ({ ...t, status: "present" })));
  };

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    const res = await attendanceService.saveTeacherAttendance(
      sessionDate,
      teachers.map((t) => ({
        teacher_id: t.id,
        status: t.status,
        remarks: t.remarks,
      }))
    );
    setSaving(false);

    if (res.error) {
      setNotice({ type: "error", message: res.error });
    } else {
      setNotice({ type: "success", message: "Faculty attendance saved successfully for " + sessionDate });
    }
  };

  const presentCount = teachers.filter((t) => t.status === "present" || t.status === "late").length;
  const absentCount = teachers.length - presentCount;
  const rate = teachers.length > 0 ? Math.round((presentCount / teachers.length) * 100) : 100;

  if (loading) {
    return <LoadingSpinner label="Loading faculty roll call..." />;
  }

  return (
    <div className="space-y-4">
      {notice && (
        <AlertNotice
          type={notice.type}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3 bg-white rounded-xl border border-slate-200">
          <div className="text-[10px] uppercase font-bold text-slate-400">Total Faculty</div>
          <div className="text-xl font-extrabold text-slate-900 mt-0.5">{teachers.length}</div>
        </div>
        <div className="p-3 bg-white rounded-xl border border-slate-200">
          <div className="text-[10px] uppercase font-bold text-emerald-600">Present Today</div>
          <div className="text-xl font-extrabold text-emerald-700 mt-0.5">{presentCount}</div>
        </div>
        <div className="p-3 bg-white rounded-xl border border-slate-200">
          <div className="text-[10px] uppercase font-bold text-rose-600">Absent / On Leave</div>
          <div className="text-xl font-extrabold text-rose-700 mt-0.5">{absentCount}</div>
        </div>
        <div className="p-3 bg-white rounded-xl border border-slate-200">
          <div className="text-[10px] uppercase font-bold text-blue-600">Faculty Compliance</div>
          <div className="text-xl font-extrabold text-blue-700 mt-0.5">{rate}%</div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="flex items-center justify-between bg-white p-3 rounded-xl border border-slate-200">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleMarkAllPresent}
          icon={<CheckCircle2 size={14} className="text-emerald-600" />}
        >
          Mark All Present
        </Button>

        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={handleSave}
          isLoading={saving}
          icon={<Save size={14} />}
        >
          Save Staff Attendance
        </Button>
      </div>

      {/* Faculty Attendance Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Faculty Member</th>
                <th className="py-3 px-4">Specialization</th>
                <th className="py-3 px-4">Roll Call Status</th>
                <th className="py-3 px-4">Notes / Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {teachers.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3 px-4 font-semibold text-slate-800 flex items-center gap-2">
                    <div className="w-7 h-7 rounded-full bg-[#102f50]/10 text-[#102f50] flex items-center justify-center font-bold text-[11px]">
                      <GraduationCap size={14} />
                    </div>
                    <span>{t.full_name}</span>
                  </td>
                  <td className="py-3 px-4 text-slate-500 font-medium">
                    {t.subject}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-1">
                      {[
                        { id: "present", label: "P", full: "Present", color: "bg-emerald-600 text-white" },
                        { id: "absent", label: "A", full: "Absent", color: "bg-rose-600 text-white" },
                        { id: "late", label: "L", full: "Late", color: "bg-amber-500 text-white" },
                        { id: "half_day", label: "HD", full: "Half Day", color: "bg-purple-600 text-white" },
                        { id: "on_leave", label: "LV", full: "Leave", color: "bg-slate-600 text-white" },
                      ].map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => handleStatusChange(t.id, st.id)}
                          title={st.full}
                          className={`w-7 h-7 rounded-lg text-[11px] font-extrabold transition-all ${
                            t.status === st.id
                              ? `${st.color} shadow-sm scale-105`
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <input
                      type="text"
                      value={t.remarks || ""}
                      onChange={(e) => handleRemarksChange(t.id, e.target.value)}
                      placeholder="Optional remarks..."
                      className="w-full max-w-xs px-2.5 py-1 text-xs rounded border border-slate-200 bg-white focus:outline-none focus:border-[#102f50]"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
