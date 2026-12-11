import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  KeyRound,
  RefreshCw,
  Copy,
  Check,
  Eye,
  EyeOff,
  Sparkles,
  AlertTriangle,
  Save,
  RotateCcw,
  Printer,
  CheckCircle2,
  Trash2,
  Camera,
} from "lucide-react";
import { Modal, Input, Select, Button, FormSection } from "../common";
import { studentsService, type LiveBatchOption } from "../../services/studentsService";
import { userService } from "../../services/userService";
import { generateSecurePassword } from "../users/UserManagementTab";
import { CredentialsModal, type CredentialsInfo } from "../users/CredentialsModal";
import { SchoolSelector } from "./SchoolSelector";
import { findPotentialDuplicateStudents } from "../../utils/studentDeduplication";
import { getLocalIsoDate } from "../../utils/dateHelpers";
import { printAdmissionSummaryReceipt } from "../../utils/admissionReceipt";
import { getActiveInstituteId } from "../../utils/tenantContext";
import { validateStudentPhotoFile } from "../../utils/documentValidation";
import type { Student } from "../../types";

export interface AdmissionInitialValues {
  studentName?: string;
  parentName?: string;
  phone?: string;
  className?: string;
  schoolName?: string;
  notes?: string;
}

interface AdmissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (
    student: Student,
    options?: { credentialsProvisioned?: boolean; warning?: string }
  ) => void;
  initialValues?: AdmissionInitialValues | null;
  existingStudents?: Student[];
}

