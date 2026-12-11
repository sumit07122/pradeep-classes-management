import React, { useState } from 'react';
import { Search, CheckCircle2, XCircle, MessageSquare } from 'lucide-react';
import { Badge } from '../common';
import type { RollCallStudent, AttendanceStatus } from '../../types';

interface RollCallTableProps {
  students: RollCallStudent[];
  batchName: string;
  onStatusChange: (studentId: string, status: AttendanceStatus) => void;
  onNoteChange: (studentId: string, note: string) => void;
  onBulkStatusChange: (status: AttendanceStatus) => void;
  onNotifyStudent?: (student: RollCallStudent) => void;
  readOnly?: boolean;
}

export const RollCallTable: React.FC<RollCallTableProps> = ({
  students,
  batchName,
  onStatusChange,
  onNoteChange,
  onBulkStatusChange,
  onNotifyStudent,
  readOnly = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeNoteStudent, setActiveNoteStudent] = useState<string | null>(null);

  const filteredStudents = students.filter((s) => {
    const q = searchTerm.toLowerCase();
    return (
      s.full_name.toLowerCase().includes(q) ||
      s.admission_no.toLowerCase().includes(q) ||
      (s.roll_no && s.roll_no.toLowerCase().includes(q))
    );
  });

  return (
    <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
      {/* Table Toolbar */}
      <div className="p-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-50/50 dark:bg-[#0f1a2c]">
        <div className="relative flex-1 max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search student by name, admission no, or roll no..."
            className="w-full h-9 pl-9 pr-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111c2e] text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#16466f] dark:focus:border-blue-500"
          />
        </div>

        {!readOnly && (
          <div className="flex items-center gap-1.5 self-end sm:self-auto">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1 hidden md:inline">Quick Set:</span>
            <button
              type="button"
              onClick={() => onBulkStatusChange('present')}
              className="h-8 px-3 text-xs font-semibold rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200/70 dark:border-emerald-800/70 transition-colors flex items-center gap-1 cursor-pointer"
            >
              <CheckCircle2 size={13} />
              All Present
            </button>
            <button
              type="button"
              onClick={() => onBulkStatusChange('absent')}
              className="h-8 px-3 text-xs font-semibold rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200/70 dark:border-rose-800/70 transition-colors flex items-center gap-1 cursor-pointer"
            >
              <XCircle size={13} />
              All Absent
            </button>
          </div>
        )}
      </div>

      {/* Mobile Roll Call Bento Cards */}
      <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
        {filteredStudents.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            {students.length === 0
              ? `No active students currently enrolled in ${batchName}.`
              : 'No students match your search.'}
          </div>
        ) : (
          filteredStudents.map((s) => (
            <div key={s.student_id} className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-extrabold text-sm text-slate-900 dark:text-slate-100 truncate">{s.full_name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {s.admission_no} • {s.class_name || 'Standard'}
                  </div>
                </div>
                <Badge
                  variant={
                    s.status === 'present'
                      ? 'success'
                      : s.status === 'absent'
                      ? 'danger'
                      : s.status === 'late'
                      ? 'warning'
                      : 'info'
                  }
                  size="sm"
                  showDot
                >
                  {s.status.toUpperCase()}
                </Badge>
              </div>

              {!readOnly && (
                <div className="grid grid-cols-5 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onStatusChange(s.student_id, 'present')}
                    className={`py-2 rounded-xl font-extrabold text-xs transition ${
                      s.status === 'present'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    P
                  </button>
                  <button
                    type="button"
                    onClick={() => onStatusChange(s.student_id, 'absent')}
                    className={`py-2 rounded-xl font-extrabold text-xs transition ${
                      s.status === 'absent'
                        ? 'bg-rose-600 text-white shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    A
                  </button>
                  <button
                    type="button"
                    onClick={() => onStatusChange(s.student_id, 'late')}
                    className={`py-2 rounded-xl font-extrabold text-xs transition ${
                      s.status === 'late'
                        ? 'bg-amber-500 text-white shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    L
                  </button>
                  <button
                    type="button"
                    onClick={() => onStatusChange(s.student_id, 'leave')}
                    className={`py-2 rounded-xl font-extrabold text-xs transition ${
                      s.status === 'leave'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    E
                  </button>
                  {onNotifyStudent ? (
                    <button
                      type="button"
                      onClick={() => onNotifyStudent(s)}
                      className="py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center"
                      title="WhatsApp Alert"
                    >
                      <MessageSquare size={15} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveNoteStudent(activeNoteStudent === s.student_id ? null : s.student_id)
                      }
                      className="py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
                      title="Note"
                    >
                      <MessageSquare size={15} />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Table Body */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs tabular-nums">
          <thead>
            <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-[#0f1a2c] text-slate-600 dark:text-slate-400 font-semibold tracking-wider text-[11px] uppercase">
              <th className="py-3 px-4">Student</th>
              <th className="py-3 px-4">Class & Section</th>
              <th className="py-3 px-4">Admission No</th>
              <th className="py-3 px-4">Roll No</th>
              <th className="py-3 px-4">Current Status</th>
              <th className="py-3 px-4 text-right">{readOnly ? 'Details' : 'Mark Presence'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredStudents.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-400">
                  {students.length === 0
                    ? `No active students currently enrolled in ${batchName}.`
                    : 'No students match your search.'}
                </td>
              </tr>
            ) : (
              filteredStudents.map((s) => {
                const initials = s.full_name
                  .split(' ')
                  .map((w) => w[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase();

                const isNoteOpen = activeNoteStudent === s.student_id;

                return (
                  <tr key={s.student_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center font-bold text-slate-700 dark:text-slate-200 text-[11px] shrink-0">
                          {initials}
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{s.full_name}</div>
                          {s.note && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 italic flex items-center gap-1 mt-0.5">
                              <MessageSquare size={10} className="shrink-0 text-amber-500" />
                              <span>{s.note}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-300 text-[11px]">
                        {s.class_name || 'Standard'}
                      </span>
                    </td>

                    <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">{s.admission_no}</td>

                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{s.roll_no || '—'}</td>

                    <td className="py-3 px-4">
                      <Badge
                        variant={
                          s.status === 'present'
                            ? 'success'
                            : s.status === 'absent'
                            ? 'danger'
                            : s.status === 'late'
                            ? 'warning'
                            : 'info'
                        }
                        size="sm"
                        showDot
                      >
                        {s.status.toUpperCase()}
                      </Badge>
                    </td>

                    <td className="py-3 px-4 text-right">
                      {readOnly ? (
                        <span className="text-slate-400 text-[11px]">Recorded</span>
                      ) : (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            title="Present"
                            onClick={() => onStatusChange(s.student_id, 'present')}
                            className={`w-8 h-8 rounded-lg font-bold text-xs transition-colors flex items-center justify-center cursor-pointer ${
                              s.status === 'present'
                                ? 'bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-600/30'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-300'
                            }`}
                          >
                            P
                          </button>

                          <button
                            type="button"
                            title="Absent"
                            onClick={() => onStatusChange(s.student_id, 'absent')}
                            className={`w-8 h-8 rounded-lg font-bold text-xs transition-colors flex items-center justify-center cursor-pointer ${
                              s.status === 'absent'
                                ? 'bg-rose-600 text-white shadow-sm ring-2 ring-rose-600/30'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 hover:text-rose-700 dark:hover:text-rose-300'
                            }`}
                          >
                            A
                          </button>

                          <button
                            type="button"
                            title="Late"
                            onClick={() => onStatusChange(s.student_id, 'late')}
                            className={`w-8 h-8 rounded-lg font-bold text-xs transition-colors flex items-center justify-center cursor-pointer ${
                              s.status === 'late'
                                ? 'bg-amber-500 text-white shadow-sm ring-2 ring-amber-500/30'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-amber-100 dark:hover:bg-amber-950/60 hover:text-amber-700 dark:hover:text-amber-300'
                            }`}
                          >
                            L
                          </button>

                          <button
                            type="button"
                            title="Leave / Excused"
                            onClick={() => onStatusChange(s.student_id, 'leave')}
                            className={`w-8 h-8 rounded-lg font-bold text-xs transition-colors flex items-center justify-center cursor-pointer ${
                              s.status === 'leave'
                                ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-600/30'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 hover:text-indigo-700 dark:hover:text-indigo-300'
                            }`}
                          >
                            E
                          </button>

                          <button
                            type="button"
                            title="Add Note"
                            onClick={() => setActiveNoteStudent(isNoteOpen ? null : s.student_id)}
                            className={`w-8 h-8 rounded-lg text-xs transition-colors flex items-center justify-center cursor-pointer ${
                              s.note
                                ? 'text-amber-600 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                                : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <MessageSquare size={13} />
                          </button>

                          {onNotifyStudent && (
                            <button
                              type="button"
                              title={`Send WhatsApp Alert (${s.status.toUpperCase()})`}
                              onClick={() => onNotifyStudent(s)}
                              className="w-8 h-8 rounded-lg text-xs transition-colors flex items-center justify-center text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 hover:text-emerald-700 cursor-pointer"
                            >
                              <MessageSquare size={13} className="text-emerald-600 dark:text-emerald-400" />
                            </button>
                          )}
                        </div>
                      )}

                      {/* Note Inline Expansion */}
                      {isNoteOpen && !readOnly && (
                        <div className="mt-2 text-left">
                          <input
                            type="text"
                            value={s.note || ''}
                            onChange={(e) => onNoteChange(s.student_id, e.target.value)}
                            placeholder="Add reason (e.g. sick leave, bus delayed)..."
                            className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-[#16466f] dark:focus:border-blue-500 bg-white dark:bg-[#0f1a2c] text-slate-800 dark:text-slate-100"
                            autoFocus
                          />
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
