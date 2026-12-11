import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");
const FUNCTIONS_DIR = path.resolve(process.cwd(), "supabase/functions");
const HARDCODED_UUID = "11111111-2222-3333-4444-555555555555";

function walkSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "tests" || entry.name === "node_modules") continue;
      results.push(...walkSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe("Database Migrations, RLS Policies & Edge CORS Audit (CI Gate)", () => {
  it("enforces strictly sequential, unique migration prefixes from 0001 onward with zero duplicate versions", () => {
    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    expect(files.length).toBeGreaterThanOrEqual(44);

    const seenVersions = new Map<string, string[]>();
    for (const file of files) {
      const match = file.match(/^(\d{4})_/);
      expect(match, `Migration filename "${file}" must start with NNNN_`).not.toBeNull();
      const version = match![1];
      const list = seenVersions.get(version) || [];
      list.push(file);
      seenVersions.set(version, list);
    }

    for (const [version, list] of seenVersions.entries()) {
      expect(
        list.length,
        `Duplicate migration version ${version}: ${list.join(", ")}`
      ).toBe(1);
    }

    // Confirm 0001..0044 contiguous numbering
    for (let i = 1; i <= 44; i++) {
      const prefix = String(i).padStart(4, "0");
      expect(
        seenVersions.has(prefix),
        `Missing sequential migration version ${prefix}`
      ).toBe(true);
    }
  });

  it("removes legacy super_admin bypasses and hardcoded institute UUIDs from security migrations (0037-0039, 0041+)", () => {
    const recentFiles = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => /^00(3[7-9]|4[1-9])_.*\.sql$/.test(f))
      .sort();

    expect(recentFiles).toContain("0041_tenant_rate_limit_and_token_hardening.sql");
    expect(recentFiles).toContain("0043_schools_master_onboarding_and_storage_isolation.sql");
    expect(
      fs.existsSync(path.join(MIGRATIONS_DIR, "0040_fix_remaining_rls_and_finance_dues.sql"))
    ).toBe(true);

    for (const file of recentFiles) {
      const content = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
      const withoutComments = content
        .replace(/--.*$/gm, "")
        .replace(/\/\*[\s\S]*?\*\//g, "");
      const stripped = withoutComments.replace(
        /DROP\s+POLICY\s+IF\s+EXISTS\s+timetables_super_admin_all\s+ON\s+public\.timetables\s*;/gi,
        ""
      );
      expect(
        stripped.includes("super_admin"),
        `Legacy super_admin reference found in ${file}`
      ).toBe(false);
      expect(
        content.includes(HARDCODED_UUID),
        `Hardcoded fallback UUID found in ${file}`
      ).toBe(false);
    }
  });

  it("verifies Migration 0041 atomic login rate limiting, search_path, RLS policies, and public resolver", () => {
    const mig41 = fs.readFileSync(
      path.join(MIGRATIONS_DIR, "0041_tenant_rate_limit_and_token_hardening.sql"),
      "utf8"
    );

    expect(mig41).toContain("CREATE OR REPLACE FUNCTION public.auth_check_rate_limit");
    expect(mig41).toContain("CREATE OR REPLACE FUNCTION public.auth_record_failed_login");
    expect(mig41).toContain("CREATE OR REPLACE FUNCTION public.auth_clear_login_attempts");
    expect(mig41).toContain("GRANT EXECUTE ON FUNCTION public.auth_record_failed_login(text, text, int, int, int) TO service_role");
    expect(mig41).toContain("REVOKE ALL ON FUNCTION public.auth_record_failed_login(text, text, int, int, int) FROM PUBLIC, anon, authenticated");
    expect(mig41).toContain("DROP POLICY IF EXISTS timetables_super_admin_all ON public.timetables");
    expect(mig41).toContain("syllabus_chapters_teacher_write");
    expect(mig41).toContain("syllabus_topics_teacher_write");
    expect(mig41).toContain("CREATE OR REPLACE FUNCTION public.resolve_public_institute_id");
    expect(mig41).toContain("ON CONFLICT (identifier_hash, ip_hash) DO UPDATE");

    // Ensure every SECURITY DEFINER in 0041 specifies SET search_path
    const definerBlocks = mig41.split("SECURITY DEFINER").slice(1);
    expect(definerBlocks.length).toBeGreaterThanOrEqual(10);
    for (const block of definerBlocks) {
      expect(block.slice(0, 120)).toContain("SET search_path");
    }
  });

  it("verifies Migration 0043 enforces tenant-isolated student-documents storage, schools master, admission date audit, and onboarding progress RLS", () => {
    const mig43 = fs.readFileSync(
      path.join(MIGRATIONS_DIR, "0043_schools_master_onboarding_and_storage_isolation.sql"),
      "utf8"
    );

    expect(mig43).toContain("CREATE TABLE IF NOT EXISTS public.schools");
    expect(mig43).toContain("CREATE TABLE IF NOT EXISTS public.student_admission_date_audits");
    expect(mig43).toContain("CREATE TABLE IF NOT EXISTS public.institute_onboarding_progress");
    expect(mig43).toContain("UPDATE storage.buckets");
    expect(mig43).toContain("SET public = false");
    expect(mig43).toContain("student_docs_staff_read");
    expect(mig43).toContain("student_docs_staff_upload");
    expect(mig43).toContain("student_docs_staff_delete");
    expect(mig43).toContain("student_docs_student_read");
    expect(mig43).toContain("WHERE institute_id = public.current_user_institute_id()");
  });

  it("verifies Edge Functions reject wildcard deployment origins and enforce AES-256-GCM v2 token encryption", () => {
    const corsSource = fs.readFileSync(path.join(FUNCTIONS_DIR, "_shared/cors.ts"), "utf8");
    expect(corsSource).not.toContain("vercel.app");
    expect(corsSource).not.toContain("run.app");
    expect(corsSource).not.toContain('"Access-Control-Allow-Origin": "*"');
    expect(corsSource).toContain("rejectUntrustedOrigin");
    expect(corsSource).toContain("Strict-Transport-Security");

    const cryptoSource = fs.readFileSync(
      path.join(FUNCTIONS_DIR, "_shared/whatsappCrypto.ts"),
      "utf8"
    );
    expect(cryptoSource).toContain("aesgcm:v2:");
    expect(cryptoSource).toContain("decryptStoredTokenWithFallback");
    expect(cryptoSource).toContain("needsRotation");

    const saveTokenSource = fs.readFileSync(
      path.join(FUNCTIONS_DIR, "save-whatsapp-token/index.ts"),
      "utf8"
    );
    expect(saveTokenSource).toContain("WHATSAPP_TOKEN_ENCRYPTION_KEY");
    expect(saveTokenSource).toContain("PREVIOUS_WHATSAPP_TOKEN_ENCRYPTION_KEY");
    expect(saveTokenSource).toContain('action === "rotate"');

    const authLoginSource = fs.readFileSync(
      path.join(FUNCTIONS_DIR, "auth-login/index.ts"),
      "utf8"
    );
    expect(authLoginSource).toContain("auth_check_rate_limit");
    expect(authLoginSource).toContain("auth_record_failed_login");
    expect(authLoginSource).toContain("auth_clear_login_attempts");
  });

  it("eliminates all hardcoded institute UUID fallbacks from client application code", () => {
    const srcDir = path.resolve(process.cwd(), "src");
    const appFiles = walkSourceFiles(srcDir);
    const offending: string[] = [];

    for (const file of appFiles) {
      const content = fs.readFileSync(file, "utf8");
      if (content.includes(HARDCODED_UUID)) {
        offending.push(path.relative(process.cwd(), file));
      }
    }

    expect(
      offending,
      `Found hardcoded tenant UUID fallback in: ${offending.join(", ")}`
    ).toEqual([]);
  });

  it("ensures zero hardcoded Supabase secret keys or legacy test passwords exist across src, scripts, and server", () => {
    const forbiddenTokens = [
      "sb_secret" + "_",
      "Pradeep" + "@2026",
      "PRADEEP" + "CLASSES",
    ];
    const scanDirs = ["src", "scripts", "server"]
      .map((d) => path.resolve(process.cwd(), d))
      .filter((d) => fs.existsSync(d));

    const walkAllCode = (dir: string): string[] => {
      const files: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "node_modules" || entry.name === "dist") continue;
          files.push(...walkAllCode(full));
        } else if (/\.(ts|tsx|js|mjs|cjs|sql)$/.test(entry.name)) {
          files.push(full);
        }
      }
      return files;
    };

    const hits: string[] = [];
    for (const dir of scanDirs) {
      for (const file of walkAllCode(dir)) {
        if (file.endsWith("migrationsAndRlsAudit.test.ts")) continue;
        const content = fs.readFileSync(file, "utf8");
        for (const token of forbiddenTokens) {
          if (content.includes(token)) {
            hits.push(`${path.relative(process.cwd(), file)} (${token.slice(0, 6)}...)`);
          }
        }
      }
    }

    expect(
      hits,
      `Found forbidden hardcoded secret/password tokens in: ${hits.join(", ")}`
    ).toEqual([]);
  });

  it("enforces tenant-scoped writes across batchesService, materialsService, attendanceService, and DataMigration schema columns", () => {
    const batchesSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/batchesService.ts"),
      "utf8"
    );
    expect(batchesSrc).toContain("requireInstituteId");
    expect(batchesSrc).toContain("institute_id: instituteId");
    expect(batchesSrc).toContain("institute_id: instId");
    expect(batchesSrc).not.toContain('"pradeep_classes_custom_courses"');

    const materialsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/materialsService.ts"),
      "utf8"
    );
    const doubtsBlock = materialsSrc.slice(
      materialsSrc.indexOf("createStudentDoubt"),
      materialsSrc.indexOf("respondToDoubt")
    );
    expect(doubtsBlock).toContain("institute_id: instId");
    const submitBlock = materialsSrc.slice(
      materialsSrc.indexOf("submitHomework"),
      materialsSrc.indexOf("gradeHomeworkSubmission")
    );
    expect(submitBlock).toContain("institute_id: instId");

    const attendanceSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/attendanceService.ts"),
      "utf8"
    );
    expect(attendanceSrc).not.toContain("demo-s3");
    expect(attendanceSrc).not.toContain("pradeep_teacher_attendance_");

    const migrationSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/pages/DataMigration.tsx"),
      "utf8"
    );
    const teacherInsertBlock = migrationSrc.slice(
      migrationSrc.indexOf('supabase.from("teachers").insert'),
      migrationSrc.indexOf('selectedCategory === "batches"')
    );
    expect(teacherInsertBlock).toContain("subject,");
    expect(teacherInsertBlock).not.toContain("qualification:");

    const batchInsertBlock = migrationSrc.slice(
      migrationSrc.indexOf('supabase.from("batches").insert'),
      migrationSrc.indexOf('selectedCategory === "timetables"')
    );
    expect(batchInsertBlock).toContain("academic_year:");
  });

  it("verifies Migration 0044 closes legacy open RLS policies, hardens payroll/queue/enquiry RPCs, and adds composite tenant indexes", () => {
    const mig44 = fs.readFileSync(
      path.join(MIGRATIONS_DIR, "0044_audit_security_rls_and_index_hardening.sql"),
      "utf8"
    );

    expect(mig44).toContain("CREATE OR REPLACE FUNCTION public.generate_monthly_teacher_payrolls");
    expect(mig44).toContain("CREATE OR REPLACE FUNCTION public.claim_pending_whatsapp_messages");
    expect(mig44).toContain("CREATE OR REPLACE FUNCTION public.check_and_record_public_enquiry_rate_limit");
    expect(mig44).toContain("FOR UPDATE SKIP LOCKED");
    expect(mig44).toContain("skipped_test_mode");
    expect(mig44).toContain("whatsapp_message_queue_status_check");
    expect(mig44).toContain("public.public_enquiry_rate_limits");
    expect(mig44).toContain("DROP DEFAULT");
    expect(mig44).toContain("idx_student_documents_inst_student");
    expect(mig44).toContain("idx_whatsapp_queue_claimable");
  });

  it("verifies Batch 1-3 hardening: zero native confirm(), no session tokens in sessionStorage, explicit student tenant_id, and Edge Function guards", () => {
    // 1. Zero iframe-unsafe window.confirm() / bare confirm() calls in src/
    const srcDir = path.resolve(process.cwd(), "src");
    const appFiles = walkSourceFiles(srcDir);
    const nativeConfirmHits: string[] = [];
    for (const file of appFiles) {
      const content = fs
        .readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      if (/\bwindow\.confirm\s*\(|(?<![.\w])confirm\s*\(/.test(content)) {
        nativeConfirmHits.push(path.relative(process.cwd(), file));
      }
    }
    expect(nativeConfirmHits).toEqual([]);

    // 2. AuthContext keeps originalSession tokens in memory ref only (never written to sessionStorage)
    const authCtx = fs.readFileSync(
      path.resolve(process.cwd(), "src/context/AuthContext.tsx"),
      "utf8"
    );
    expect(authCtx).toContain("originalSessionRef");
    expect(authCtx).not.toContain("originalSession: activeSession");

    // 3. studentsService.createStudent attaches verified institute_id and avoids hardcoded city fallback
    const studentsSvc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/studentsService.ts"),
      "utf8"
    );
    expect(studentsSvc).toContain("requireInstituteId");
    expect(studentsSvc).not.toContain('|| "Mathura"');

    // 4. Hardened Edge Functions enforce body limits, constant-time comparisons, atomic claiming, and rate limiting
    const corsSrc = fs.readFileSync(path.join(FUNCTIONS_DIR, "_shared/cors.ts"), "utf8");
    expect(corsSrc).toContain("getTrustedClientIp");
    expect(corsSrc).toContain("constantTimeEqual");
    expect(corsSrc).toContain("readJsonBodyWithLimit");

    const dispatchSrc = fs.readFileSync(
      path.join(FUNCTIONS_DIR, "dispatch-whatsapp/index.ts"),
      "utf8"
    );
    expect(dispatchSrc).toContain("claim_pending_whatsapp_messages");
    expect(dispatchSrc).toContain("AbortController");

    const enquiryEdgeSrc = fs.readFileSync(
      path.join(FUNCTIONS_DIR, "submit-enquiry/index.ts"),
      "utf8"
    );
    expect(enquiryEdgeSrc).toContain("check_and_record_public_enquiry_rate_limit");
    expect(enquiryEdgeSrc).toContain("readJsonBodyWithLimit");

    const webhookSrc = fs.readFileSync(
      path.join(FUNCTIONS_DIR, "whatsapp-webhook/index.ts"),
      "utf8"
    );
    expect(webhookSrc).toContain("constantTimeEqual");
    expect(webhookSrc).toContain("STATUS_RANK");
  });
});
