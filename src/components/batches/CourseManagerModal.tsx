import React, { useState } from "react";
import { Modal, Input, Button } from "../common";
import { Plus, BookOpen, CheckCircle2 } from "lucide-react";
import { batchesService } from "../../services/batchesService";

interface CourseManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCoursesUpdated: (updatedCourses: string[]) => void;
  currentCourses: string[];
}

export const CourseManagerModal: React.FC<CourseManagerModalProps> = ({
  isOpen,
  onClose,
  onCoursesUpdated,
  currentCourses,
}) => {
  const [newCourseName, setNewCourseName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const handleAddCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCourseName.trim();
    if (!trimmed) {
      setError("Course name is required.");
      return;
    }

    if (currentCourses.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setError("A course with this name already exists.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setSuccessNotice(null);

    const res = await batchesService.createCourse(trimmed);
    setIsSubmitting(false);

    if (res.error) {
      setError(res.error);
    } else {
      setSuccessNotice(`Course "${trimmed}" added successfully.`);
      setNewCourseName("");
      onCoursesUpdated(res.data);
      setTimeout(() => {
        setSuccessNotice(null);
        onClose();
      }, 1000);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Manage Coaching Courses"
      subtitle="ACADEMIC CURRICULUM CONFIGURATION"
      maxWidth="md"
    >
      <div className="space-y-4">
        {error && (
          <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-700 rounded-lg">
            {error}
          </div>
        )}

        {successNotice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 rounded-lg flex items-center gap-1.5">
            <CheckCircle2 size={15} />
            <span>{successNotice}</span>
          </div>
        )}

        <form onSubmit={handleAddCourse} className="space-y-3">
          <Input
            label="Create New Target Course *"
            required
            autoFocus
            value={newCourseName}
            onChange={(e) => setNewCourseName(e.target.value)}
            placeholder="e.g. NDA Foundation / Sainik 6th Entrance"
            icon={<BookOpen size={16} />}
          />
          <Button
            type="submit"
            variant="primary"
            size="md"
            className="w-full justify-center"
            isLoading={isSubmitting}
            icon={<Plus size={16} />}
          >
            Add Custom Course
          </Button>
        </form>

        <div className="pt-3 border-t border-slate-100">
          <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
            Active Coaching Courses ({currentCourses.length})
          </h4>
          <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
            {currentCourses.map((course, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200/80 text-xs text-slate-800 font-medium"
              >
                <span>{course}</span>
                <span className="text-[10px] bg-slate-200/70 text-slate-600 px-2 py-0.5 rounded-full font-bold">
                  Active
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
};
