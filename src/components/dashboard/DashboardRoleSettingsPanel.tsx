import React from "react";
import { Link } from "react-router-dom";
import {
  Sliders,
  KeyRound,
  Users,
  MessageSquare,
  Activity,
  Database,
  CheckCircle2,
} from "lucide-react";
import { Button } from "../common";
import type {
  AdminGovernanceSettings,
  RoleSpecification,
  TeacherWorkspaceSettings,
} from "../../utils/roleCapabilities";
import type { UserRole } from "../../types";

export interface DashboardRoleSettingsPanelProps {
  role: UserRole;
  isTeacher: boolean;
  isExecutive: boolean;
  roleSpec: RoleSpecification;
  adminPrefs: AdminGovernanceSettings;
  setAdminPrefs: React.Dispatch<React.SetStateAction<AdminGovernanceSettings>>;
  teacherPrefs: TeacherWorkspaceSettings;
  setTeacherPrefs: React.Dispatch<React.SetStateAction<TeacherWorkspaceSettings>>;
  onSaveAdminPrefs: (e: React.FormEvent) => void;
  onSaveTeacherPrefs: (e: React.FormEvent) => void;
}

export const DashboardRoleSettingsPanel: React.FC<DashboardRoleSettingsPanelProps> = ({
  role,
  isTeacher,
  isExecutive,
  roleSpec,
  adminPrefs,
  setAdminPrefs,
  teacherPrefs,
  setTeacherPrefs,
  onSaveAdminPrefs,
  onSaveTeacherPrefs,
}) => {
  return (
    <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Sliders size={16} className="text-[#16466f] dark:text-blue-400" />
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
              {isTeacher
                ? "Faculty Workspace Settings & Teaching Preferences"
                : `${roleSpec.displayTitle} — Campus Governance & Security Settings`}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {roleSpec.scopeSummary}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Link
            to="/settings"
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <KeyRound size={13} />
            <span>Profile &amp; Password</span>
          </Link>
          {isExecutive && (
            <>
              <Link
                to="/settings/users"
                className="px-3 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/50 text-xs font-bold text-[#16466f] dark:text-blue-300 hover:bg-blue-100/70 inline-flex items-center gap-1.5"
              >
                <Users size={13} />
                <span>User Logins</span>
              </Link>
              <Link
                to="/settings/whatsapp"
                className="px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/50 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 inline-flex items-center gap-1.5"
              >
                <MessageSquare size={13} />
                <span>WhatsApp API</span>
              </Link>
              <Link
                to="/settings/activity"
                className="px-3 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/50 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 inline-flex items-center gap-1.5"
              >
                <Activity size={13} />
                <span>Audit Log</span>
              </Link>
              {role === "admin" && (
                <Link
                  to="/settings/backup"
                  className="px-3 py-1.5 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/70 dark:bg-purple-950/50 text-xs font-bold text-purple-800 dark:text-purple-300 hover:bg-purple-100/70 inline-flex items-center gap-1.5"
                >
                  <Database size={13} />
                  <span>Backups</span>
                </Link>
              )}
            </>
          )}
        </div>
      </div>

      {isExecutive ? (
        <form onSubmit={onSaveAdminPrefs} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Defaulter Attendance Threshold (%)
              </label>
              <input
                type="number"
                min={40}
                max={99}
                value={adminPrefs.attendanceThresholdPct}
                onChange={(e) =>
                  setAdminPrefs((p) => ({
                    ...p,
                    attendanceThresholdPct: Number(e.target.value) || 75,
                  }))
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold text-slate-900 dark:text-slate-100"
              />
              <span className="block text-[10px] text-slate-400">
                Students below this % appear in the Defaulters watchlist.
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Active Academic Session
              </label>
              <input
                type="text"
                value={adminPrefs.academicSession}
                onChange={(e) =>
                  setAdminPrefs((p) => ({ ...p, academicSession: e.target.value }))
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold text-slate-900 dark:text-slate-100"
              />
              <span className="block text-[10px] text-slate-400">
                Applied to new batch enrollments and fee registers.
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Admission Number Prefix
              </label>
              <input
                type="text"
                value={adminPrefs.admissionPrefix}
                onChange={(e) =>
                  setAdminPrefs((p) => ({ ...p, admissionPrefix: e.target.value }))
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-mono font-bold text-slate-900 dark:text-slate-100"
              />
              <span className="block text-[10px] text-slate-400">
                Format prefix for auto-generated student IDs.
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-200">
              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={adminPrefs.autoWhatsAppAbsentAlert}
                  onChange={(e) =>
                    setAdminPrefs((p) => ({ ...p, autoWhatsAppAbsentAlert: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-[#16466f]"
                />
                <span>Auto-queue WhatsApp alerts on Absent roll call</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={adminPrefs.lockStudentProfileEdits}
                  onChange={(e) =>
                    setAdminPrefs((p) => ({ ...p, lockStudentProfileEdits: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-[#16466f]"
                />
                <span>Lock student self-photo updates after verification</span>
              </label>
            </div>

            <Button type="submit" variant="primary" size="sm" icon={<CheckCircle2 size={14} />}>
              Save Admin Policy
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={onSaveTeacherPrefs} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Default Roll Call Marking
              </label>
              <select
                value={teacherPrefs.defaultRollCallStatus}
                onChange={(e) =>
                  setTeacherPrefs((p) => ({
                    ...p,
                    defaultRollCallStatus: e.target.value as "present" | "absent",
                  }))
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold text-slate-900 dark:text-slate-100"
              >
                <option value="present">Mark All Present by Default</option>
                <option value="absent">Mark All Absent by Default</option>
              </select>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Default Homework Due Window (Days)
              </label>
              <input
                type="number"
                min={1}
                max={14}
                value={teacherPrefs.defaultHomeworkDueDays}
                onChange={(e) =>
                  setTeacherPrefs((p) => ({
                    ...p,
                    defaultHomeworkDueDays: Number(e.target.value) || 2,
                  }))
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Default Weekly Test Max Marks
              </label>
              <input
                type="number"
                min={10}
                max={200}
                value={teacherPrefs.defaultExamMaxMarks}
                onChange={(e) =>
                  setTeacherPrefs((p) => ({
                    ...p,
                    defaultExamMaxMarks: Number(e.target.value) || 50,
                  }))
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-200">
              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={teacherPrefs.autoPublishDiaryToPortal}
                  onChange={(e) =>
                    setTeacherPrefs((p) => ({
                      ...p,
                      autoPublishDiaryToPortal: e.target.checked,
                    }))
                  }
                  className="rounded border-slate-300 text-[#16466f]"
                />
                <span>Auto-publish Class Diary topics to Student Portal</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={teacherPrefs.doubtDeskInstantAlert}
                  onChange={(e) =>
                    setTeacherPrefs((p) => ({
                      ...p,
                      doubtDeskInstantAlert: e.target.checked,
                    }))
                  }
                  className="rounded border-slate-300 text-[#16466f]"
                />
                <span>Highlight new Student Doubt Desk queries</span>
              </label>
            </div>

            <Button type="submit" variant="primary" size="sm" icon={<CheckCircle2 size={14} />}>
              Save Faculty Preferences
            </Button>
          </div>
        </form>
      )}
    </div>
  );
};
