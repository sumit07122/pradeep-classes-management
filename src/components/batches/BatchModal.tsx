import React, { useState, useEffect } from "react";
import { Modal, Input, Select, Button } from "../common";
import { batchesService, COACHING_CLASSROOMS } from "../../services/batchesService";
import { CourseManagerModal } from "./CourseManagerModal";
import { Plus } from "lucide-react";
import type { Batch, BatchStatus } from "../../types";

interface BatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (batchData: Partial<Batch>) => Promise<boolean>;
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
    setCourses(res.data);
    if (!courseName && res.data.length > 0) {
      setCourseName(res.data[0]);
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
    if (maxCapacity < 1) {
      setError("Maximum capacity must be at least 1 student.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const payload: Partial<Batch> = {
      name: name.trim(),
      course_name: courseName,
      academic_year: academicYear.trim(),
      max_capacity: Number(maxCapacity),
      timing: timing.trim() || undefined,
      room_number: roomNumber.trim() || undefined,
      start_date: startDate || undefined,
      end_date: endDate || undefined,
      status,
      is_active: status === "active",
    };

    try {
      const success = await onSave(payload);
      if (success) {
        onClose();
      }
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
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-700 rounded-lg">
            {error}
          </div>
        )}

        <Input
          label="Batch Name *"
          required
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. JEE Morning Advanced 2027"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">Target Course *</label>
              <button
                type="button"
                onClick={() => setIsCourseManagerOpen(true)}
                className="text-[11px] font-bold text-[#16466f] hover:underline flex items-center gap-1"
              >
                <Plus size={11} /> Manage Courses
              </button>
            </div>
            <select
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#16466f]"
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input
            label="Max Capacity *"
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
            label="Assigned Classroom *"
            options={COACHING_CLASSROOMS}
            value={roomNumber}
            onChange={(e) => setRoomNumber(e.target.value)}
          />
        </div>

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

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Batch Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as BatchStatus)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs text-slate-800 bg-white outline-none focus:border-[#16466f]"
            >
              <option value="active">Active (Enrolling & Ongoing)</option>
              <option value="completed">Completed (Curriculum Finished)</option>
              <option value="archived">Archived (Inactive)</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting}>
            {isEditing ? "Save Changes" : "Create Batch"}
          </Button>
        </div>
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
