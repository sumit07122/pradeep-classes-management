import { describe, it, expect } from "vitest";
import {
  cleanSchoolDisplayName,
  deduplicateSchoolNames,
  matchSchoolAgainstMaster,
  normalizeSchoolKey,
  VERIFIED_SEED_SCHOOLS,
} from "../utils/schoolNormalizer";
import {
  buildSafeStudentDocumentPath,
  validateStudentDocumentFile,
} from "../utils/documentValidation";
import {
  buildStudentImportPreview,
  extractTextFromPdfBuffer,
  parseCsvStudentRows,
} from "../utils/studentImportParser";
import { buildAdmissionSummaryReceiptHtml } from "../utils/admissionReceipt";
import { evaluateOnboardingChecklist } from "../services/onboardingService";
import type { School, Student } from "../types";

describe("School Master List Normalization & Matching", () => {
  it("deduplicates formatting variants cleanly and flags missing values", () => {
    expect(cleanSchoolDisplayName("   Not provided  ")).toBeNull();
    expect(cleanSchoolDisplayName("N/A")).toBeNull();
    expect(cleanSchoolDisplayName("  Seth M.R.   Jaipuria School  ")).toBe(
      "Seth M.R. Jaipuria School"
    );

    const dedup = deduplicateSchoolNames([
      "Seth M.R. Jaipuria School",
      "seth m.r. jaipuria school",
      "Kanha Makhan Public School (K.M.P.S. Main Branch)",
      "Not provided",
      "",
      "Baba Pati Ram",
      "Baba Pati Ram Vidhya Mandir",
      "Baba Pati Ram Vidya Mandir",
      "Babapati Ram",
      "Grace convent school",
      "Grace Convent Senior Secondary",
      "J.V.G International School",
      "JVG",
      "xR.L",
    ]);
    expect(dedup.schools).toEqual([
      "Baba Pati Ram Vidhya Mandir",
      "J.V.G. International School",
      "Kanha Makhan Public School (K.M.P.S. Main Branch)",
      "MPSM Grace Convent School",
      "Ratan Lal School",
      "Seth M.R. Jaipuria School",
    ]);
    expect(dedup.duplicatesMerged).toBe(6);
    expect(dedup.unprovidedCount).toBe(2);

    expect(normalizeSchoolKey("K.M.P.S. Main Branch")).toBe(
      "kanha makhan public school kmps main branch"
    );
    expect(VERIFIED_SEED_SCHOOLS.length).toBeGreaterThanOrEqual(4);
  });

  it("matches exact and partial school variants against the master list", () => {
    const master: School[] = VERIFIED_SEED_SCHOOLS.map((s, idx) => ({
      id: `school-${idx}`,
      name: s.name,
      normalized_name: normalizeSchoolKey(s.name),
      board: s.board,
      district: s.district,
      school_type: s.school_type,
      medium: s.medium,
      is_active: true,
    }));

    expect(matchSchoolAgainstMaster("Seth M.R. Jaipuria School", master).matched?.name).toBe(
      "Seth M.R. Jaipuria School"
    );
    expect(matchSchoolAgainstMaster("K.M.P.S. Main Branch", master).matched?.name).toContain(
      "Kanha Makhan Public School"
    );
    expect(matchSchoolAgainstMaster("Unknown New Academy", master).matched).toBeNull();
    expect(matchSchoolAgainstMaster("Unknown New Academy", master).status).toBe("unmatched");
  });
});

describe("Student Document Validation Security", () => {
  it("rejects executable, SVG, HTML, and oversized files while allowing valid PDF/images", () => {
    expect(
      validateStudentDocumentFile({ name: "payload.svg", type: "image/svg+xml", size: 2048 }).valid
    ).toBe(false);
    expect(
      validateStudentDocumentFile({ name: "malware.exe", type: "application/octet-stream", size: 1024 })
        .valid
    ).toBe(false);
    expect(
      validateStudentDocumentFile({ name: "page.html", type: "text/html", size: 1024 }).valid
    ).toBe(false);
    expect(
      validateStudentDocumentFile({
        name: "huge.pdf",
        type: "application/pdf",
        size: 6 * 1024 * 1024,
      }).valid
    ).toBe(false);

    expect(
      validateStudentDocumentFile({
        name: "marksheet.pdf",
        type: "application/pdf",
        size: 512 * 1024,
      }).valid
    ).toBe(true);
    expect(
      validateStudentDocumentFile({
        name: "student_photo.jpg",
        type: "image/jpeg",
        size: 200 * 1024,
      }).valid
    ).toBe(true);

    const safePath = buildSafeStudentDocumentPath("../stu-123", "PDF");
    expect(safePath).toMatch(/^stu-123\/\d+_[a-z0-9]+\.pdf$/);
  });
});

