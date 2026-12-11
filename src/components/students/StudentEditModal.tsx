import React, { useState, useEffect } from "react";
import { AlertCircle, Printer } from "lucide-react";
import { Modal, Input, Select, Button, FormSection } from "../common";
import { SchoolSelector } from "./SchoolSelector";
import { studentsService } from "../../services/studentsService";
import { resolveStudentExtendedDetails } from "../../utils/studentMetadata";
import { printAdmissionSummaryReceipt } from "../../utils/admissionReceipt";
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
  const [alternatePhone, setAlternatePhone] = useState("");
  const [email, setEmail] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [admissionDate, setAdmissionDate] = useState("");
  const [originalAdmissionDate, setOriginalAdmissionDate] = useState("");
  const [admissionDateReason, setAdmissionDateReason] = useState("");
  const [academicSession, setAcademicSession] = useState("2026-2027");
  const [admissionType, setAdmissionType] = useState<"new" | "re_admission" | "transfer">("new");
  const [admissionSource, setAdmissionSource] = useState("walk_in");
  const [previousInstitute, setPreviousInstitute] = useState("");
  const [subjectsEnrolled, setSubjectsEnrolled] = useState("");
  const [gender, setGender] = useState<"male" | "female" | "other">("male");
  const [bloodGroup, setBloodGroup] = useState("");
  const [nationality, setNationality] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [stateName, setStateName] = useState("");
  const [pincode, setPincode] = useState("");
  const [className, setClassName] = useState(CLASSES[0]);
  const [schoolId, setSchoolId] = useState<string | undefined>(undefined);
  const [schoolName, setSchoolName] = useState("");
  const [previousSchoolName, setPreviousSchoolName] = useState("");
  const [previousClass, setPreviousClass] = useState("");
  const [schoolBoard, setSchoolBoard] = useState("");
  const [schoolType, setSchoolType] = useState("");
  const [medium, setMedium] = useState("");
  const [previousPercentage, setPreviousPercentage] = useState("");
  const [schoolDistrict, setSchoolDistrict] = useState("");
  const [schoolAddress, setSchoolAddress] = useState("");
  const [schoolContact, setSchoolContact] = useState("");
  const [schoolTransferDetails, setSchoolTransferDetails] = useState("");
  const [fatherName, setFatherName] = useState("");
  const [fatherPhone, setFatherPhone] = useState("");
  const [fatherOccupation, setFatherOccupation] = useState("");
  const [motherName, setMotherName] = useState("");
  const [motherPhone, setMotherPhone] = useState("");
  const [motherOccupation, setMotherOccupation] = useState("");
  const [parentName, setParentName] = useState("");
  const [parentPhone, setParentPhone] = useState("");
  const [parentRelation, setParentRelation] = useState("Father");
  const [parentOccupation, setParentOccupation] = useState("");
  const [parentEmail, setParentEmail] = useState("");
  const [emergencyContact, setEmergencyContact] = useState("");
  const [guardianAddress, setGuardianAddress] = useState("");
  const [status, setStatus] = useState<StudentStatus>("active");
  const [originalStatus, setOriginalStatus] = useState<StudentStatus>("active");
  const [notes, setNotes] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (student && isOpen) {
      const ext = resolveStudentExtendedDetails(student);
      const initialAdmitDate = (student.joined_on || "").slice(0, 10);
      setFullName(student.full_name);
      setPhone(student.phone || "");
      setAlternatePhone(student.alternate_phone || "");
      setEmail(student.email || "");
      setDateOfBirth(student.date_of_birth || "");
      setAdmissionDate(initialAdmitDate);
      setOriginalAdmissionDate(initialAdmitDate);
      setAdmissionDateReason("");
      setAcademicSession(student.academic_session || "2026-2027");
      setAdmissionType((student.admission_type as any) || "new");
      setAdmissionSource(student.admission_source || "walk_in");
      setPreviousInstitute(student.previous_institute || "");
      setSubjectsEnrolled(student.subjects_enrolled || "");
      setGender(
        ((student.gender || "male").toLowerCase() as "male" | "female" | "other") || "male"
      );
      setBloodGroup(student.blood_group || "");
      setNationality(student.nationality || "");
      setAddress(student.address || "");
      setCity(student.city || "");
      setDistrict(student.district || "");
      setStateName(student.state || "");
      setPincode(student.pincode || "");
      setClassName(normalizeOrdinalClass(student.class_name));
      setSchoolId(student.school_id);
      setSchoolName(ext.school_name || "");
      setPreviousSchoolName(student.previous_school_name || "");
      setPreviousClass(student.previous_class || "");
      setSchoolBoard(ext.school_board || "");
      setSchoolType(student.school_type || "");
      setMedium(ext.medium || "");
      setPreviousPercentage(ext.previous_percentage || "");
      setSchoolDistrict(student.school_district || "");
      setSchoolAddress(student.school_address || "");
      setSchoolContact(student.school_contact || "");
      setSchoolTransferDetails(student.school_transfer_details || "");
      setFatherName(student.father_name || "");
      setFatherPhone(student.father_phone || "");
      setFatherOccupation(student.father_occupation || "");
      setMotherName(student.mother_name || "");
      setMotherPhone(student.mother_phone || "");
      setMotherOccupation(student.mother_occupation || "");
      setParentName(student.parent_name || "");
      setParentPhone(student.parent_phone || "");
      setParentRelation(student.parent_relation || "Father");
      setParentOccupation(ext.parent_occupation || "");
      setParentEmail(student.parent_email || "");
      setEmergencyContact(student.emergency_contact || "");
      setGuardianAddress(student.guardian_address || "");
      const normalizedStatus = (student.status || "active").toLowerCase().replace(/\s+/g, "_");
      const resolvedStatus = (
        normalizedStatus === "inactive" ? "archived" : normalizedStatus
      ) as StudentStatus;
      setStatus(resolvedStatus);
      setOriginalStatus(resolvedStatus);
      setNotes(ext.clean_notes || "");
      setError(null);
    }
  }, [student, isOpen]);

  if (!student) return null;

  const admissionDateChanged =
    Boolean(admissionDate) && admissionDate !== (originalAdmissionDate || "");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError("Full name is required.");
      return;
    }
    if (admissionDateChanged && admissionDateReason.trim().length < 5) {
      setError(
        "Please provide an audit reason (minimum 5 characters) explaining why the admission date is being corrected."
      );
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const isMotherPrimary = parentRelation === "Mother";
      const effectiveGuardianName =
        parentName.trim() ||
        (isMotherPrimary ? motherName.trim() || fatherName.trim() : fatherName.trim() || motherName.trim()) ||
        undefined;
      const effectiveGuardianPhone =
        parentPhone.trim() ||
        (isMotherPrimary ? motherPhone.trim() || fatherPhone.trim() : fatherPhone.trim() || motherPhone.trim()) ||
        undefined;

      const statusChanged = status !== originalStatus;

      const res = await studentsService.updateStudent(student.id, {
        full_name: fullName.trim(),
        phone: phone.trim(),
        alternate_phone: alternatePhone.trim() || undefined,
        email: email.trim() || undefined,
        date_of_birth: dateOfBirth || undefined,
        joined_on: admissionDate || undefined,
        academic_session: academicSession.trim() || undefined,
        admission_type: admissionType,
        admission_source: admissionSource || undefined,
        previous_institute: previousInstitute.trim() || undefined,
        subjects_enrolled: subjectsEnrolled.trim() || undefined,
        gender,
        blood_group: bloodGroup || undefined,
        nationality: nationality.trim() || undefined,
        address: address.trim() || undefined,
        city: city.trim() || undefined,
        district: district.trim() || undefined,
        state: stateName.trim() || undefined,
        pincode: pincode.trim() || undefined,
        class_name: className,
        school_id: schoolId,
        school_name: schoolName.trim() || undefined,
        previous_school_name: previousSchoolName.trim() || undefined,
        previous_class: previousClass.trim() || undefined,
        school_board: schoolBoard.trim() || undefined,
        school_type: schoolType || undefined,
        medium: medium.trim() || undefined,
        previous_percentage: previousPercentage.trim() || undefined,
        school_district: schoolDistrict.trim() || undefined,
        school_address: schoolAddress.trim() || undefined,
        school_contact: schoolContact.trim() || undefined,
        school_transfer_details: schoolTransferDetails.trim() || undefined,
        father_name: fatherName.trim() || undefined,
        father_phone: fatherPhone.trim() || undefined,
        father_occupation: fatherOccupation.trim() || undefined,
        mother_name: motherName.trim() || undefined,
        mother_phone: motherPhone.trim() || undefined,
        mother_occupation: motherOccupation.trim() || undefined,
        parent_name: effectiveGuardianName,
        parent_phone: effectiveGuardianPhone,
        parent_relation: parentRelation,
        parent_occupation: parentOccupation.trim() || undefined,
        parent_email: parentEmail.trim() || undefined,
        emergency_contact: emergencyContact.trim() || undefined,
        guardian_address: guardianAddress.trim() || undefined,
        ...(statusChanged ? {} : { status }),
        notes: notes.trim() || undefined,
      });

      if (res.error || !res.data) {
        setError(res.error || "Failed to update student profile.");
        return;
      }

      let finalStudent: Student = res.data;

      // If lifecycle status changed, execute atomic status sync (profiles.is_active + exit_date + audit log)
      if (statusChanged) {
        const statusRes = await studentsService.updateStudentStatus(
          student.id,
          status,
          `Status updated via Student Profile Edit (${originalStatus} -> ${status})`,
          undefined,
          status === "archived" || status === "alumni" || status === "dropped_out" || status === "rusticated"
        );
        if (!statusRes.success) {
          setError(
            statusRes.error ||
              "Profile details saved, but syncing portal access status failed."
          );
          onSuccess(finalStudent);
          return;
        }
        finalStudent = {
          ...finalStudent,
          status,
        };
      }

      if (admissionDateChanged) {
        const auditRes = await studentsService.recordAdmissionDateAudit({
          studentId: student.id,
          oldDate: originalAdmissionDate || null,
          newDate: admissionDate,
          reason: admissionDateReason.trim(),
        });
        if (!auditRes.recorded) {
          setError(
            `Student profile updated, but recording the admission date audit entry failed: ${auditRes.error || "Unknown error"}.`
          );
          onSuccess(finalStudent);
          return;
        }
      }

      onSuccess(finalStudent);
      onClose();
    } catch (err: any) {
      setError(err?.message || "Failed to update student profile.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentDraftStudent: Student = {
    ...student,
    full_name: fullName.trim() || student.full_name,
    phone: phone.trim(),
    alternate_phone: alternatePhone.trim() || undefined,
    email: email.trim() || undefined,
    date_of_birth: dateOfBirth || undefined,
    joined_on: admissionDate || student.joined_on,
    academic_session: academicSession.trim() || undefined,
    admission_type: admissionType,
    admission_source: admissionSource || undefined,
    previous_institute: previousInstitute.trim() || undefined,
    subjects_enrolled: subjectsEnrolled.trim() || undefined,
    gender,
    blood_group: bloodGroup || undefined,
    nationality: nationality.trim() || undefined,
    address: address.trim() || undefined,
    city: city.trim() || undefined,
    district: district.trim() || undefined,
    state: stateName.trim() || undefined,
    pincode: pincode.trim() || undefined,
    class_name: className,
    school_id: schoolId,
    school_name: schoolName.trim() || undefined,
    previous_school_name: previousSchoolName.trim() || undefined,
    previous_class: previousClass.trim() || undefined,
    school_board: schoolBoard.trim() || undefined,
    school_type: schoolType || undefined,
    medium: medium.trim() || undefined,
    previous_percentage: previousPercentage.trim() || undefined,
    school_district: schoolDistrict.trim() || undefined,
    school_address: schoolAddress.trim() || undefined,
    school_contact: schoolContact.trim() || undefined,
    school_transfer_details: schoolTransferDetails.trim() || undefined,
    father_name: fatherName.trim() || undefined,
    father_phone: fatherPhone.trim() || undefined,
    father_occupation: fatherOccupation.trim() || undefined,
    mother_name: motherName.trim() || undefined,
    mother_phone: motherPhone.trim() || undefined,
    mother_occupation: motherOccupation.trim() || undefined,
    parent_name:
      parentName.trim() ||
      (parentRelation === "Mother"
        ? motherName.trim() || fatherName.trim()
        : fatherName.trim() || motherName.trim()) ||
      undefined,
    parent_phone:
      parentPhone.trim() ||
      (parentRelation === "Mother"
        ? motherPhone.trim() || fatherPhone.trim()
        : fatherPhone.trim() || motherPhone.trim()) ||
      undefined,
    parent_relation: parentRelation,
    parent_occupation: parentOccupation.trim() || undefined,
    parent_email: parentEmail.trim() || undefined,
    emergency_contact: emergencyContact.trim() || undefined,
    guardian_address: guardianAddress.trim() || undefined,
    status,
    notes: notes.trim() || undefined,
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Edit Profile: ${student.full_name}`}
      subtitle="STUDENT RECORD UPDATE"
      maxWidth="2xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={<Printer size={13} />}
            onClick={() => printAdmissionSummaryReceipt(currentDraftStudent)}
          >
            Print Admission Summary
          </Button>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" form="student-edit-form" variant="primary" isLoading={isSubmitting}>
              Save Changes
            </Button>
          </div>
        </div>
      }
    >
      <form id="student-edit-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 rounded-xl">
            {error}
          </div>
        )}

        <FormSection stepNumber={1} title="Personal & Residential Details">
          <Input
            label="Student Full Name"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Student Mobile"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
            />
            <Input
              label="Alternate Mobile"
              value={alternatePhone}
              onChange={(e) => setAlternatePhone(e.target.value)}
            />
            <Input
              label="Student Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Input
              label="Date of Birth"
              type="date"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
            />
            <Select
              label="Gender"
              value={gender}
              onChange={(e) => setGender(e.target.value as any)}
              options={[
                { value: "male", label: "Male" },
                { value: "female", label: "Female" },
                { value: "other", label: "Other" },
              ]}
            />
            <Input
              label="Blood Group"
              value={bloodGroup}
              onChange={(e) => setBloodGroup(e.target.value)}
              placeholder="e.g. O+"
            />
            <Input
              label="Nationality"
              value={nationality}
              onChange={(e) => setNationality(e.target.value)}
              placeholder="e.g. Indian"
            />
          </div>

          <Input
            label="Residential Address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Input label="City / Town" value={city} onChange={(e) => setCity(e.target.value)} />
            <Input
              label="District"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
            />
            <Input
              label="State"
              value={stateName}
              onChange={(e) => setStateName(e.target.value)}
            />
            <Input label="PIN Code" value={pincode} onChange={(e) => setPincode(e.target.value)} />
          </div>
        </FormSection>

        <FormSection stepNumber={2} title="Enrollment, Registration Date & Status">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Admission Date"
              type="date"
              value={admissionDate}
              onChange={(e) => setAdmissionDate(e.target.value)}
            />
            <Select
              label="Admission Source"
              value={admissionSource}
              onChange={(e) => setAdmissionSource(e.target.value)}
              options={[
                { value: "walk_in", label: "Walk-in" },
                { value: "referral", label: "Student / Parent Referral" },
                { value: "online", label: "Website / Online Enquiry" },
                { value: "campaign", label: "Banner / Pamphlet / Campaign" },
                { value: "other", label: "Other" },
              ]}
            />
            <Input
              label="Previous Coaching Institute"
              value={previousInstitute}
              onChange={(e) => setPreviousInstitute(e.target.value)}
              placeholder="If transferred"
            />
          </div>

          {admissionDateChanged && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800/60 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                <AlertCircle size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
                Admission Date Correction Audit Required
              </div>
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                Changing admission date from{" "}
                <strong className="font-mono">{originalAdmissionDate || "Unset"}</strong> to{" "}
                <strong className="font-mono">{admissionDate}</strong> will be recorded in the
                institute audit trail.
              </p>
              <Input
                label="Reason for Admission Date Correction"
                required
                value={admissionDateReason}
                onChange={(e) => setAdmissionDateReason(e.target.value)}
                placeholder="e.g. Corrected per physical admission register page 14"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select
              label="Enrolled Class"
              options={CLASSES}
              value={className}
              onChange={(e) => setClassName(e.target.value)}
            />
            <Input
              label="Academic Session"
              value={academicSession}
              onChange={(e) => setAcademicSession(e.target.value)}
              placeholder="2026-2027"
            />
            <Select
              label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value as StudentStatus)}
              options={[
                { value: "active", label: "Active" },
                { value: "on_hold", label: "On Hold" },
                { value: "alumni", label: "Alumni / Passed Out" },
                { value: "dropped_out", label: "Dropped Out" },
                { value: "rusticated", label: "Rusticated" },
                { value: "archived", label: "Archived / Inactive" },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Admission Type"
              value={admissionType}
              onChange={(e) => setAdmissionType(e.target.value as any)}
              options={[
                { value: "new", label: "New Admission" },
                { value: "re_admission", label: "Re-Admission" },
                { value: "transfer", label: "Transfer" },
              ]}
            />
            <Input
              label="Subjects Enrolled"
              value={subjectsEnrolled}
              onChange={(e) => setSubjectsEnrolled(e.target.value)}
              placeholder="e.g. Maths, Science"
            />
          </div>
        </FormSection>

        <FormSection stepNumber={3} title="School & Academic History">
          <SchoolSelector
            value={schoolName}
            schoolId={schoolId}
            onSelect={(selected) => {
              setSchoolId(selected.school_id);
              setSchoolName(selected.school_name);
              if (selected.board) setSchoolBoard(selected.board);
              if (selected.school_type) setSchoolType(selected.school_type);
              if (selected.medium) setMedium(selected.medium);
              if (selected.district) setSchoolDistrict(selected.district);
              if (selected.address) setSchoolAddress(selected.address);
              if (selected.contact_phone) setSchoolContact(selected.contact_phone);
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Select
              label="School Board"
              value={schoolBoard}
              onChange={(e) => setSchoolBoard(e.target.value)}
              options={[
                { value: "", label: "Not specified" },
                { value: "CBSE", label: "CBSE" },
                { value: "ICSE", label: "ICSE" },
                { value: "UP Board", label: "UP Board" },
                { value: "State Board", label: "State Board" },
                { value: "IB", label: "IB" },
                { value: "Navodaya / Sainik", label: "Navodaya / Sainik" },
                { value: "Other", label: "Other" },
              ]}
            />
            <Select
              label="School Type"
              value={schoolType}
              onChange={(e) => setSchoolType(e.target.value)}
              options={[
                { value: "", label: "Not specified" },
                { value: "private", label: "Private" },
                { value: "government", label: "Government" },
                { value: "aided", label: "Aided" },
                { value: "other", label: "Other" },
              ]}
            />
            <Select
              label="Medium"
              value={medium}
              onChange={(e) => setMedium(e.target.value)}
              options={[
                { value: "", label: "Not specified" },
                { value: "English", label: "English" },
                { value: "Hindi", label: "Hindi" },
                { value: "Bilingual", label: "Bilingual" },
              ]}
            />
            <Input
              label="Previous Class %"
              value={previousPercentage}
              onChange={(e) => setPreviousPercentage(e.target.value)}
              placeholder="e.g. 88%"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Previous School (Optional)"
              value={previousSchoolName}
              onChange={(e) => setPreviousSchoolName(e.target.value)}
            />
            <Input
              label="Previous Class (Optional)"
              value={previousClass}
              onChange={(e) => setPreviousClass(e.target.value)}
              placeholder="e.g. 9th"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="School District"
              value={schoolDistrict}
              onChange={(e) => setSchoolDistrict(e.target.value)}
              placeholder="District"
            />
            <Input
              label="School Address / Location"
              value={schoolAddress}
              onChange={(e) => setSchoolAddress(e.target.value)}
              placeholder="Area / Road"
            />
            <Input
              label="School Contact"
              value={schoolContact}
              onChange={(e) => setSchoolContact(e.target.value)}
              placeholder="Office phone"
            />
          </div>

          <Input
            label="School Transfer / TC Details (Optional)"
            value={schoolTransferDetails}
            onChange={(e) => setSchoolTransferDetails(e.target.value)}
            placeholder="TC number, date, or transfer note"
          />
        </FormSection>

        <FormSection stepNumber={4} title="Parents, Guardian & Remarks">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Father's Name"
              value={fatherName}
              onChange={(e) => setFatherName(e.target.value)}
            />
            <Input
              label="Father's Mobile"
              value={fatherPhone}
              onChange={(e) => setFatherPhone(e.target.value)}
            />
            <Input
              label="Father's Occupation"
              value={fatherOccupation}
              onChange={(e) => setFatherOccupation(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Mother's Name"
              value={motherName}
              onChange={(e) => setMotherName(e.target.value)}
            />
            <Input
              label="Mother's Mobile"
              value={motherPhone}
              onChange={(e) => setMotherPhone(e.target.value)}
            />
            <Input
              label="Mother's Occupation"
              value={motherOccupation}
              onChange={(e) => setMotherOccupation(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Input
                label="Primary Guardian Name"
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
              />
            </div>
            <Select
              label="Relationship"
              value={parentRelation}
              onChange={(e) => setParentRelation(e.target.value)}
              options={[
                { value: "Father", label: "Father" },
                { value: "Mother", label: "Mother" },
                { value: "Guardian", label: "Legal Guardian" },
                { value: "Sibling", label: "Elder Sibling" },
                { value: "Parent", label: "Parent" },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Primary Guardian Mobile"
              value={parentPhone}
              onChange={(e) => setParentPhone(e.target.value)}
            />
            <Input
              label="Guardian Occupation"
              value={parentOccupation}
              onChange={(e) => setParentOccupation(e.target.value)}
              placeholder="e.g. Business / Service"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Guardian Email"
              type="email"
              value={parentEmail}
              onChange={(e) => setParentEmail(e.target.value)}
            />
            <Input
              label="Emergency Contact"
              value={emergencyContact}
              onChange={(e) => setEmergencyContact(e.target.value)}
            />
          </div>

          <Input
            label="Guardian Address (If different from student address)"
            value={guardianAddress}
            onChange={(e) => setGuardianAddress(e.target.value)}
            placeholder="Leave blank if same as residential address"
          />

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              Remarks / Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Additional remarks about the student..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-[#0f1a2c] placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-[#16466f] dark:focus:border-blue-500 focus:ring-2 focus:ring-[#16466f]/20"
            />
          </div>
        </FormSection>
      </form>
    </Modal>
  );
};
