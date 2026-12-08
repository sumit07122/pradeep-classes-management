import React, { useState, useEffect } from "react";
import { Modal, Input, Select, Button } from "../common";
import { studentsService } from "../../services/studentsService";
import type { Student, StudentStatus } from "../../types";

interface StudentEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student | null;
  onSuccess: (updated: Student) => void;
}

const CLASSES = [
  "Nursery",
  "LKG",
  "UKG",
  "1st",
  "2nd",
  "3rd",
  "4th",
  "5th",
  "6th",
  "7th",
  "8th",
  "9th",
  "10th",
  "11th",
  "12th",
  "Dropper / Repeaters",
];

function normalizeOrdinalClass(val?: string): string {
  const raw = (val || "").trim();
  if (!raw) return CLASSES[0];
  if (CLASSES.includes(raw)) return raw;
  const m = raw.match(/^class\s*(\d{1,2})$/i) || raw.match(/^(\d{1,2})$/);
  if (m) {
    const n = Number(m[1]);
    const suffix = n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th";
    return `${n}${suffix}`;
  }
  return raw;
}

export const StudentEditModal: React.FC<StudentEditModalProps> = ({
  isOpen,
  onClose,
  student,
  onSuccess,
}) => {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [gender, setGender] = useState<"male" | "female" | "other">("male");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("Mathura");
  const [className, setClassName] = useState(CLASSES[0]);
  const [parentName, setParentName] = useState("");
  const [parentPhone, setParentPhone] = useState("");
  const [parentRelation, setParentRelation] = useState("Father");
  const [parentEmail, setParentEmail] = useState("");
  const [emergencyContact, setEmergencyContact] = useState("");
  const [status, setStatus] = useState<StudentStatus>("active");
  const [notes, setNotes] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (student && isOpen) {
      setFullName(student.full_name);
      setPhone(student.phone || "");
      setEmail(student.email || "");
      setDateOfBirth(student.date_of_birth || "");
      setGender(((student.gender || "male").toLowerCase() as "male" | "female" | "other") || "male");
      setAddress(student.address || "");
      setCity(student.city || "Mathura");
      setClassName(normalizeOrdinalClass(student.class_name));
      setParentName(student.parent_name || "");
      setParentPhone(student.parent_phone || "");
      setParentRelation(student.parent_relation || "Father");
      setParentEmail(student.parent_email || "");
      setEmergencyContact(student.emergency_contact || "");
      const normalizedStatus = (student.status || "active").toLowerCase().replace(/\s+/g, "_");
      setStatus((normalizedStatus === "inactive" ? "archived" : normalizedStatus) as StudentStatus);
      setNotes(student.notes || "");
      setError(null);
    }
  }, [student, isOpen]);

  if (!student) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError("Full name is required.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const res = await studentsService.updateStudent(student.id, {
      full_name: fullName.trim(),
      phone: phone.trim(),
      email: email.trim() || undefined,
      date_of_birth: dateOfBirth || undefined,
      gender,
      address: address.trim() || undefined,
      city: city.trim() || "Mathura",
      class_name: className,
      parent_name: parentName.trim() || undefined,
      parent_phone: parentPhone.trim() || undefined,
      parent_relation: parentRelation,
      parent_email: parentEmail.trim() || undefined,
      emergency_contact: emergencyContact.trim() || undefined,
      status,
      notes: notes.trim() || undefined,
    });

    setIsSubmitting(false);

    if (res.error || !res.data) {
      setError(res.error || "Failed to update student profile.");
      return;
    }

    onSuccess(res.data);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Edit Profile: ${student.full_name}`}
      subtitle="STUDENT RECORD UPDATE"
    >
      <form onSubmit={handleSubmit} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
        {error && (
          <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-700 rounded-lg">
            {error}
          </div>
        )}

        <div className="space-y-3">
          <Input
            label="Student Full Name *"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Student Mobile *"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <Input
              label="Student Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Date of Birth"
              type="date"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
            />
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Gender</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as any)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs text-slate-800 bg-white outline-none focus:border-[#16466f]"
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as StudentStatus)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs text-slate-800 bg-white outline-none focus:border-[#16466f]"
              >
                <option value="active">Active</option>
                <option value="on_hold">On Hold</option>
                <option value="alumni">Alumni / Passed Out</option>
                <option value="dropped_out">Dropped Out</option>
                <option value="rusticated">Rusticated</option>
                <option value="archived">Archived / Inactive</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Enrolled Class"
              options={CLASSES}
              value={className}
              onChange={(e) => setClassName(e.target.value)}
            />
            <Input
              label="City"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </div>

          <Input
            label="Residential Address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />

          <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Parent / Guardian Name"
              value={parentName}
              onChange={(e) => setParentName(e.target.value)}
            />
            <Input
              label="Parent Mobile"
              value={parentPhone}
              onChange={(e) => setParentPhone(e.target.value)}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting}>
            Save Changes
          </Button>
        </div>
      </form>
    </Modal>
  );
};
