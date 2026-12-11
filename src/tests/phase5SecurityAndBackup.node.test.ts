import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  validateUuid,
  validateMonetaryAmount,
  validateSafeText,
  validateIsoDate,
  validateIndianPhone,
  validateStorageObjectPath,
  verifyMagicBytesSignature,
  computeBackupSnapshotChecksum,
  verifyBackupSnapshotIntegrity,
} from "../utils/securityValidation";
import {
  validateStudentDocumentFile,
  extractSafeStorageObjectPath,
} from "../utils/documentValidation";
import { backupService } from "../services/backupService";

test("validateUuid, validateMonetaryAmount, validateSafeText, validateIsoDate, and validateIndianPhone enforce server-grade input bounds", () => {
  // UUID validation
  assert.equal(
    validateUuid("9a6de8d6-9308-4444-814c-6dd7a33cc487").valid,
    true
  );
  assert.equal(validateUuid("not-a-uuid").valid, false);
  assert.equal(validateUuid("stu-mock-1", "Student ID", { allowMockIds: true }).valid, true);

  // Monetary amount validation
  const validAmt = validateMonetaryAmount("15000.50");
  assert.equal(validAmt.valid, true);
  assert.equal(validAmt.value, 15000.5);
  assert.equal(validateMonetaryAmount(-100).valid, false);
  assert.equal(validateMonetaryAmount(0, { allowZero: false }).valid, false);
  assert.equal(validateMonetaryAmount(0, { allowZero: true }).valid, true);

  // Safe text validation
  assert.equal(validateSafeText("Rohan Sharma", { minLength: 2 }).valid, true);
  assert.equal(validateSafeText("<script>alert(1)</script>").valid, false);
  assert.equal(validateSafeText("javascript:alert(1)").valid, false);

  // ISO date validation
  assert.equal(validateIsoDate("2026-12-10").valid, true);
  assert.equal(validateIsoDate("2026-02-30").valid, false); // Feb 30 does not exist
  assert.equal(validateIsoDate("1800-01-01").valid, false);

  // Indian phone validation
  const phoneRes = validateIndianPhone("+91 81261-80408");
  assert.equal(phoneRes.valid, true);
  assert.equal(phoneRes.value, "8126180408");
  assert.equal(validateIndianPhone("12345").valid, false);
});

test("validateStorageObjectPath and extractSafeStorageObjectPath block path traversal, disallowed extensions, and cross-tenant paths", () => {
  const instA = "inst-alpha-001";
  const stuA = "stu-101";

  // Valid student document path
  const okDoc = extractSafeStorageObjectPath(
    "student-documents",
    `${stuA}/1700000000_abc123.pdf`,
    { studentId: stuA, instituteId: instA }
  );
  assert.equal(okDoc.valid, true);
  assert.equal(okDoc.path, `${stuA}/1700000000_abc123.pdf`);

  // Path traversal attempt
  const traversal = validateStorageObjectPath(
    "student-documents",
    `${stuA}/../../other-student/secret.pdf`,
    { studentId: stuA, instituteId: instA }
  );
  assert.equal(traversal.valid, false);

  // Cross-student document access attempt
  const foreignStudent = validateStorageObjectPath(
    "student-documents",
    "stu-foreign-999/1700000000_abc123.pdf",
    { studentId: stuA, instituteId: instA }
  );
  assert.equal(foreignStudent.valid, false);

  // Cross-tenant expense receipt access attempt
  const foreignReceipt = validateStorageObjectPath(
    "expense-receipts",
    "inst-foreign-999/receipts/receipt_123.pdf",
    { instituteId: instA }
  );
  assert.equal(foreignReceipt.valid, false);

  // Valid tenant expense receipt URL extraction
  const validReceipt = validateStorageObjectPath(
    "expense-receipts",
    `https://example.supabase.co/storage/v1/object/public/expense-receipts/${instA}/receipts/receipt_123.pdf?token=xyz`,
    { instituteId: instA }
  );
  assert.equal(validReceipt.valid, true);
  assert.equal(validReceipt.value, `${instA}/receipts/receipt_123.pdf`);

  // Double extension masquerading check in validateStudentDocumentFile
  assert.equal(
    validateStudentDocumentFile({
      name: "malware.exe.pdf",
      size: 1024,
      type: "application/pdf",
    }).valid,
    false
  );
});

test("verifyMagicBytesSignature verifies genuine PDF, JPEG, PNG, and WebP headers and rejects spoofed files", () => {
  // PDF header (%PDF-1.7)
  const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
  assert.equal(verifyMagicBytesSignature(pdfBytes, "pdf").valid, true);
  assert.equal(verifyMagicBytesSignature(pdfBytes, "jpg").valid, false);

  // JPEG header (FF D8 FF E0)
  const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  assert.equal(verifyMagicBytesSignature(jpgBytes, "jpeg").valid, true);

  // PNG header
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  assert.equal(verifyMagicBytesSignature(pngBytes, "png").valid, true);

  // WebP header (RIFF....WEBP)
  const webpBytes = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
  ]);
  assert.equal(verifyMagicBytesSignature(webpBytes, "webp").valid, true);

  // Spoofed HTML file claiming to be PDF
  const htmlBytes = new Uint8Array(Buffer.from("<html><script>alert(1)</script></html>"));
  assert.equal(verifyMagicBytesSignature(htmlBytes, "pdf").valid, false);
});

