import React, { useState, useEffect } from "react";
import { Modal, Input, Button } from "../common";
import { Plus, BookOpen, CheckCircle2, IndianRupee } from "lucide-react";
import { batchesService } from "../../services/batchesService";
import { feesService } from "../../services/feesService";
import type { FeeStructure } from "../../types/fees";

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
  const [courseFee, setCourseFee] = useState("");
  const [academicYear, setAcademicYear] = useState("2026-2027");
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      feesService.getFeeStructures().then(setFeeStructures).catch(() => {});
    }
  }, [isOpen]);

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

    const parsedFee = courseFee.trim() ? Number(courseFee) : 0;
    if (courseFee.trim() && (Number.isNaN(parsedFee) || parsedFee < 0)) {
      setError("Please enter a valid course fee amount.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setSuccessNotice(null);

    const res = await batchesService.createCourse(trimmed);

    if (res.error) {
      setIsSubmitting(false);
      setError(res.error);
      return;
    }

    if (parsedFee > 0) {
      await feesService.createFeeStructure({
        course_name: trimmed,
        academic_year: academicYear.trim() || "2026-2027",
        total_fee: parsedFee,
        description: `Standard course fee for ${trimmed}`,
      });
      const updatedFees = await feesService.getFeeStructures();
      setFeeStructures(updatedFees);
    }

    setIsSubmitting(false);
    setSuccessNotice(
      parsedFee > 0
        ? `Course "${trimmed}" added with ₹${parsedFee.toLocaleString("en-IN")} fee plan.`
        : `Course "${trimmed}" added successfully.`
    );
    setNewCourseName("");
    setCourseFee("");
    onCoursesUpdated(res.data);
  };

  const getCourseFee = (course: string): number | null => {
    const match = feeStructures.find(
      (fs) => fs.course_name.toLowerCase() === course.toLowerCase()
    );
    return match ? match.total_fee : null;
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Manage Coaching Courses & Fees"
      subtitle="CUSTOM COURSES & COURSE FEE CONFIGURATION"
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

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Course Fee (₹)"
              type="number"
              min={0}
              value={courseFee}
              onChange={(e) => setCourseFee(e.target.value)}
              placeholder="e.g. 12000"
              icon={<IndianRupee size={15} />}
            />
            <Input
              label="Academic Session"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              placeholder="2026-2027"
            />
          </div>

          <Button
            type="submit"
            variant="primary"
            size="md"
            className="w-full justify-center"
            isLoading={isSubmitting}
            icon={<Plus size={16} />}
          >
            Add Custom Course & Fee
          </Button>
        </form>

        <div className="pt-3 border-t border-slate-100">
          <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
            Active Coaching Courses ({currentCourses.length})
          </h4>
          <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
            {currentCourses.map((course, idx) => {
              const fee = getCourseFee(course);
              return (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs text-slate-800 font-medium"
                >
                  <span className="truncate pr-2">{course}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    {fee !== null ? (
                      <span className="font-mono font-bold text-[#16466f] bg-[#16466f]/10 px-2 py-0.5 rounded">
                        ₹{fee.toLocaleString("en-IN")}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400 italic">No fee set</span>
                    )}
                    <span className="text-[10px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-bold">
                      Active
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
};
