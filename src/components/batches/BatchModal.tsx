import React, { useState, useEffect } from "react";
import { Modal, Input, Select, Button, FormSection } from "../common";
import { batchesService, COACHING_CLASSROOMS } from "../../services/batchesService";
import { CourseManagerModal } from "./CourseManagerModal";
import { Plus } from "lucide-react";
import type { Batch, BatchStatus } from "../../types";

interface BatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (batchData: Partial<Batch>) => Promise<boolean | { ok: boolean; error?: string }>;
  initialData?: Batch | null;
}

export const BatchModal: React.FC<BatchModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialData,
}) => {
  const isEditing = Boolean(initialData);

  const [courses, setCourses] = useState<string[]>([]);
  const [isCourseManagerOpen, setIsCourseManagerOpen] = useState(false);
  const [name, setName] = useState("");
  const [courseName, setCourseName] = useState("");
  const [academicYear, setAcademicYear] = useState("2026-2027");
  const [maxCapacity, setMaxCapacity] = useState(40);
  const [timing, setTiming] = useState("04:00 PM - 06:00 PM");
  const [roomNumber, setRoomNumber] = useState(COACHING_CLASSROOMS[0]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [status, setStatus] = useState<BatchStatus>("active");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCourses = async () => {
    const res = await batchesService.getCourses();
    const list =
      initialData?.course_name && !res.data.includes(initialData.course_name)
        ? [initialData.course_name, ...res.data]
        : res.data;
    setCourses(list);
    if (!initialData?.course_name && !courseName && list.length > 0) {
      setCourseName(list[0]);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadCourses();
    }
  }, [isOpen]);

  useEffect(() => {
    if (initialData) {
      setName(initialData.name);
      setCourseName(initialData.course_name);
      setAcademicYear(initialData.academic_year || "2026-2027");
      setMaxCapacity(initialData.max_capacity || 40);
      setTiming(initialData.timing || "");
      setRoomNumber(initialData.room_number || COACHING_CLASSROOMS[0]);
      setStartDate(initialData.start_date || "");
      setEndDate(initialData.end_date || "");
      setStatus(initialData.status || "active");
    } else {
      setName("");
      setCourseName(courses[0] || "");
      setAcademicYear("2026-2027");
      setMaxCapacity(40);
      setTiming("04:00 PM - 06:00 PM");
      setRoomNumber(COACHING_CLASSROOMS[0]);
      setStartDate("");
      setEndDate("");
      setStatus("active");
    }
    setError(null);
  }, [initialData, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Batch name is required.");
      return;
    }
    if (!courseName.trim()) {
      setError("Please select a target course.");
      return;
    }
    if (maxCapacity < 1) {
      setError("Maximum capacity must be at least 1 student.");
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setError("Target end date cannot be earlier than the start date.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const payload: Partial<Batch> = {
      name: name.trim(),
      course_name: courseName.trim(),
      academic_year: academicYear.trim() || "2026-2027",
      max_capacity: Number(maxCapacity),
      timing: timing.trim(),
      room_number: roomNumber.trim(),
      start_date: startDate || "",
      end_date: endDate || "",
      status,
      is_active: status === "active",
    };

    try {
      const result = await onSave(payload);
      const ok = typeof result === "boolean" ? result : result.ok;
      if (ok) {
        onClose();
      } else if (typeof result === "object" && result.error) {
        setError(result.error);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to save batch.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Batch: ${initialData?.name}` : "Create New Learning Batch"}
      subtitle="ACADEMIC GROUP CONFIGURATION"
      maxWidth="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form="batch-config-form" variant="primary" isLoading={isSubmitting}>
            {isEditing ? "Save Changes" : "Create Batch"}
          </Button>
        </div>
      }
    >
      <form id="batch-config-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 rounded-xl">
            {error}
          </div>
        )}

        <FormSection stepNumber={1} title="Batch Identity & Target Course">
          <Input
            label="Batch Name"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. JEE Morning Advanced 2027"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div className="w-full space-y-1.5 text-left">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Target Course <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setIsCourseManagerOpen(true)}
                  className="text-[11px] font-bold text-[#16466f] dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={11} /> Manage Courses
                </button>
              </div>
              <select
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                className="w-full h-12 sm:h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 text-base sm:text-sm px-3.5 outline-none transition focus:border-[#16466f] dark:focus:border-blue-500 focus:ring-2 focus:ring-[#16466f]/20"
              >
                {courses.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <Input
              label="Academic Year"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              placeholder="2026-2027"
            />
          </div>
        </FormSection>

        <FormSection stepNumber={2} title="Schedule & Classroom Capacity">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Max Capacity"
              type="number"
              min={1}
              max={200}
              required
              value={maxCapacity}
              onChange={(e) => setMaxCapacity(parseInt(e.target.value) || 1)}
            />

            <Input
              label="Class Timing"
              value={timing}
              onChange={(e) => setTiming(e.target.value)}
              placeholder="04:00 PM - 06:00 PM"
            />

            <Select
              label="Assigned Classroom"
              required
              options={COACHING_CLASSROOMS}
              value={roomNumber}
              onChange={(e) => setRoomNumber(e.target.value)}
            />
          </div>
        </FormSection>

        <FormSection stepNumber={3} title="Session Dates & Lifecycle Status">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Start Date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />

            <Input
              label="Target End Date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />

            <Select
              label="Batch Status"
              value={status}
              onChange={(e) => setStatus(e.target.value as BatchStatus)}
              options={[
                { value: "active", label: "Active (Enrolling & Ongoing)" },
                { value: "completed", label: "Completed (Curriculum Finished)" },
                { value: "archived", label: "Archived (Inactive)" },
              ]}
            />
          </div>
        </FormSection>
      </form>

      <CourseManagerModal
        isOpen={isCourseManagerOpen}
        onClose={() => setIsCourseManagerOpen(false)}
        onCoursesUpdated={(updated) => {
          setCourses(updated);
          if (updated.length > 0 && !courseName) {
            setCourseName(updated[0]);
          }
        }}
        currentCourses={courses}
      />
    </Modal>
  );
};