test("verifyBackupSnapshotIntegrity and backupService.verifyBackupFile detect cross-tenant snapshots, non-array tables, and compute deterministic checksums", () => {
  const validSnapshot = {
    version: "1.0",
    institute_id: "inst-alpha-001",
    timestamp: "2026-12-10T10:00:00.000Z",
    tables: {
      students: [{ id: "stu-1", full_name: "Aarav Verma" }],
      schools: [{ id: "sch-1", name: "DPS Mathura" }],
      fee_records: [{ id: "fee-1", amount: 18000 }],
    },
  };

  const check1 = verifyBackupSnapshotIntegrity(validSnapshot, {
    expectedInstituteId: "inst-alpha-001",
  });
  assert.equal(check1.valid, true);
  assert.equal(check1.tableCount, 3);
  assert.equal(check1.totalRecords, 3);
  assert.ok(check1.computedChecksum?.startsWith("sha256-"));

  // Altering a record ID or column value changes the deterministic checksum
  const checksumOriginal = computeBackupSnapshotChecksum(validSnapshot);
  const checksumMutated = computeBackupSnapshotChecksum({
    ...validSnapshot,
    tables: {
      ...validSnapshot.tables,
      students: [{ id: "stu-2", full_name: "Aarav Verma" }],
    },
  });
  assert.notEqual(checksumOriginal, checksumMutated);

  const checksumAmountTampered = computeBackupSnapshotChecksum({
    ...validSnapshot,
    tables: {
      ...validSnapshot.tables,
      fee_records: [{ id: "fee-1", amount: 0 }],
    },
  });
  assert.notEqual(checksumOriginal, checksumAmountTampered);

  // Cross-tenant rejection
  const crossTenant = backupService.verifyBackupFile(validSnapshot, "inst-foreign-999");
  assert.equal(crossTenant.valid, false);
  assert.ok(crossTenant.error?.includes("does not match active institute ID"));

  // Malformed table (object instead of array)
  const malformedTable = backupService.verifyBackupFile({
    version: "1.0",
    institute_id: "inst-alpha-001",
    tables: {
      students: { notAnArray: true },
    },
  });
  assert.equal(malformedTable.valid, false);
});

test("Migration 0047 enforces Phase 5 RLS, tenant-isolated expense receipt storage, server-side input validation triggers, auto-audit triggers, and complete backup/restore tables", () => {
  const mig0047 = fs.readFileSync(
    path.resolve(
      process.cwd(),
      "supabase/migrations/0047_phase5_security_rls_audit_and_backup_hardening.sql"
    ),
    "utf8"
  );

  // 1. Accountant included in public.is_staff() and legacy super_admin timetable policy dropped
  assert.ok(
    mig0047.includes(
      "public.current_user_role() IN ('admin'::app_role, 'admin'::app_role, 'teacher'::app_role, 'accountant'::app_role)"
    )
  );
  assert.ok(mig0047.includes("DROP POLICY IF EXISTS timetables_super_admin_all ON public.timetables;"));

  // 2. Storage bucket limits and tenant-scoped expense_receipts policies
  assert.ok(mig0047.includes("file_size_limit = 5242880"));
  assert.ok(mig0047.includes("(storage.foldername(name))[1] = public.current_user_institute_id()::text"));

  // 3. Server-side input validation trigger and immutable audit trigger
  assert.ok(mig0047.includes("CREATE OR REPLACE FUNCTION public.trg_validate_server_inputs()"));
  assert.ok(mig0047.includes("CREATE OR REPLACE FUNCTION public.trg_capture_immutable_audit_log()"));
  assert.ok(mig0047.includes("CREATE OR REPLACE FUNCTION public.record_security_audit_event("));

  // 4. Full Phase 2-5 table coverage in backup export and restore with zero super_admin bypasses
  assert.ok(mig0047.includes("'schools', v_schools"));
  assert.ok(mig0047.includes("'courses', v_courses"));
  assert.ok(mig0047.includes("'classrooms', v_classrooms"));
  assert.ok(mig0047.includes("'admission_enquiries', v_enquiries"));
  assert.ok(mig0047.includes("'stock_items', v_stock_items"));
  assert.ok(mig0047.includes("'student_admission_date_audits', v_admit_date_audits"));
  assert.equal(mig0047.includes("v_caller_role != 'super_admin'"), false);
});
