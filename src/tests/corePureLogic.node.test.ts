import test from "node:test";
import assert from "node:assert/strict";
import {
  parseStudentMetadataFromNotes,
  composeStructuredStudentNotes,
} from "../utils/studentMetadata";
import { buildStudentCredentialsRosterHtml } from "../utils/studentRosterPdf";
import {
  buildDecisionRequest,
  handleDecisionEvaluation,
} from "../../server/apiMiddleware";

test("node:test — student metadata parser extracts school name from legacy notes and populates PDF", () => {
  const parsed = parseStudentMetadataFromNotes(
    "School: Delhi Public School Mathura | Parent Occ: Engineer | Good in Maths"
  );
  assert.equal(parsed.school_name, "Delhi Public School Mathura");
  assert.equal(parsed.parent_occupation, "Engineer");
  assert.equal(parsed.clean_notes, "Good in Maths");

  const composed = composeStructuredStudentNotes({
    school_name: "Delhi Public School Mathura",
    school_board: "CBSE",
    medium: "English",
    notes: "Good in Maths",
  });
  assert.match(composed, /School: Delhi Public School Mathura/);
  assert.match(composed, /Board: CBSE/);

  const html = buildStudentCredentialsRosterHtml([
    {
      id: "1",
      admission_no: "PC-2026-0009",
      full_name: "Vansh Kumar",
      class_name: "8th",
      batch_name: "Batch 8th",
      phone: "9897001122",
      joined_on: "2026-04-02",
      status: "active",
      notes: "School: Delhi Public School Mathura",
    },
  ]);
  assert.match(html, /Delhi Public School Mathura/);
  assert.match(html, /Admit Date/);
  assert.match(html, /PC-2026-0009/);
});

test("node:test — gemini-decision-1 builder uses exact model ID and never fakes scores without API key", async () => {
  const built = buildDecisionRequest("doubt", {
    student_name: "Riya",
    subject: "Science",
    question: "Why does current stay constant in a series circuit?",
  });
  assert.equal(built.ok, true);
  if (built.ok) {
    assert.equal(built.request.model, "gemini-decision-1");
    assert.equal(built.request.questions.needs_faculty_call.type, "noul");
    assert.equal(built.request.questions.subject_category.type, "choice");
    assert.equal(built.request.questions.urgency_level.type, "score");
  }

  const res = await handleDecisionEvaluation({
    authHeader: "Bearer test-token",
    body: {
      mode: "doubt",
      payload: { student_name: "Riya", question: "Explain Newton's third law." },
    },
    apiKey: "",
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon",
    fetchImpl: (async () =>
      new Response(JSON.stringify({ id: "staff-1" }), { status: 200 })) as typeof fetch,
  });

  assert.equal(res.status, 503);
  assert.equal(res.body.data, undefined);
});

test("node:test — school normalizer, document validation, scanned-PDF detection, and DB onboarding checklist", async () => {
  const { deduplicateSchoolNames } = await import("../utils/schoolNormalizer");
  const { validateStudentDocumentFile } = await import("../utils/documentValidation");
  const { extractTextFromPdfBuffer, parseCsvStudentRows } = await import(
    "../utils/studentImportParser"
  );
  const { evaluateOnboardingChecklist } = await import("../services/onboardingService");

  assert.deepEqual(
    deduplicateSchoolNames(["Seth M.R. Jaipuria School", "seth m.r. jaipuria school", "N/A"]).schools,
    ["Seth M.R. Jaipuria School"]
  );
  assert.equal(
    validateStudentDocumentFile({ name: "script.svg", type: "image/svg+xml", size: 100 }).valid,
    false
  );
  assert.equal(
    validateStudentDocumentFile({ name: "tc.pdf", type: "application/pdf", size: 2048 }).valid,
    true
  );

  const scanned = extractTextFromPdfBuffer(
    new TextEncoder().encode("%PDF-1.7\n/Subtype /Image\n%%EOF")
  );
  assert.equal(scanned.isScannedPdf, true);
  assert.equal(scanned.rows.length, 0);

  const csvParsed = parseCsvStudentRows(
    "full_name,class_name,school_name,joined_on\nCandidate A,10th,Baba Pati Ram School,02/04/2026"
  );
  assert.equal(csvParsed.rows.length, 1);
  assert.equal(csvParsed.rows[0].joined_on, "2026-04-02");

  const onboarding = evaluateOnboardingChecklist({
    instituteName: "Pradeep Classes",
    institutePhone: "+91 81261 80408",
    instituteAddress: "Mathura, UP",
    academicSession: "2026-2027",
    schoolsCount: 4,
    batchesCount: 2,
    feeStructuresCount: 1,
    feeRecordsCount: 0,
    teachersCount: 1,
    studentsCount: 1,
    timetablesCount: 0,
    attendanceCount: 0,
    whatsappConfigured: false,
    backupVerified: false,
  });
  assert.equal(onboarding.allRequiredComplete, true);
  assert.equal(onboarding.requiredCompleted, 7);
});

