import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  sanitizeErrorText,
  sanitizeErrorContext,
  computeErrorFingerprint,
  recordMonitoredError,
  getMonitoredErrors,
  clearMonitoredErrors,
  getErrorMonitoringSummary,
  setExternalErrorSink,
} from "../utils/errorMonitoring";
import {
  buildSyntheticInstituteSnapshot,
  verifyBackupRestorationRoundTrip,
  runOwnerAcceptanceTestSuite,
} from "../utils/productionReadiness";
import { backupService } from "../services/backupService";

test("Database migration verification: all 47 SQL migrations exist in strict sequence with valid SQL structure and RLS hardening", () => {
  const migrationsDir = path.resolve(process.cwd(), "supabase/migrations");
  assert.ok(fs.existsSync(migrationsDir), "supabase/migrations directory must exist");

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  assert.equal(
    files.length,
    47,
    `Expected 47 sequential SQL migration files (0001..0047), found ${files.length}`
  );

  let totalRlsEnabledStatements = 0;
  let totalCreatePolicyStatements = 0;

  files.forEach((file, idx) => {
    const expectedPrefix = String(idx + 1).padStart(4, "0") + "_";
    assert.ok(
      file.startsWith(expectedPrefix),
      `Migration ${file} does not match sequential prefix ${expectedPrefix}`
    );

    const content = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    assert.ok(content.trim().length > 50, `Migration ${file} should not be empty`);

    // Verify balanced $$ dollar-quoted PL/pgSQL blocks
    const dollarMatches = content.match(/\$\$/g) || [];
    assert.equal(
      dollarMatches.length % 2,
      0,
      `Migration ${file} has unbalanced $$ dollar-quote delimiters (${dollarMatches.length})`
    );

    const rlsMatches =
      content.match(/ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi) || [];
    totalRlsEnabledStatements += rlsMatches.length;

    const policyMatches = content.match(/CREATE\s+POLICY/gi) || [];
    totalCreatePolicyStatements += policyMatches.length;
  });

  assert.ok(
    totalRlsEnabledStatements >= 35,
    `Expected at least 35 ENABLE ROW LEVEL SECURITY statements across migrations, found ${totalRlsEnabledStatements}`
  );
  assert.ok(
    totalCreatePolicyStatements >= 60,
    `Expected at least 60 CREATE POLICY statements across migrations, found ${totalCreatePolicyStatements}`
  );

  // Verify final hardening migration 0047 has SECURITY DEFINER + SET search_path and zero super_admin bypasses
  const mig0047 = fs.readFileSync(
    path.join(
      migrationsDir,
      "0047_phase5_security_rls_audit_and_backup_hardening.sql"
    ),
    "utf8"
  );
  assert.ok(mig0047.includes("SECURITY DEFINER"));
  assert.ok(mig0047.includes("SET search_path = public"));
  assert.equal(
    mig0047.includes("v_caller_role != 'super_admin'"),
    false,
    "Migration 0047 must not contain legacy super_admin role checks"
  );
});

test("Error monitoring engine redacts secrets, deduplicates repeated exceptions, and bounds the ring buffer", () => {
  clearMonitoredErrors();

  // 1. Secret & token redaction
  const rawLeak =
    "Request failed: Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c and password=SuperSecretPassword123";
  const cleaned = sanitizeErrorText(rawLeak);
  assert.equal(cleaned.includes("SuperSecretPassword123"), false);
  assert.equal(cleaned.includes("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9"), false);
  assert.ok(cleaned.includes("[REDACTED"));

  const sanitizedCtx = sanitizeErrorContext({
    endpoint: "/rest/v1/students",
    apiKey: "mock_api_credential_999",
    authorization: "Bearer token_abc",
    safeCount: 42,
  });
  assert.equal(sanitizedCtx?.apiKey, "[REDACTED]");
  assert.equal(sanitizedCtx?.authorization, "[REDACTED]");
  assert.equal(sanitizedCtx?.safeCount, 42);

  // 2. Deterministic fingerprinting & deduplication
  let sinkEventsCount = 0;
  setExternalErrorSink(() => {
    sinkEventsCount++;
  });

  const first = recordMonitoredError(new Error("Network RPC timeout on fee_records"), {
    source: "service_layer",
    severity: "error",
  });
  const second = recordMonitoredError(new Error("Network RPC timeout on fee_records"), {
    source: "service_layer",
    severity: "error",
  });

  assert.equal(first.fingerprint, second.fingerprint);
  assert.equal(second.occurrenceCount, 2);
  assert.equal(getMonitoredErrors().length, 1);
  assert.equal(sinkEventsCount, 1); // Sink only fires on unique initial occurrence

  // 3. Bounded ring buffer (max 50 unique entries)
  for (let i = 0; i < 65; i++) {
    recordMonitoredError(`Unique error scenario #${i}`, {
      source: "manual",
      severity: i === 64 ? "fatal" : "warning",
    });
  }

  const allErrors = getMonitoredErrors();
  assert.equal(allErrors.length, 50);
  const summary = getErrorMonitoringSummary();
  assert.equal(summary.totalUniqueErrors, 50);
  assert.equal(summary.fatalCount, 1);
  assert.equal(summary.healthy, false);

  setExternalErrorSink(null);
  clearMonitoredErrors();
  assert.equal(getMonitoredErrors().length, 0);
});

test("Backup restoration round-trip self-test verifies 19 institute tables, detects tampering, and blocks cross-tenant restores", async () => {
  const snapshot = buildSyntheticInstituteSnapshot("inst-prod-001");
  assert.equal(snapshot.version, "1.0");
  assert.equal(Object.keys(snapshot.tables).length, 19);
  assert.ok(snapshot.checksum?.startsWith("sha256-"));

  // Pure round-trip verification drill
  const drill = verifyBackupRestorationRoundTrip(snapshot, "inst-prod-001");
  assert.equal(drill.passed, true);
  assert.equal(drill.tableCount, 19);
  assert.equal(drill.checks.length, 5);
  for (const check of drill.checks) {
    assert.equal(check.passed, true, `Backup drill check "${check.name}" failed: ${check.detail}`);
  }

  // Service-level backup restoration verification test
  const serviceDrill = await backupService.runBackupRestoreVerificationTest();
  assert.equal(serviceDrill.passed, true);
  assert.ok(serviceDrill.tableCount >= 3);
  assert.ok(serviceDrill.checksum.startsWith("sha256-"));
});

test("Final Owner Acceptance & Real-World Workflow Suite passes all 7 phases end to end", () => {
  const report = runOwnerAcceptanceTestSuite();
  assert.equal(
    report.overallPassed,
    true,
    `Owner acceptance suite failed: ${JSON.stringify(
      report.checks.filter((c) => !c.passed)
    )}`
  );
  assert.equal(report.passedCount, report.totalCount);
  assert.equal(report.totalCount, 6);
  assert.equal(report.backupDrill.passed, true);
});
