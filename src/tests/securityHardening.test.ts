import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  sanitizeText,
  sanitizePhone,
  sanitizeSafeUrl,
  escapeHtml,
  sanitizeCsvCell,
} from "../utils/sanitize";
import { sanitizePrintableHtml } from "../utils/domHelpers";
import { rateLimiter } from "../utils/rateLimiter";

test("sanitizeSafeUrl blocks javascript:, data:, vbscript:, and protocol-relative // URLs", () => {
  assert.equal(sanitizeSafeUrl("javascript:alert(1)"), "#");
  assert.equal(sanitizeSafeUrl("  JAVASCRIPT:alert(document.cookie) "), "#");
  assert.equal(sanitizeSafeUrl("data:text/html,<script>alert(1)</script>"), "#");
  assert.equal(sanitizeSafeUrl("vbscript:msgbox(1)"), "#");
  assert.equal(sanitizeSafeUrl("//evil.example.com/phish"), "#");
  assert.equal(sanitizeSafeUrl("https://app.pradeepclasses.in/portal"), "https://app.pradeepclasses.in/portal");
  assert.equal(sanitizeSafeUrl("/materials/notes.pdf"), "/materials/notes.pdf");
});

test("sanitizePrintableHtml strips script tags, event handlers, and embedded frames", () => {
  const malicious =
    '<div><h1>Roster</h1><script>window.parent.postMessage("steal","*")</script><img src=x onerror="alert(1)" /><iframe src="https://evil.com"></iframe><a href="javascript:alert(2)">Click</a></div>';
  const cleaned = sanitizePrintableHtml(malicious);
  assert.equal(cleaned.includes("<script"), false);
  assert.equal(cleaned.includes("onerror"), false);
  assert.equal(cleaned.includes("<iframe"), false);
  assert.equal(cleaned.includes("javascript:"), false);
  assert.equal(cleaned.includes("<h1>Roster</h1>"), true);
});

test("sanitizeText, sanitizePhone, escapeHtml, and sanitizeCsvCell neutralize XSS and CSV formula injection", () => {
  assert.equal(sanitizeText("<script>alert(1)</script>Aarohi"), "scriptalert(1)/scriptAarohi");
  assert.equal(sanitizePhone("+91 81261-80408<script>"), "+91 81261-80408");
  assert.equal(escapeHtml('<img src="x" onerror=\'alert(1)\'>'), "&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt;");
  assert.equal(sanitizeCsvCell("=CMD|' /C calc'!A0"), "\"'=CMD|' /C calc'!A0\"");
  assert.equal(sanitizeCsvCell("+HYPERLINK(\"http://evil\")"), "\"'+HYPERLINK(\"\"http://evil\"\")\"");
  assert.equal(sanitizeCsvCell("@SUM(1+1)"), "\"'@SUM(1+1)\"");
});

test("rateLimiter enforces brute-force lockout after 5 attempts and resets cleanly", () => {
  const key = "test_login_lockout";
  rateLimiter.reset(key);
  const t0 = 1_700_000_000_000;

  for (let i = 1; i <= 4; i++) {
    const res = rateLimiter.consume(key, { maxAttempts: 5, windowMs: 60_000, lockoutMs: 30_000, now: t0 + i * 100 });
    assert.equal(res.allowed, true);
    assert.equal(res.retryAfterSeconds, 0);
  }

  // 5th failed attempt triggers the 30s lockout
  const fifth = rateLimiter.consume(key, { maxAttempts: 5, windowMs: 60_000, lockoutMs: 30_000, now: t0 + 500 });
  assert.equal(fifth.retryAfterSeconds, 30);

  // Subsequent check during lockout window is blocked
  const statusDuringLockout = rateLimiter.getStatus(key, 5, 60_000, t0 + 5_500);
  assert.equal(statusDuringLockout.allowed, false);
  assert.equal(statusDuringLockout.retryAfterSeconds, 25);

  // Resetting clears the lockout
  rateLimiter.reset(key);
  const statusAfterReset = rateLimiter.getStatus(key, 5, 60_000, t0 + 6_000);
  assert.equal(statusAfterReset.allowed, true);
});

test("Edge Functions and documentation contain no hardcoded tokens, wildcard CORS on authenticated routes, or exposed scratch files", () => {
  const dispatchSource = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/functions/dispatch-whatsapp/index.ts"),
    "utf8"
  );
  assert.equal(dispatchSource.includes('"Access-Control-Allow-Origin": "*"'), false);
  assert.equal(dispatchSource.includes("supabase.auth.getUser"), true);
  assert.equal(dispatchSource.includes("AUTHORIZED_DISPATCH_ROLES"), true);

  const webhookSource = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/functions/whatsapp-webhook/index.ts"),
    "utf8"
  );
  assert.equal(webhookSource.includes("pradeep_classes_wa_verify_2026"), false);
  assert.equal(webhookSource.includes("verifyMetaSignature"), true);

  const deployGuide = fs.readFileSync(
    path.resolve(process.cwd(), "PRODUCTION_DEPLOYMENT_GUIDE.md"),
    "utf8"
  );
  assert.equal(deployGuide.includes("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9"), false);

  assert.equal(
    fs.existsSync(path.resolve(process.cwd(), "scratch/extracted_raw_forms.json")),
    false
  );
});