const DRAFT_STORAGE_KEY_PREFIX = "pc_admission_form_draft_v1";
function getDraftStorageKey(): string {
  const inst = getActiveInstituteId() || "default";
  return `${DRAFT_STORAGE_KEY_PREFIX}_${inst}`;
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

const BLOOD_GROUPS = ["", "A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];

interface AdmissionDraftPayload {
  savedAt: string;
  fullName: string;
  phone: string;
  alternatePhone: string;
  email: string;
  dateOfBirth: string;
  gender: "male" | "female" | "other";
  bloodGroup: string;
  nationality: string;
  address: string;
  city: string;
  district: string;
  stateName: string;
  pincode: string;
  admissionNo?: string;
  admissionDate: string;
  academicSession: string;
  admissionType: "new" | "re_admission" | "transfer";
  className: string;
  selectedBatchId: string;
  subjectsEnrolled: string;
  admissionSource: string;
  previousInstitute: string;
  schoolId?: string;
  schoolName: string;
  previousSchoolName: string;
  previousClass: string;
  schoolBoard: string;
  schoolType: string;
  medium: string;
  previousPercentage: string;
  schoolDistrict: string;
  schoolAddress: string;
  schoolContact: string;
  schoolTransferDetails: string;
  fatherName: string;
  fatherPhone: string;
  fatherOccupation: string;
  motherName: string;
  motherPhone: string;
  motherOccupation: string;
  parentName: string;
  parentPhone: string;
  parentRelation: string;
  parentOccupation: string;
  parentEmail: string;
  emergencyContact: string;
  guardianAddress: string;
  notes: string;
}

function readSavedDraft(): AdmissionDraftPayload | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(getDraftStorageKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && typeof parsed.savedAt === "string") {
      return parsed as AdmissionDraftPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export const AdmissionModal: React.FC<AdmissionModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialValues,
  existingStudents,
}) => {
  const [batches, setBatches] = useState<LiveBatchOption[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(false);
  const [rosterCache, setRosterCache] = useState<Student[]>([]);
  const [confirmDuplicateOverride, setConfirmDuplicateOverride] = useState(false);
  const [confirmVerified, setConfirmVerified] = useState(false);

  // Draft state
  const [savedDraft, setSavedDraft] = useState<AdmissionDraftPayload | null>(null);
  const [draftFeedback, setDraftFeedback] = useState<string | null>(null);

  // Section 1: Student Personal Details
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [alternatePhone, setAlternatePhone] = useState("");
  const [email, setEmail] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [gender, setGender] = useState<"male" | "female" | "other">("male");
  const [bloodGroup, setBloodGroup] = useState("");
  const [nationality, setNationality] = useState("Indian");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [stateName, setStateName] = useState("");
  const [pincode, setPincode] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);

  // Section 2: Admission Details
  const [admissionNo, setAdmissionNo] = useState("");
  const [admissionDate, setAdmissionDate] = useState(() => getLocalIsoDate());
  const [academicSession, setAcademicSession] = useState("2026-2027");
  const [admissionType, setAdmissionType] = useState<"new" | "re_admission" | "transfer">("new");
  const [className, setClassName] = useState(CLASSES[0]);
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [subjectsEnrolled, setSubjectsEnrolled] = useState("");
  const [admissionSource, setAdmissionSource] = useState("walk_in");
  const [previousInstitute, setPreviousInstitute] = useState("");

  // Section 3: School Details
  const [schoolId, setSchoolId] = useState<string | undefined>(undefined);
  const [schoolName, setSchoolName] = useState("");
  const [previousSchoolName, setPreviousSchoolName] = useState("");
  const [previousClass, setPreviousClass] = useState("");
  const [schoolBoard, setSchoolBoard] = useState("CBSE");
  const [schoolType, setSchoolType] = useState("private");
  const [medium, setMedium] = useState("English");
  const [previousPercentage, setPreviousPercentage] = useState("");
  const [schoolDistrict, setSchoolDistrict] = useState("");
  const [schoolAddress, setSchoolAddress] = useState("");
  const [schoolContact, setSchoolContact] = useState("");
  const [schoolTransferDetails, setSchoolTransferDetails] = useState("");

  // Section 4: Father, Mother & Primary Guardian Details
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
  const [notes, setNotes] = useState("");

  // Section 5: Portal Access Login Account
  const [generateLogin, setGenerateLogin] = useState(true);
  const [tempPassword, setTempPassword] = useState(() => generateSecurePassword(10));
  const [showPassword, setShowPassword] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<CredentialsInfo | null>(null);
  const [completedStudent, setCompletedStudent] = useState<Student | null>(null);
  // Tracks a student already saved in Step 1 whose Step 2 login provisioning failed, preventing duplicate creation on retry
  const [pendingLoginStudent, setPendingLoginStudent] = useState<Student | null>(null);
  const [admissionWarning, setAdmissionWarning] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (justOpened) {
      loadBatches();
      setTempPassword(generateSecurePassword(10));
      setError(null);
      setAdmissionWarning(null);
      setDraftFeedback(null);
      setConfirmDuplicateOverride(false);
      setConfirmVerified(false);
      setCompletedStudent(null);
      setPendingLoginStudent(null);
      setSavedDraft(readSavedDraft());

      if (!existingStudents) {
        studentsService
          .getAllStudentsPaginated({})
          .then((res) => setRosterCache(res.data || []))
          .catch(() => {});
      }
      if (initialValues) {
        resetForm();
        if (initialValues.studentName) setFullName(initialValues.studentName);
        if (initialValues.parentName) {
          setParentName(initialValues.parentName);
          setFatherName(initialValues.parentName);
        }
        if (initialValues.phone) {
          setPhone(initialValues.phone);
          setParentPhone(initialValues.phone);
          setFatherPhone(initialValues.phone);
        }
        if (initialValues.className) {
          const matchedClass = CLASSES.find(
            (c) =>
              c.toLowerCase() === initialValues.className?.trim().toLowerCase() ||
              initialValues.className?.toLowerCase().includes(c.toLowerCase())
          );
          if (matchedClass) setClassName(matchedClass);
        }
        if (initialValues.schoolName) setSchoolName(initialValues.schoolName);
        if (initialValues.notes) setNotes(initialValues.notes);
        setAdmissionDate(getLocalIsoDate());
      } else {
        resetForm();
      }
    }
  }, [isOpen, initialValues]);

  const potentialDuplicates = useMemo(() => {
    const roster = existingStudents ?? rosterCache;
    return findPotentialDuplicateStudents(
      {
        full_name: fullName,
        phone,
        alternate_phone: alternatePhone,
        parent_phone: parentPhone || fatherPhone || motherPhone,
        father_phone: fatherPhone,
        mother_phone: motherPhone,
        father_name: fatherName,
        date_of_birth: dateOfBirth,
        school_name: schoolName,
        class_name: className,
        batch_id: selectedBatchId,
      },
      roster
    );
  }, [
    existingStudents,
    rosterCache,
    fullName,
    phone,
    alternatePhone,
    parentPhone,
    fatherPhone,
    motherPhone,
    fatherName,
    dateOfBirth,
    schoolName,
    className,
    selectedBatchId,
  ]);

  useEffect(() => {
    setConfirmDuplicateOverride(false);
  }, [fullName, phone, parentPhone, fatherPhone, fatherName, dateOfBirth, schoolName, className, selectedBatchId]);

  const loadBatches = async () => {
    setLoadingBatches(true);
    try {
      const list = await studentsService.getLiveBatches();
      setBatches(list);
      if (list.length > 0) {
        setSelectedBatchId((prev) => {
          if (prev && list.some((b) => b.id === prev && b.is_available)) return prev;
          const firstAvailable = list.find((b) => b.is_available) || list[0];
          return firstAvailable.id;
        });
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load active batches.");
    } finally {
      setLoadingBatches(false);
    }
  };

  const handleCopyPassword = async () => {
    if (!tempPassword) return;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(tempPassword);
      }
      setCopiedPassword(true);
      setTimeout(() => setCopiedPassword(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleSaveDraft = () => {
    try {
      const payload: AdmissionDraftPayload = {
        savedAt: new Date().toISOString(),
        fullName,
        phone,
        alternatePhone,
        email,
        dateOfBirth,
        gender,
        bloodGroup,
        nationality,
        address,
        city,
        district,
        stateName,
        pincode,
        admissionNo,
        admissionDate,
        academicSession,
        admissionType,
        className,
        selectedBatchId,
        subjectsEnrolled,
        admissionSource,
        previousInstitute,
        schoolId,
        schoolName,
        previousSchoolName,
        previousClass,
        schoolBoard,
        schoolType,
        medium,
        previousPercentage,
        schoolDistrict,
        schoolAddress,
        schoolContact,
        schoolTransferDetails,
        fatherName,
        fatherPhone,
        fatherOccupation,
        motherName,
        motherPhone,
        motherOccupation,
        parentName,
        parentPhone,
        parentRelation,
        parentOccupation,
        parentEmail,
        emergencyContact,
        guardianAddress,
        notes,
      };
      window.localStorage.setItem(getDraftStorageKey(), JSON.stringify(payload));
      setSavedDraft(payload);
      setDraftFeedback("Draft saved locally. You can resume this admission later.");
    } catch {
      setError("Could not save draft in browser storage.");
    }
  };

  const handleResumeDraft = () => {
    if (!savedDraft) return;
    setFullName(savedDraft.fullName || "");
    setPhone(savedDraft.phone || "");
    setAlternatePhone(savedDraft.alternatePhone || "");
    setEmail(savedDraft.email || "");
    setDateOfBirth(savedDraft.dateOfBirth || "");
    setGender(savedDraft.gender || "male");
    setBloodGroup(savedDraft.bloodGroup || "");
    setNationality(savedDraft.nationality || "Indian");
    setAddress(savedDraft.address || "");
    setCity(savedDraft.city || "");
    setDistrict(savedDraft.district || "");
    setStateName(savedDraft.stateName || "");
    setPincode(savedDraft.pincode || "");
    setAdmissionNo(savedDraft.admissionNo || "");
    setAdmissionDate(savedDraft.admissionDate || getLocalIsoDate());
    setAcademicSession(savedDraft.academicSession || "2026-2027");
    setAdmissionType(savedDraft.admissionType || "new");
    setClassName(savedDraft.className || CLASSES[0]);
    if (savedDraft.selectedBatchId) setSelectedBatchId(savedDraft.selectedBatchId);
    setSubjectsEnrolled(savedDraft.subjectsEnrolled || "");
    setAdmissionSource(savedDraft.admissionSource || "walk_in");
    setPreviousInstitute(savedDraft.previousInstitute || "");
    setSchoolId(savedDraft.schoolId);
    setSchoolName(savedDraft.schoolName || "");
    setPreviousSchoolName(savedDraft.previousSchoolName || "");
    setPreviousClass(savedDraft.previousClass || "");
    setSchoolBoard(savedDraft.schoolBoard || "CBSE");
    setSchoolType(savedDraft.schoolType || "private");
    setMedium(savedDraft.medium || "English");
    setPreviousPercentage(savedDraft.previousPercentage || "");
    setSchoolDistrict(savedDraft.schoolDistrict || "");
    setSchoolAddress(savedDraft.schoolAddress || "");
    setSchoolContact(savedDraft.schoolContact || "");
    setSchoolTransferDetails(savedDraft.schoolTransferDetails || "");
    setFatherName(savedDraft.fatherName || "");
    setFatherPhone(savedDraft.fatherPhone || "");
    setFatherOccupation(savedDraft.fatherOccupation || "");
    setMotherName(savedDraft.motherName || "");
    setMotherPhone(savedDraft.motherPhone || "");
    setMotherOccupation(savedDraft.motherOccupation || "");
    setParentName(savedDraft.parentName || "");
    setParentPhone(savedDraft.parentPhone || "");
    setParentRelation(savedDraft.parentRelation || "Father");
    setParentOccupation(savedDraft.parentOccupation || "");
    setParentEmail(savedDraft.parentEmail || "");
    setEmergencyContact(savedDraft.emergencyContact || "");
    setGuardianAddress(savedDraft.guardianAddress || "");
    setNotes(savedDraft.notes || "");
    setDraftFeedback("Saved admission draft restored.");
  };

  const clearSavedDraft = () => {
    try {
      window.localStorage.removeItem(getDraftStorageKey());
    } catch {
      // ignore
    }
    setSavedDraft(null);
    setDraftFeedback(null);
  };

  const resetForm = () => {
    setFullName("");
    setPhone("");
    setAlternatePhone("");
    setEmail("");
    setDateOfBirth("");
    setGender("male");
    setBloodGroup("");
    setNationality("Indian");
    setAddress("");
    setCity("");
    setDistrict("");
    setStateName("");
    setPincode("");
    setAdmissionNo("");
    setAdmissionDate(getLocalIsoDate());
    setAcademicSession("2026-2027");
    setAdmissionType("new");
    setClassName(CLASSES[0]);
    setSubjectsEnrolled("");
    setAdmissionSource("walk_in");
    setPreviousInstitute("");
    setSchoolId(undefined);
    setSchoolName("");
    setPreviousSchoolName("");
    setPreviousClass("");
    setSchoolBoard("CBSE");
    setSchoolType("private");
    setMedium("English");
    setPreviousPercentage("");
    setSchoolDistrict("");
    setSchoolAddress("");
    setSchoolContact("");
    setSchoolTransferDetails("");
    setFatherName("");
    setFatherPhone("");
    setFatherOccupation("");
    setMotherName("");
    setMotherPhone("");
    setMotherOccupation("");
    setParentName("");
    setParentPhone("");
    setParentRelation("Father");
    setParentOccupation("");
    setParentEmail("");
    setEmergencyContact("");
    setGuardianAddress("");
    setNotes("");
    setPhotoFile(null);
    setPhotoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setGenerateLogin(true);
    setTempPassword(generateSecurePassword(10));
    setShowPassword(false);
    setCopiedPassword(false);
    setConfirmVerified(false);
    setPendingLoginStudent(null);
    setAdmissionWarning(null);
    setError(null);
  };

  const provisionStudentLoginOnly = async (
    targetStudent: Student,
    warningFromCreate?: string
  ) => {
    if (!tempPassword || tempPassword.length < 6) {
      setError("Portal temporary password must be at least 6 characters long.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      // Never pass guardian phone as auth.users.phone fallback — avoids sibling phone uniqueness collisions
      const userRes = await userService.createInstituteUser({
        full_name: targetStudent.full_name,
        email: targetStudent.email || undefined,
        phone: targetStudent.phone || undefined,
        password: tempPassword,
        role: "student",
        student_id: targetStudent.id,
      });

      if (userRes.error || !userRes.data) {
        setPendingLoginStudent(targetStudent);
        setError(
          `Student ${targetStudent.full_name} is ALREADY enrolled (Admission ID ${targetStudent.admission_no}), so retrying will NOT create a duplicate. Portal login failed: ${userRes.error || "Unknown error"}. Update the password or email if needed and click "Retry Portal Login Only", or skip login for now.`
        );
        onSuccess(targetStudent, {
          credentialsProvisioned: false,
          warning: `Student enrolled (${targetStudent.admission_no}), but portal login failed: ${userRes.error || "Unknown error"}.`,
        });
        return;
      }

      setPendingLoginStudent(null);
      setCompletedStudent(targetStudent);
      onSuccess(targetStudent, {
        credentialsProvisioned: true,
        warning: warningFromCreate || admissionWarning || undefined,
      });

      setCreatedCredentials({
        name: targetStudent.full_name,
        username:
          userRes.data.email ||
          (targetStudent.email ||
            `${targetStudent.admission_no.toLowerCase()}@pradeepclasses.in`),
        password: tempPassword,
        phone: targetStudent.phone || targetStudent.parent_phone || undefined,
        role: "student",
        isReset: false,
      });
    } catch (err: any) {
      setPendingLoginStudent(targetStudent);
      setError(
        `Student ${targetStudent.full_name} (${targetStudent.admission_no}) is already saved. Portal login retry failed: ${err?.message || "Unknown error"}.`
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Critical safeguard: if Step 1 already succeeded and Step 2 login failed, NEVER create a duplicate student!
    if (pendingLoginStudent) {
      await provisionStudentLoginOnly(pendingLoginStudent);
      return;
    }

    if (!fullName.trim()) {
      setError("Student full name is required.");
      return;
    }
    if (phone.replace(/\D/g, "").length < 7) {
      setError("Please enter a valid student contact mobile number.");
      return;
    }
    if (!admissionDate) {
      setError("Admission date is required.");
      return;
    }
    if (admissionNo.trim() && !/^PC-\d{4}-\d{4,}$/i.test(admissionNo.trim())) {
      setError("Custom Admission Number must follow the format PC-YYYY-XXXX (e.g. PC-2026-0042) or be left blank to auto-generate.");
      return;
    }
    if (potentialDuplicates.length > 0 && !confirmDuplicateOverride) {
      setError(
        `A matching enrolled student (${potentialDuplicates[0].full_name} • ${potentialDuplicates[0].admission_no}) already exists. Review the warning below or confirm to create a separate admission.`
      );
      return;
    }
    if (!confirmVerified) {
      setError(
        "Please tick the final verification confirmation checkbox before creating the student record."
      );
      return;
    }
    if (generateLogin && (!tempPassword || tempPassword.length < 6)) {
      setError("Portal temporary password must be at least 6 characters long.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setAdmissionWarning(null);
    try {
      const chosenBatch = batches.find((b) => b.id === selectedBatchId);
      const isMotherPrimary = parentRelation === "Mother";
      const effectiveGuardianName =
        parentName.trim() ||
        (isMotherPrimary ? motherName.trim() || fatherName.trim() : fatherName.trim() || motherName.trim()) ||
        undefined;
      const effectiveGuardianPhone =
        parentPhone.trim() ||
        (isMotherPrimary ? motherPhone.trim() || fatherPhone.trim() : fatherPhone.trim() || motherPhone.trim()) ||
        undefined;
      const effectiveGuardianOccupation =
        parentOccupation.trim() ||
        (isMotherPrimary
          ? motherOccupation.trim() || fatherOccupation.trim()
          : fatherOccupation.trim() || motherOccupation.trim()) ||
        undefined;

      const res = await studentsService.createStudent({
        admission_no: admissionNo.trim() ? admissionNo.trim().toUpperCase() : undefined,
        full_name: fullName.trim(),
        phone: phone.trim(),
        alternate_phone: alternatePhone.trim() || undefined,
        email: email.trim() || undefined,
        date_of_birth: dateOfBirth || undefined,
        joined_on: admissionDate || getLocalIsoDate(),
        gender,
        blood_group: bloodGroup || undefined,
        nationality: nationality.trim() || undefined,
        address: address.trim() || undefined,
        city: city.trim() || undefined,
        district: district.trim() || undefined,
        state: stateName.trim() || undefined,
        pincode: pincode.trim() || undefined,
        class_name: className,
        batch_id: selectedBatchId || undefined,
        batch_name: chosenBatch?.name || undefined,
        admission_type: admissionType,
        academic_session: academicSession.trim() || "2026-2027",
        subjects_enrolled: subjectsEnrolled.trim() || undefined,
        admission_source: admissionSource || undefined,
        previous_institute: previousInstitute.trim() || undefined,
        school_id: schoolId,
        school_name: schoolName.trim() || undefined,
        previous_school_name: previousSchoolName.trim() || undefined,
        previous_class: previousClass.trim() || undefined,
        school_board: schoolBoard || undefined,
        school_type: schoolType || undefined,
        medium: medium || undefined,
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
        parent_occupation: effectiveGuardianOccupation,
        parent_email: parentEmail.trim() || undefined,
        emergency_contact: emergencyContact.trim() || effectiveGuardianPhone || undefined,
        guardian_address: guardianAddress.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      if (res.error || !res.data) {
        setError(res.error || "Failed to create student admission record.");
        return;
      }

      let createdStudent = res.data;
      let combinedWarning = res.warning;

      if (photoFile) {
        const photoRes = await studentsService.uploadStudentPhotoStaff(createdStudent.id, photoFile);
        if (photoRes.success && photoRes.photo_url) {
          createdStudent = { ...createdStudent, photo_url: photoRes.photo_url };
        } else if (photoRes.error) {
          combinedWarning = combinedWarning
            ? `${combinedWarning} Photo upload note: ${photoRes.error}`
            : `Student enrolled cleanly, but passport photo upload failed: ${photoRes.error}`;
        }
      }

      if (combinedWarning) {
        setAdmissionWarning(combinedWarning);
      }
      clearSavedDraft();
      setCompletedStudent(createdStudent);

      if (generateLogin) {
        await provisionStudentLoginOnly(createdStudent, combinedWarning);
      } else {
        onSuccess(createdStudent, {
          credentialsProvisioned: false,
          warning: combinedWarning,
        });
      }
    } catch (err: any) {
      setError(err?.message || "Failed to create student admission record.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const showReceiptOnlyModal = Boolean(
    completedStudent && !createdCredentials && !pendingLoginStudent && !error
  );

  return (
    <>
      <Modal
        isOpen={isOpen && !createdCredentials && !showReceiptOnlyModal}
        onClose={onClose}
        title="Student Admission & Registration"
        subtitle="COMPLETE STUDENT ENROLLMENT FORM"
        maxWidth="2xl"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={<Save size={13} />}
              onClick={handleSaveDraft}
              disabled={isSubmitting}
            >
              Save Draft
            </Button>

            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="student-admission-form"
                variant="primary"
                isLoading={isSubmitting}
              >
                {pendingLoginStudent
                  ? "Retry Portal Login Only"
                  : "Confirm Admission & Generate ID"}
              </Button>
            </div>
          </div>
        }
      >
        <form id="student-admission-form" onSubmit={handleSubmit} className="space-y-4">
          {/* Draft banner */}
          {savedDraft && !initialValues && (
            <div className="p-3 bg-blue-50 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800/60 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-[#102f50] dark:text-blue-100">
              <div>
                <span className="font-bold">Incomplete draft saved</span>{" "}
                <span className="text-[11px] text-slate-600 dark:text-slate-300">
                  ({savedDraft.fullName || "Unnamed student"} ·{" "}
                  {new Date(savedDraft.savedAt).toLocaleString("en-IN")})
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleResumeDraft}
                  className="px-2.5 py-1 rounded-lg bg-[#16466f] dark:bg-blue-600 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw size={11} />
                  Resume Draft
                </button>
                <button
                  type="button"
                  onClick={clearSavedDraft}
                  className="p-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-[#0f1a2c] text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                  title="Discard saved draft"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          )}

          {draftFeedback && (
            <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-800 dark:text-emerald-200 rounded-xl font-medium">
              {draftFeedback}
            </div>
          )}

          {error && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 rounded-xl space-y-2">
              <div>{error}</div>
              {pendingLoginStudent && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    isLoading={isSubmitting}
                    onClick={() => provisionStudentLoginOnly(pendingLoginStudent)}
                  >
                    Retry Portal Login Only
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={isSubmitting}
                    onClick={() => {
                      setError(null);
                      setPendingLoginStudent(null);
                    }}
                  >
                    Skip Login &amp; View Receipt
                  </Button>
                </div>
              )}
            </div>
          )}

          {potentialDuplicates.length > 0 && (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 rounded-xl space-y-2">
              <div className="flex items-start gap-2 font-bold">
                <AlertTriangle size={15} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Possible Duplicate Enrollment Detected ({potentialDuplicates.length} match
                  {potentialDuplicates.length === 1 ? "" : "es"})
                </span>
              </div>
              <ul className="space-y-1 pl-6 list-disc text-[11px] text-amber-800 dark:text-amber-300">
                {potentialDuplicates.slice(0, 3).map((dup) => (
                  <li key={dup.id}>
                    <strong>{dup.full_name}</strong> ({dup.admission_no}) —{" "}
                    {dup.class_name || "Class"} • {dup.batch_name || "Unassigned"} •{" "}
                    {dup.phone || dup.parent_phone || "No mobile"}
                  </li>
                ))}
              </ul>
              <label className="flex items-center gap-2 pt-1 font-semibold text-amber-950 dark:text-amber-100 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmDuplicateOverride}
                  onChange={(e) => setConfirmDuplicateOverride(e.target.checked)}
                  className="rounded border-amber-400 dark:border-amber-600 text-[#16466f]"
                />
                <span>Yes, this is a separate student — proceed with admission</span>
              </label>
            </div>
          )}

          {/* Section 1: Personal Details */}
          <FormSection stepNumber={1} title="Student Personal Information">
            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1">
                <Input
                  label="Full Name"
                  required
                  autoFocus
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Rohan Sharma"
                />
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                {photoPreviewUrl && (
                  <img
                    src={photoPreviewUrl}
                    alt="Student preview"
                    className="w-11 h-11 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                  />
                )}
                <label className="h-12 sm:h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition">
                  <Camera size={14} className="text-[#16466f] dark:text-blue-400" />
                  <span>{photoFile ? "Change Photo" : "Passport Photo"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      if (!file) {
                        setPhotoFile(null);
                        setPhotoPreviewUrl((prev) => {
                          if (prev) URL.revokeObjectURL(prev);
                          return null;
                        });
                        return;
                      }
                      const validation = validateStudentPhotoFile(file);
                      if (!validation.valid) {
                        e.target.value = "";
                        setPhotoFile(null);
                        setPhotoPreviewUrl((prev) => {
                          if (prev) URL.revokeObjectURL(prev);
                          return null;
                        });
                        setError(validation.error || "Invalid passport photo file.");
                        return;
                      }
                      setError(null);
                      setPhotoFile(file);
                      setPhotoPreviewUrl((prev) => {
                        if (prev) URL.revokeObjectURL(prev);
                        return URL.createObjectURL(file);
                      });
                    }}
                  />
                </label>
                {photoFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoFile(null);
                      setPhotoPreviewUrl((prev) => {
                        if (prev) URL.revokeObjectURL(prev);
                        return null;
                      });
                    }}
                    className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg cursor-pointer"
                    aria-label="Remove selected photo"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Student Mobile Phone"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
              />
              <Input
                label="Alternate Mobile (Optional)"
                value={alternatePhone}
                onChange={(e) => setAlternatePhone(e.target.value)}
                placeholder="Optional secondary number"
              />
              <Input
                label="Email Address (Optional)"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@example.com"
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

              <Select
                label="Blood Group (Optional)"
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
                options={[
                  { value: "", label: "Not specified" },
                  ...BLOOD_GROUPS.filter(Boolean).map((bg) => ({ value: bg, label: bg })),
                ]}
              />

              <Input
                label="Nationality (Optional)"
                value={nationality}
                onChange={(e) => setNationality(e.target.value)}
                placeholder="Indian"
              />
            </div>

            <Input
              label="Complete Residential Address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House No., Street, Colony, Landmark"
            />

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <Input
                label="Village / Town / City"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Mathura"
              />
              <Input
                label="District"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="Mathura"
              />
              <Input
                label="State"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="Uttar Pradesh"
              />
              <Input
                label="PIN Code"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                placeholder="281001"
              />
            </div>
          </FormSection>

          {/* Section 2: Admission Details */}
          <FormSection stepNumber={2} title="Admission & Batch Enrollment">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <Input
                  label="Admission Date (Reg. Date)"
                  type="date"
                  required
                  value={admissionDate}
                  onChange={(e) => setAdmissionDate(e.target.value)}
                />
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5">
                  Use Registration Date on form
                </span>
                {admissionDate > getLocalIsoDate() && (
                  <span className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold block">
                    Future date selected — double-check form
                  </span>
                )}
              </div>
              <Input
                label="Admission No. (Optional)"
                value={admissionNo}
                onChange={(e) => setAdmissionNo(e.target.value)}
                placeholder="Auto (PC-YYYY-XXXX)"
              />
              <Input
                label="Academic Session"
                required
                value={academicSession}
                onChange={(e) => setAcademicSession(e.target.value)}
                placeholder="2026-2027"
              />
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
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Enrolled Class"
                required
                options={CLASSES}
                value={className}
                onChange={(e) => setClassName(e.target.value)}
              />

              <div className="w-full space-y-1.5 text-left">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Assigned Batch (Live Capacity) <span className="text-rose-500">*</span>
                </label>
                {loadingBatches ? (
                  <div className="h-12 sm:h-11 px-3.5 flex items-center text-xs text-slate-400 dark:text-slate-500 bg-white dark:bg-[#0f1a2c] border border-slate-300 dark:border-slate-700 rounded-xl">
                    Loading live batches...
                  </div>
                ) : batches.length === 0 ? (
                  <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-xl border border-amber-200 dark:border-amber-800/60">
                    No active batches found. Please create a batch first.
                  </div>
                ) : (
                  <select
                    value={selectedBatchId}
                    onChange={(e) => setSelectedBatchId(e.target.value)}
                    className="w-full h-12 sm:h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 text-base sm:text-sm px-3.5 outline-none transition focus:border-[#16466f] dark:focus:border-blue-500 focus:ring-2 focus:ring-[#16466f]/20"
                  >
                    {batches.map((b) => (
                      <option key={b.id} value={b.id} disabled={!b.is_available}>
                        {b.name} — ({b.enrolled_count}/{b.max_capacity} Seats
                        {!b.is_available ? " • FULL" : ""})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Subjects Enrolled (Optional)"
                value={subjectsEnrolled}
                onChange={(e) => setSubjectsEnrolled(e.target.value)}
                placeholder="e.g. Maths, Science, English"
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
                label="Previous Coaching Institute (Optional)"
                value={previousInstitute}
                onChange={(e) => setPreviousInstitute(e.target.value)}
                placeholder="If transferred"
              />
            </div>
          </FormSection>

          {/* Section 3: School Details */}
          <FormSection stepNumber={3} title="School Details (Master List)">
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Select
                label="School Board"
                value={schoolBoard}
                onChange={(e) => setSchoolBoard(e.target.value)}
                options={[
                  { value: "CBSE", label: "CBSE" },
                  { value: "ICSE", label: "ICSE" },
                  { value: "UP Board", label: "UP Board" },
                  { value: "State Board", label: "State Board" },
                  { value: "Navodaya / Sainik", label: "Navodaya / Sainik" },
                  { value: "Other", label: "Other" },
                ]}
              />

              <Select
                label="School Type"
                value={schoolType}
                onChange={(e) => setSchoolType(e.target.value)}
                options={[
                  { value: "private", label: "Private" },
                  { value: "government", label: "Government" },
                  { value: "aided", label: "Aided" },
                  { value: "other", label: "Other" },
                ]}
              />

              <Select
                label="School Medium"
                value={medium}
                onChange={(e) => setMedium(e.target.value)}
                options={[
                  { value: "English", label: "English" },
                  { value: "Hindi", label: "Hindi" },
                  { value: "Bilingual", label: "Bilingual" },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Previous School (Optional)"
                value={previousSchoolName}
                onChange={(e) => setPreviousSchoolName(e.target.value)}
                placeholder="If changed recently"
              />
              <Input
                label="Previous Class (Optional)"
                value={previousClass}
                onChange={(e) => setPreviousClass(e.target.value)}
                placeholder="e.g. 9th"
              />
              <Input
                label="Previous Class Marks / %"
                value={previousPercentage}
                onChange={(e) => setPreviousPercentage(e.target.value)}
                placeholder="e.g. 86%"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="School District"
                value={schoolDistrict}
                onChange={(e) => setSchoolDistrict(e.target.value)}
                placeholder="Mathura"
              />
              <Input
                label="School Location / Address (Optional)"
                value={schoolAddress}
                onChange={(e) => setSchoolAddress(e.target.value)}
                placeholder="Area / Road"
              />
              <Input
                label="School Contact (Optional)"
                value={schoolContact}
                onChange={(e) => setSchoolContact(e.target.value)}
                placeholder="Office phone"
              />
            </div>

            {admissionType === "transfer" && (
              <Input
                label="School Transfer / TC Details (Optional)"
                value={schoolTransferDetails}
                onChange={(e) => setSchoolTransferDetails(e.target.value)}
                placeholder="TC number, date, or transfer note"
              />
            )}
          </FormSection>

          {/* Section 4: Father, Mother & Primary Guardian Details */}
          <FormSection stepNumber={4} title="Parent & Guardian Details">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Father's Name"
                value={fatherName}
                onChange={(e) => setFatherName(e.target.value)}
                placeholder="Father's full name"
              />
              <Input
                label="Father's Mobile"
                value={fatherPhone}
                onChange={(e) => setFatherPhone(e.target.value)}
                placeholder="+91 98765 00000"
              />
              <Input
                label="Father's Occupation (Optional)"
                value={fatherOccupation}
                onChange={(e) => setFatherOccupation(e.target.value)}
                placeholder="Business / Service"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Mother's Name"
                value={motherName}
                onChange={(e) => setMotherName(e.target.value)}
                placeholder="Mother's full name"
              />
              <Input
                label="Mother's Mobile (Optional)"
                value={motherPhone}
                onChange={(e) => setMotherPhone(e.target.value)}
                placeholder="Optional mobile"
              />
              <Input
                label="Mother's Occupation (Optional)"
                value={motherOccupation}
                onChange={(e) => setMotherOccupation(e.target.value)}
                placeholder="Homemaker / Profession"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <Input
                  label="Primary Guardian Name (if different from Father)"
                  value={parentName}
                  onChange={(e) => setParentName(e.target.value)}
                  placeholder="Auto-uses Father/Mother if blank"
                />
              </div>

              <Select
                label="Guardian Relationship"
                value={parentRelation}
                onChange={(e) => setParentRelation(e.target.value)}
                options={[
                  { value: "Father", label: "Father" },
                  { value: "Mother", label: "Mother" },
                  { value: "Guardian", label: "Legal Guardian" },
                  { value: "Sibling", label: "Elder Sibling" },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Primary Guardian Mobile"
                value={parentPhone}
                onChange={(e) => setParentPhone(e.target.value)}
                placeholder="+91 98765 00000"
              />
              <Input
                label="Guardian Email (Optional)"
                type="email"
                value={parentEmail}
                onChange={(e) => setParentEmail(e.target.value)}
                placeholder="guardian@example.com"
              />
              <Input
                label="Emergency Contact Number"
                value={emergencyContact}
                onChange={(e) => setEmergencyContact(e.target.value)}
                placeholder="Emergency phone"
              />
            </div>

            <Input
              label="Guardian Address (Only if different from student address)"
              value={guardianAddress}
              onChange={(e) => setGuardianAddress(e.target.value)}
              placeholder="Leave blank if same as residential address"
            />

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Admission Remarks / Special Notes
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Fee plan note, target entrance exam, weak subjects, or health note..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-[#0f1a2c] placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-[#16466f] dark:focus:border-blue-500 focus:ring-2 focus:ring-[#16466f]/20"
              />
            </div>
          </FormSection>

          {/* Section 5: Student Portal Login Account & Final Verification */}
          <FormSection stepNumber={5} title="Portal Access & Final Confirmation">
            <div className="p-3.5 bg-sky-50/70 dark:bg-sky-950/30 rounded-xl border border-sky-200/70 dark:border-sky-800/60 space-y-3">
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  id="generate-student-login-toggle"
                  type="checkbox"
                  checked={generateLogin}
                  onChange={(e) => setGenerateLogin(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-[#16466f] focus:ring-[#16466f]"
                />
                <div>
                  <span className="text-xs font-bold text-[#1c3045] dark:text-slate-100 flex items-center gap-1.5">
                    <KeyRound size={14} className="text-[#16466f] dark:text-blue-400" />
                    Generate Student Portal Login Account
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                    Creates active portal credentials so the student can access notes, tests, and
                    homework immediately.
                  </span>
                </div>
              </label>

              {generateLogin && (
                <div className="space-y-2 pt-2 border-t border-sky-200/70 dark:border-sky-800/60">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Temporary Password *
                    </label>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                      Min 6 characters
                    </span>
                  </div>

                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <div className="relative flex-1 min-w-[180px]">
                      <Input
                        type={showPassword ? "text" : "password"}
                        value={tempPassword}
                        onChange={(e) => setTempPassword(e.target.value)}
                        placeholder="Temporary password"
                        className="font-mono text-xs pr-10"
                        required={generateLogin}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        title={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>

                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setTempPassword(generateSecurePassword(10))}
                      icon={<RefreshCw size={13} />}
                      title="Generate new random password"
                    >
                      Generate
                    </Button>

                    <button
                      type="button"
                      onClick={handleCopyPassword}
                      className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition shadow-sm cursor-pointer"
                      title="Copy temporary password"
                    >
                      {copiedPassword ? (
                        <>
                          <Check size={14} className="text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-700 dark:text-emerald-300">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy size={14} className="text-slate-500 dark:text-slate-400" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5 pt-1">
                    <Sparkles size={13} className="text-amber-500 shrink-0" />
                    <span>
                      {email.trim()
                        ? `Student username will be ${email.trim()}`
                        : "If student email is omitted, username defaults to {admission_no}@pradeepclasses.in."}
                    </span>
                  </p>
                </div>
              )}
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={confirmVerified}
                onChange={(e) => setConfirmVerified(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-[#16466f]"
              />
              <span className="text-xs text-slate-700 dark:text-slate-200">
                <strong className="text-[#102f50] dark:text-slate-100">Final Submission Confirmation:</strong> I confirm
                that the student name, admission date (<strong>{admissionDate}</strong>), class (
                <strong>{className}</strong>), school (
                <strong>{schoolName.trim() || "Not provided"}</strong>), and contact details have
                been verified.
              </span>
            </label>
          </FormSection>
        </form>
      </Modal>

      {/* Printable Admission Summary Modal (when Portal login wasn't requested) */}
      <Modal
        isOpen={showReceiptOnlyModal}
        onClose={() => {
          setCompletedStudent(null);
          resetForm();
          onClose();
        }}
        title="Admission Confirmed"
        subtitle="PRINTABLE ADMISSION SUMMARY"
      >
        {completedStudent && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-3">
              <CheckCircle2 size={20} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                <p className="font-bold text-sm">{completedStudent.full_name} enrolled!</p>
                <p>
                  Admission ID:{" "}
                  <strong className="font-mono">{completedStudent.admission_no}</strong> · Admit
                  Date: <strong>{completedStudent.joined_on}</strong>
                </p>
                <p>
                  Class: <strong>{completedStudent.class_name}</strong> · School:{" "}
                  <strong>{completedStudent.school_name || "Not provided"}</strong>
                </p>
              </div>
            </div>

            {admissionWarning && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-200">
                {admissionWarning}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                icon={<Printer size={14} />}
                onClick={() => printAdmissionSummaryReceipt(completedStudent)}
              >
                Print Admission Receipt
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  setCompletedStudent(null);
                  resetForm();
                  onClose();
                }}
              >
                Done
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <CredentialsModal
        isOpen={Boolean(createdCredentials)}
        onClose={() => {
          setCreatedCredentials(null);
          setCompletedStudent(null);
          resetForm();
          onClose();
        }}
        credentials={createdCredentials}
        whatsAppButtonLabel="Send Welcome WhatsApp to Student / Parent"
        title="Student Portal Login Provisioned"
        subtitle="STUDENT CREDENTIAL DISPATCH"
      />
    </>
  );
};
