import type { Student } from "../types";
import { sanitizeCsvCell } from "./sanitize";

export function exportStudentsToCSV(students: Student[], filename?: string): void {
  if (!students || students.length === 0) {
    alert("No student records available to export.");
    return;
  }

  const headers = [
    "Admission No",
    "Full Name",
    "Class",
    "Batch Name",
    "Mobile Phone",
    "Email",
    "Gender",
    "Date of Birth",
    "Parent / Guardian Name",
    "Parent Relationship",
    "Parent Phone",
    "Parent Email",
    "Emergency Contact",
    "Address",
    "City",
    "Status",
    "Joined On",
  ];

  const rows = students.map((s) => [
    sanitizeCsvCell(s.admission_no),
    sanitizeCsvCell(s.full_name),
    sanitizeCsvCell(s.class_name),
    sanitizeCsvCell(s.batch_name),
    sanitizeCsvCell(s.phone),
    sanitizeCsvCell(s.email),
    sanitizeCsvCell(s.gender),
    sanitizeCsvCell(s.date_of_birth),
    sanitizeCsvCell(s.parent_name),
    sanitizeCsvCell(s.parent_relation),
    sanitizeCsvCell(s.parent_phone),
    sanitizeCsvCell(s.parent_email),
    sanitizeCsvCell(s.emergency_contact),
    sanitizeCsvCell(s.address),
    sanitizeCsvCell(s.city),
    sanitizeCsvCell(s.status),
    sanitizeCsvCell(s.joined_on),
  ]);

  const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const today = new Date().toISOString().split("T")[0];
  link.setAttribute("href", url);
  link.setAttribute("download", filename || `pradeep-classes-students-${today}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
