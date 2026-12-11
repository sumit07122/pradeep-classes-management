import React, { useState, useEffect } from "react";
import { Modal, Button } from "../common";
import { teachersService } from "../../services/teachersService";
import { batchesService } from "../../services/batchesService";
import { UserPlus, Trash2, GraduationCap } from "lucide-react";
import type { Batch, Teacher } from "../../types";

interface TeacherAssignModalProps {
  isOpen: boolean;
  onClose: () => void;
  batch: Batch | null;
  onUpdated: () => void;
}

export const TeacherAssignModal: React.FC<TeacherAssignModalProps> = ({
  isOpen,
  onClose,
  batch,
  onUpdated,
}) => {
  const [allTeachers, setAllTeachers] = useState<Teacher[]>([]);
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [customSubject, setCustomSubject] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ message: string; type: "success" | "error" } | null>(null);

  useEffect(() => {
    if (isOpen && batch) {
      loadTeachers();
    }
  }, [isOpen, batch]);

  const loadTeachers = async () => {
    const res = await teachersService.getTeachers();
    if (res.error) {
      setNotice({ message: res.error, type: "error" });
    }
    setAllTeachers(res.data);
  };

  if (!batch) return null;

  const currentTeacherAssignments = batch.teacher_assignments || [];
  const assignedTeacherIds = new Set(currentTeacherAssignments.map((t) => t.id));
  const availableTeachers = allTeachers.filter(
    (t) => !assignedTeacherIds.has(t.id) && t.status !== "relieved" && t.is_active !== false
  );

  const handleTeacherSelect = (teacherId: string) => {
    setSelectedTeacherId(teacherId);
    const teacher = allTeachers.find((t) => t.id === teacherId);
    if (teacher) {
      setCustomSubject(teacher.subject || "");
    }
  };

  const handleAssign = async () => {
    if (!selectedTeacherId) return;
    setIsSubmitting(true);
    setNotice(null);

    try {
      const res = await batchesService.assignTeacher(batch.id, selectedTeacherId, customSubject);
      if (res.error) {
        setNotice({ message: res.error, type: "error" });
      } else {
        setNotice({ message: "Teacher assigned successfully.", type: "success" });
        setSelectedTeacherId("");
        setCustomSubject("");
        onUpdated();
      }
    } catch (err: any) {
      setNotice({ message: err?.message || "Failed to assign teacher.", type: "error" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemove = async (teacherId: string) => {
    setIsSubmitting(true);
    setNotice(null);

    try {
      const res = await batchesService.removeTeacher(batch.id, teacherId);
      if (res.error) {
        setNotice({ message: res.error, type: "error" });
      } else {
        setNotice({ message: "Teacher removed from batch.", type: "success" });
        onUpdated();
      }
    } catch (err: any) {
      setNotice({ message: err?.message || "Failed to remove teacher.", type: "error" });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Faculty Allocation: ${batch.name}`}
      subtitle="TEACHER-BATCH ASSIGNMENT"
    >
      <div className="space-y-4">
        {notice && (
          <div
            className={`p-3 rounded-lg text-xs ${
              notice.type === "success"
                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                : "bg-red-50 text-red-800 border border-red-200"
            }`}
          >
            {notice.message}
          </div>
        )}

        {/* Currently assigned teachers */}
        <div>
          <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
            Assigned Teachers ({currentTeacherAssignments.length})
          </h4>

          {currentTeacherAssignments.length === 0 ? (
            <p className="text-xs text-slate-400 italic bg-slate-50 p-3 rounded-lg border border-slate-100">
              No faculty currently allocated to this batch.
            </p>
          ) : (
            <div className="space-y-2">
              {currentTeacherAssignments.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-[#16466f]/10 text-[#16466f] flex items-center justify-center font-bold text-xs">
                      <GraduationCap size={15} />
                    </div>
                    <div>
                      <div className="font-semibold text-xs text-slate-800">{t.full_name}</div>
                      <div className="text-[10px] text-slate-400">{t.subject}</div>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemove(t.id)}
                    disabled={isSubmitting}
                    className="text-red-600 hover:text-red-700 hover:bg-red-50 p-1"
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Assign new teacher */}
        <div className="pt-3 border-t border-slate-100">
          <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
            Assign Another Teacher
          </h4>

          {availableTeachers.length === 0 ? (
            <p className="text-xs text-slate-400">
              All active teachers are already assigned to this batch.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Select Faculty *</label>
                  <select
                    value={selectedTeacherId}
                    onChange={(e) => handleTeacherSelect(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-800 bg-white outline-none focus:border-[#16466f]"
                  >
                    <option value="">Choose teacher...</option>
                    {availableTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name} ({t.subject})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Assigned Subject in Batch *</label>
                  <input
                    type="text"
                    value={customSubject}
                    onChange={(e) => setCustomSubject(e.target.value)}
                    placeholder="e.g. Mathematics / Physics"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-800 bg-white outline-none focus:border-[#16466f]"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleAssign}
                  disabled={!selectedTeacherId || isSubmitting}
                  isLoading={isSubmitting}
                  icon={<UserPlus size={14} />}
                >
                  Assign to Batch
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end pt-3 border-t border-slate-100">
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
};
