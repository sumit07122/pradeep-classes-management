import { describe, it, expect } from "vitest";
import {
  parseStudentMetadataFromNotes,
  resolveStudentExtendedDetails,
  composeStructuredStudentNotes,
  formatAdmitDate,
} from "../utils/studentMetadata";
import { buildStudentCredentialsRosterHtml } from "../utils/studentRosterPdf";
import { sanitizeCsvCell } from "../utils/sanitize";
import type { Student } from "../types";

describe("Student Extended Metadata, School Name Extraction & Credentials PDF", () => {
  it("extracts school name, board, medium, parent occupation, and previous percentage from legacy notes", () => {
    const parsed = parseStudentMetadataFromNotes(
      "School: Sacred Heart Convent | Board: CBSE | Medium: English | Parent Occ: Business | Prev %: 91% | Needs morning doubt support"
    );
    expect(parsed.school_name).toBe("Sacred Heart Convent");
    expect(parsed.school_board).toBe("CBSE");
    expect(parsed.medium).toBe("English");
    expect(parsed.parent_occupation).toBe("Business");
    expect(parsed.previous_percentage).toBe("91%");
    expect(parsed.clean_notes).toBe("Needs morning doubt support");
  });

  it("extracts School and Parent Occ from real live Pradeep Classes student notes format", () => {
    const parsed = parseStudentMetadataFromNotes(
      "School: Krishna Public School, Mathura | Parent Occ: Government Service"
    );
    expect(parsed.school_name).toBe("Krishna Public School, Mathura");
    expect(parsed.parent_occupation).toBe("Government Service");
    expect(parsed.clean_notes).toBeUndefined();
  });

  it("prefers explicit column values over legacy note metadata while composing structured notes without duplicates", () => {
    const resolved = resolveStudentExtendedDetails({
      school_name: "St. Dominic School",
      school_board: "CBSE",
      notes: "School: Old School | Parent Occ: Shopkeeper | Merit scholar",
    });
    expect(resolved.school_name).toBe("St. Dominic School");
    expect(resolved.school_board).toBe("CBSE");
    expect(resolved.parent_occupation).toBe("Shopkeeper");

    const composed = composeStructuredStudentNotes({
      school_name: "St. Dominic School",
      school_board: "CBSE",
      medium: "English",
      parent_occupation: "Shopkeeper",
      previous_percentage: "88%",
      notes: "School: Old School | Merit scholar",
    });
    expect(composed).toContain("School: St. Dominic School");
    expect(composed).not.toContain("Old School");
    expect(composed).toContain("Merit scholar");
  });

  it("formats admit dates cleanly and handles missing dates safely", () => {
    expect(formatAdmitDate("2026-04-05")).toContain("2026");
    expect(formatAdmitDate("")).toBe("—");
    expect(formatAdmitDate(null)).toBe("—");
  });

  it("renders Student Credentials Roster PDF with School Name, Board, Admit Date, and safe HTML escaping", () => {
    const students: Student[] = [
      {
        id: "stu-1",
        admission_no: "PC-2026-0101",
        full_name: "Aarav Sharma",
        class_name: "10th",
        batch_name: "Batch 10th",
        phone: "9876543210",
        joined_on: "2026-04-01",
        status: "active",
        notes: "School: Army Public School Mathura | Parent Occ: Defence",
      },
      {
        id: "stu-2",
        admission_no: "PC-2026-0102",
        full_name: "Diya <script>alert(1)</script> Verma",
        class_name: "9th",
        batch_name: "Batch 9th",
        phone: "9988776655",
        school_name: "Kanha Makhan Public School",
        school_board: "CBSE",
        joined_on: "2026-04-12",
        status: "active",
      },
    ];

    const html = buildStudentCredentialsRosterHtml(students, {
      generatedAt: "10 Dec 2026, 10:00 AM",
    });

    expect(html).toContain("School Name");
    expect(html).toContain("Admit Date");
    expect(html).toContain("Army Public School Mathura");
    expect(html).toContain("Kanha Makhan Public School");
    expect(html).toContain("(CBSE)");
    expect(html).toContain("PC-2026-0101");
    expect(html).toContain("PC-2026-0102");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("neutralizes spreadsheet formula injection in CSV export cells", () => {
    expect(sanitizeCsvCell("=CMD|' /C calc'!A0")).toBe("\"'=CMD|' /C calc'!A0\"");
    expect(sanitizeCsvCell("+1234")).toBe("\"'+1234\"");
    expect(sanitizeCsvCell("Normal School")).toBe("\"Normal School\"");
  });
});