test("node:test — resolveWorkspacePath enforces strict per-role routing and fail-closed defaults", async () => {
  const { resolveWorkspacePath } = await import("../utils/financeHelpers");

  // Student routing
  assert.equal(resolveWorkspacePath("student"), "/portal");
  assert.equal(resolveWorkspacePath("student", "/diary"), "/diary");
  assert.equal(resolveWorkspacePath("student", "/finance"), "/portal");
  assert.equal(resolveWorkspacePath("student", "/users"), "/portal");

  // Accountant routing
  assert.equal(resolveWorkspacePath("accountant"), "/finance");
  assert.equal(resolveWorkspacePath("accountant", "/fees"), "/fees");
  assert.equal(resolveWorkspacePath("accountant", "/reports"), "/reports");
  assert.equal(resolveWorkspacePath("accountant", "/students"), "/finance");

  // Teacher routing
  assert.equal(resolveWorkspacePath("teacher"), "/dashboard");
  assert.equal(resolveWorkspacePath("teacher", "/attendance"), "/attendance");
  assert.equal(resolveWorkspacePath("teacher", "/finance"), "/dashboard");

  // Owner & Admin routing
  assert.equal(resolveWorkspacePath("admin"), "/dashboard");
  assert.equal(resolveWorkspacePath("admin"), "/dashboard");
  assert.equal(resolveWorkspacePath("admin", "/students"), "/students");
  assert.equal(resolveWorkspacePath("admin", "/portal"), "/dashboard");

  // Unknown / unprovisioned fail closed
  assert.equal(resolveWorkspacePath(null), "/unauthorized");
  assert.equal(resolveWorkspacePath(undefined), "/unauthorized");
  assert.equal(resolveWorkspacePath("guest"), "/unauthorized");
});

test("node:test — canImpersonateUser and canManageTargetAccount prevent privilege escalation and self-lockout", async () => {
  const { canImpersonateUser, canManageTargetAccount } = await import(
    "../utils/userAccountHelpers"
  );

  const ownerTarget = { id: "o2", role: "admin" as const, is_active: true };
  const adminTarget = { id: "a2", role: "admin" as const, is_active: true };
  const teacherTarget = { id: "t1", role: "teacher" as const, is_active: true };
  const inactiveStudent = { id: "s2", role: "student" as const, is_active: false };

  // Impersonation boundaries
  assert.equal(canImpersonateUser("admin", "o1", teacherTarget), true);
  assert.equal(canImpersonateUser("admin", "o1", adminTarget), true);
  assert.equal(canImpersonateUser("admin", "o1", ownerTarget), false);
  assert.equal(canImpersonateUser("admin", "o1", inactiveStudent), false);
  assert.equal(canImpersonateUser("admin", "a1", adminTarget), false);
  assert.equal(canImpersonateUser("admin", "a1", ownerTarget), false);
  assert.equal(canImpersonateUser("admin", "a1", teacherTarget), true);
  assert.equal(canImpersonateUser("teacher", "t-self", teacherTarget), false);

  // Account management boundaries
  assert.equal(canManageTargetAccount("admin", "a1", ownerTarget, "delete"), false);
  assert.equal(canManageTargetAccount("admin", "a1", ownerTarget, "reset_password"), false);
  assert.equal(canManageTargetAccount("admin", "a1", adminTarget, "toggle_status"), false);
  assert.equal(
    canManageTargetAccount("admin", "a1", { id: "a1", role: "admin" }, "toggle_status"),
    false
  );
  assert.equal(
    canManageTargetAccount("admin", "o1", { id: "o1", role: "admin" }, "delete"),
    false
  );
  assert.equal(canManageTargetAccount("admin", "o1", adminTarget, "delete"), true);
  assert.equal(canManageTargetAccount("admin", "a1", teacherTarget, "delete"), true);
  assert.equal(canManageTargetAccount("accountant", "f1", teacherTarget, "delete"), false);
});

test("node:test — computeNetFeeTotals clamps concessions and prevents negative balances", async () => {
  const { computeNetFeeTotals } = await import("../utils/financeHelpers");

  assert.deepEqual(
    computeNetFeeTotals({ amount: 5000, discount_amount: 500, paid_amount: 2000 }),
    { grossAmount: 5000, concession: 500, netAmount: 4500, paidAmount: 2000, balanceDue: 2500 }
  );
  assert.deepEqual(
    computeNetFeeTotals({ amount: 3000, concession_amount: 4000, paid_amount: 100 }),
    { grossAmount: 3000, concession: 4000, netAmount: 0, paidAmount: 100, balanceDue: 0 }
  );
  assert.deepEqual(
    computeNetFeeTotals({ amount: 1500, paid_amount: 2000 }),
    { grossAmount: 1500, concession: 0, netAmount: 1500, paidAmount: 2000, balanceDue: 0 }
  );
});


