import type { Student } from "../types";
import { sanitizeCsvCell } from "./sanitize";
import { getLocalIsoDate } from "./dateHelpers";
import { resolveStudentExtendedDetails } from "./studentMetadata";

export function buildStudentsCsvContent(students: Student[]): string {
  const headers = [
    "Admission No",
    "Full Name",
    "Admission Date",
    "Admission Type",
    "Academic Session",
    "Class",
    "Batch Name",
    "Subjects Enrolled",
    "Admission Source",
    "School Name",
    "Board",
    "School Type",
    "Medium",
    "School Address",
    "School District",
    "School Contact",
    "Previous School",
    "Previous Class",
    "Previous Institute",
    "Previous Score",
    "Mobile Phone",
    "Alternate Mobile",
    "Email",
    "Gender",
    "Date of Birth",
    "Blood Group",
    "Nationality",
    "Father Name",
    "Father Phone",
    "Father Occupation",
    "Mother Name",
    "Mother Phone",
    "Mother Occupation",
    "Primary Guardian Name",
    "Guardian Relationship",
    "Guardian Occupation",
    "Guardian Phone",
    "Guardian Email",
    "Emergency Contact",
    "Guardian Address",
    "Address",
    "City",
    "District",
    "State",
    "PIN Code",
    "Status",
    "Exit Date",
    "Status Reason",
  ];

  const rows = students.map((s) => {
    const ext = resolveStudentExtendedDetails(s);
    return [
      sanitizeCsvCell(s.admission_no),
      sanitizeCsvCell(s.full_name),
      sanitizeCsvCell(s.joined_on),
      sanitizeCsvCell(s.admission_type),
      sanitizeCsvCell(s.academic_session),
      sanitizeCsvCell(s.class_name),
      sanitizeCsvCell(s.batch_name),
      sanitizeCsvCell(s.subjects_enrolled),
      sanitizeCsvCell(s.admission_source),
      sanitizeCsvCell(ext.school_name),
      sanitizeCsvCell(ext.school_board),
      sanitizeCsvCell(s.school_type),
      sanitizeCsvCell(ext.medium),
      sanitizeCsvCell(s.school_address),
      sanitizeCsvCell(s.school_district),
      sanitizeCsvCell(s.school_contact),
      sanitizeCsvCell(s.previous_school_name),
      sanitizeCsvCell(s.previous_class),
      sanitizeCsvCell(s.previous_institute),
      sanitizeCsvCell(ext.previous_percentage),
      sanitizeCsvCell(s.phone),
      sanitizeCsvCell(s.alternate_phone),
      sanitizeCsvCell(s.email),
      sanitizeCsvCell(s.gender),
      sanitizeCsvCell(s.date_of_birth),
      sanitizeCsvCell(s.blood_group),
      sanitizeCsvCell(s.nationality),
      sanitizeCsvCell(s.father_name),
      sanitizeCsvCell(s.father_phone),
      sanitizeCsvCell(s.father_occupation),
      sanitizeCsvCell(s.mother_name),
      sanitizeCsvCell(s.mother_phone),
      sanitizeCsvCell(s.mother_occupation),
      sanitizeCsvCell(s.parent_name),
      sanitizeCsvCell(s.parent_relation),
      sanitizeCsvCell(ext.parent_occupation),
      sanitizeCsvCell(s.parent_phone),
      sanitizeCsvCell(s.parent_email),
      sanitizeCsvCell(s.emergency_contact),
      sanitizeCsvCell(s.guardian_address),
      sanitizeCsvCell(s.address),
      sanitizeCsvCell(s.city),
      sanitizeCsvCell(s.district),
      sanitizeCsvCell(s.state),
      sanitizeCsvCell(s.pincode),
      sanitizeCsvCell(s.status),
      sanitizeCsvCell(s.exit_date),
      sanitizeCsvCell(s.status_reason),
    ];
  });

  // Prefix UTF-8 BOM for clean Excel compatibility with Indian names and special characters
  return "\uFEFF" + [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
}

export function exportStudentsToCSV(students: Student[], filename?: string): boolean {
  if (!students || students.length === 0) {
    return false;
  }

  const csvContent = buildStudentsCsvContent(students);

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const today = getLocalIsoDate();
  link.setAttribute("href", url);
  link.setAttribute("download", filename || `pradeep-classes-students-${today}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

export function exportToCSV<T extends Record<string, any>>(
  data: T[],
  filenamePrefix: string,
  columns: { key: keyof T; label: string }[]
): boolean {
  if (!data || data.length === 0) {
    return false;
  }

  const headers = columns.map((col) => sanitizeCsvCell(col.label));
  const rows = data.map((row) =>
    columns.map((col) => sanitizeCsvCell(row[col.key] ?? "")).join(",")
  );

  const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute(
    "download",
    filenamePrefix.endsWith(".csv") ? filenamePrefix : `${filenamePrefix}.csv`
  );
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}