describe("Student CSV / PDF Import Review & Duplicate Guard", () => {
  const existingStudents: Student[] = [
    {
      id: "st-1",
      admission_no: "PC-2026-0001",
      full_name: "Student Alpha",
      class_name: "10th",
      phone: "9876543210",
      joined_on: "2026-04-01",
      status: "active",
    },
  ];

  const masterSchools: School[] = [
    {
      id: "sch-1",
      name: "Seth M.R. Jaipuria School",
      normalized_name: "seth mr jaipuria school",
      board: "CBSE",
      district: "Mathura",
      is_active: true,
    },
  ];

  it("parses CSV student rows, flags missing fields, matches master schools, and skips duplicates", () => {
    const csv = [
      "full_name,admission_no,joined_on,class_name,school_name,phone",
      "Student Alpha,PC-2026-0001,2026-04-01,10th,Seth M.R. Jaipuria School,9876543210",
      "Student Beta,PC-2026-0002,05/04/2026,9th,Seth M.R. Jaipuria School,9876500001",
      "Student Gamma,,2026-04-06,8th,,",
      "Student Delta,PC-2026-0004,2026-04-07,11th,New Model Academy,9876500004",
    ].join("\n");

    const parsed = parseCsvStudentRows(csv);
    expect(parsed.rows).toHaveLength(4);
    expect(parsed.rows[1].joined_on).toBe("2026-04-05");

    const preview = buildStudentImportPreview(parsed.rows, existingStudents, masterSchools);
    expect(preview.summary.extracted).toBe(4);
    expect(preview.summary.duplicatesSkipped).toBe(1);
    expect(preview.summary.matchedSchools).toBe(2);
    expect(preview.summary.newSchoolsToAdd).toEqual(["New Model Academy"]);
    expect(preview.items[0].include).toBe(false);
    expect(preview.items[0].duplicateStatus).toBe("exact_admission_no");
    expect(preview.items[1].include).toBe(true);
    expect(preview.items[1].schoolMatchStatus).toBe("matched");
    expect(preview.items[2].schoolMatchStatus).toBe("not_provided");
    expect(preview.items[2].flags.length).toBeGreaterThanOrEqual(2);
    expect(preview.items[3].schoolMatchStatus).toBe("new_school");
  });

  it("detects scanned image-only PDFs honestly without fabricating student rows", () => {
    const fakeScannedPdf = new TextEncoder().encode(
      "%PDF-1.7\n1 0 obj\n<< /Type /XObject /Subtype /Image /Width 1600 /Height 2200 >>\nendobj\n%%EOF"
    );
    const res = extractTextFromPdfBuffer(fakeScannedPdf);
    expect(res.isScannedPdf).toBe(true);
    expect(res.rows).toEqual([]);
    expect(res.warning).toMatch(/scanned/i);
  });

  it("extracts structured text rows from text-selectable PDF streams", () => {
    const textPdf = new TextEncoder().encode(
      "%PDF-1.4\nBT\n(Student Name: Candidate One) Tj\n(Class: 10th) Tj\n(School: Seth M.R. Jaipuria School) Tj\n(Mobile: 9811112222) Tj\nET\n%%EOF"
    );
    const res = extractTextFromPdfBuffer(textPdf);
    expect(res.isScannedPdf).toBe(false);
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].full_name).toBe("Candidate One");
    expect(res.rows[0].school_name).toBe("Seth M.R. Jaipuria School");
  });
});

describe("Admission Summary Receipt HTML XSS Escaping", () => {
  it("renders admission details and escapes untrusted HTML characters", () => {
    const html = buildAdmissionSummaryReceiptHtml({
      id: "s-1",
      admission_no: "PC-2026-0099",
      full_name: 'Rohan <script>alert("xss")</script>',
      class_name: "10th",
      batch_name: "Board 10th",
      phone: "9876543210",
      joined_on: "2026-04-02",
      school_name: "Seth M.R. Jaipuria School",
      father_name: "Rajesh Sharma",
      status: "active",
    });

    expect(html).toContain("PC-2026-0099");
    expect(html).toContain("Seth M.R. Jaipuria School");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("Database-Backed Institute Onboarding Checklist Evaluation", () => {
  it("blocks completion when mandatory DB records are missing", () => {
    const evalIncomplete = evaluateOnboardingChecklist({
      instituteName: "Pradeep Classes",
      institutePhone: "+91 81261 80408",
      instituteAddress: "Mathura, UP",
      academicSession: "2026-2027",
      schoolsCount: 4,
      batchesCount: 0,
      feeStructuresCount: 0,
      feeRecordsCount: 0,
      teachersCount: 1,
      studentsCount: 0,
      timetablesCount: 0,
      attendanceCount: 0,
      whatsappConfigured: false,
      backupVerified: false,
    });

    expect(evalIncomplete.allRequiredComplete).toBe(false);
    expect(evalIncomplete.requiredTotal).toBe(7);
    expect(evalIncomplete.requiredCompleted).toBe(4);
  });

  it("allows completion only when all 7 required DB record checks pass", () => {
    const evalReady = evaluateOnboardingChecklist({
      instituteName: "Pradeep Classes",
      institutePhone: "+91 81261 80408",
      instituteAddress: "Sonkh Road, Mathura, UP",
      academicSession: "2026-2027",
      schoolsCount: 4,
      batchesCount: 3,
      feeStructuresCount: 2,
      feeRecordsCount: 10,
      teachersCount: 2,
      studentsCount: 25,
      timetablesCount: 12,
      attendanceCount: 40,
      whatsappConfigured: false,
      backupVerified: false,
    });

    expect(evalReady.allRequiredComplete).toBe(true);
    expect(evalReady.requiredCompleted).toBe(7);
    expect(evalReady.progressPercent).toBeGreaterThanOrEqual(80);
  });
});
