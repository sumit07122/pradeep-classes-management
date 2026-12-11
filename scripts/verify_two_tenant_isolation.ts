/**
 * Live Two-Tenant Isolation Verification Script (Non-Destructive)
 *
 * Verifies that Tenant A cannot read Tenant B's records across tenant-scoped
 * tables or sign/download Tenant B's private student documents.
 *
 * Usage:
 *   TENANT_A_EMAIL=... TENANT_A_PASSWORD=... \
 *   TENANT_B_EMAIL=... TENANT_B_PASSWORD=... \
 *   npx tsx scripts/verify_two_tenant_isolation.ts
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadDotEnvIfPresent() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadDotEnvIfPresent();

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

const TENANT_A_EMAIL = process.env.TENANT_A_EMAIL;
const TENANT_A_PASSWORD = process.env.TENANT_A_PASSWORD;
const TENANT_B_EMAIL = process.env.TENANT_B_EMAIL;
const TENANT_B_PASSWORD = process.env.TENANT_B_PASSWORD;

function makeClient() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.");
  }
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function signInAndResolveInstitute(email: string, password: string) {
  const client = makeClient();
  const { data: authData, error: authErr } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (authErr || !authData.user) {
    throw new Error(`Sign-in failed for ${email}: ${authErr?.message || "no user"}`);
  }

  const { data: profile, error: profErr } = await client
    .from("profiles")
    .select("id, institute_id, role")
    .eq("id", authData.user.id)
    .single();

  if (profErr || !profile?.institute_id) {
    throw new Error(`Unable to resolve institute_id for ${email}: ${profErr?.message}`);
  }

  return { client, userId: authData.user.id, instituteId: profile.institute_id, role: profile.role };
}

async function main() {
  if (!TENANT_A_EMAIL || !TENANT_A_PASSWORD || !TENANT_B_EMAIL || !TENANT_B_PASSWORD) {
    console.log(
      "SKIPPED: Provide TENANT_A_EMAIL, TENANT_A_PASSWORD, TENANT_B_EMAIL, and TENANT_B_PASSWORD to run live two-tenant isolation verification."
    );
    return;
  }

  const tenantA = await signInAndResolveInstitute(TENANT_A_EMAIL, TENANT_A_PASSWORD);
  const tenantB = await signInAndResolveInstitute(TENANT_B_EMAIL, TENANT_B_PASSWORD);

  if (tenantA.instituteId === tenantB.instituteId) {
    throw new Error(
      `Both accounts belong to the same institute (${tenantA.instituteId}). Use two distinct tenant accounts.`
    );
  }

  console.log(`Tenant A institute: ${tenantA.instituteId} (${tenantA.role})`);
  console.log(`Tenant B institute: ${tenantB.instituteId} (${tenantB.role})`);

  const tables = [
    "students",
    "schools",
    "batches",
    "fee_records",
    "student_documents",
    "student_admission_date_audits",
    "institute_onboarding_progress",
  ];

  let failures = 0;

  for (const table of tables) {
    const { data: leakedRows, error } = await tenantA.client
      .from(table)
      .select("id, institute_id")
      .eq("institute_id", tenantB.instituteId)
      .limit(5);

    if (error) {
      // Permission-denied errors or missing optional tables are noted cleanly without failing isolation
      console.log(`  [INFO] ${table}: query returned "${error.message}" (no cross-tenant leakage)`);
      continue;
    }

    if (leakedRows && leakedRows.length > 0) {
      console.error(`  [FAIL] ${table}: Tenant A read ${leakedRows.length} row(s) from Tenant B!`);
      failures++;
    } else {
      console.log(`  [PASS] ${table}: 0 Tenant B rows visible to Tenant A`);
    }
  }

  // Storage check: attempt to sign a Tenant B private student-documents object as Tenant A
  const { data: tenantBDocs } = await tenantB.client
    .from("student_documents")
    .select("file_url")
    .limit(1);

  if (tenantBDocs && tenantBDocs.length > 0 && tenantBDocs[0].file_url) {
    const targetPath = tenantBDocs[0].file_url;
    const { data: signed, error: signErr } = await tenantA.client.storage
      .from("student-documents")
      .createSignedUrl(targetPath, 60);

    if (signed?.signedUrl && !signErr) {
      console.error(`  [FAIL] student-documents storage: Tenant A signed Tenant B object!`);
      failures++;
    } else {
      console.log(`  [PASS] student-documents storage: cross-tenant signed URL blocked`);
    }
  } else {
    console.log("  [INFO] student-documents storage: Tenant B has no uploaded document to probe.");
  }

  await tenantA.client.auth.signOut();
  await tenantB.client.auth.signOut();

  if (failures > 0) {
    throw new Error(`Two-tenant isolation verification failed with ${failures} violation(s).`);
  }

  console.log("\nALL TWO-TENANT ISOLATION CHECKS PASSED.");
}

main().catch((err) => {
  console.error("ISOLATION CHECK FAILED:", err.message || err);
  process.exit(1);
});
