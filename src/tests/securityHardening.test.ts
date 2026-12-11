import { describe, it, expect } from "vitest";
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

describe("Security Hardening & Phase 1 Patch Verification", () => {
  it("sanitizeSafeUrl blocks javascript:, data:, vbscript:, and protocol-relative // URLs", () => {
    expect(sanitizeSafeUrl("javascript:alert(1)")).toBe("#");
    expect(sanitizeSafeUrl("  JAVASCRIPT:alert(document.cookie) ")).toBe("#");
    expect(sanitizeSafeUrl("data:text/html,<script>alert(1)</script>")).toBe("#");
    expect(sanitizeSafeUrl("vbscript:msgbox(1)")).toBe("#");
    expect(sanitizeSafeUrl("//evil.example.com/phish")).toBe("#");
    expect(sanitizeSafeUrl("https://app.pradeepclasses.in/portal")).toBe(
      "https://app.pradeepclasses.in/portal"
    );
    expect(sanitizeSafeUrl("/materials/notes.pdf")).toBe("/materials/notes.pdf");
  });

  it("sanitizePrintableHtml strips script tags, event handlers, and embedded frames", () => {
    const malicious =
      '<div><h1>Roster</h1><script>window.parent.postMessage("steal","*")</script><img src=x onerror="alert(1)" /><iframe src="https://evil.com"></iframe><a href="javascript:alert(2)">Click</a></div>';
    const cleaned = sanitizePrintableHtml(malicious);
    expect(cleaned.includes("<script")).toBe(false);
    expect(cleaned.includes("onerror")).toBe(false);
    expect(cleaned.includes("<iframe")).toBe(false);
    expect(cleaned.includes("javascript:")).toBe(false);
    expect(cleaned.includes("<h1>Roster</h1>")).toBe(true);
  });

  it("sanitizeText, sanitizePhone, escapeHtml, and sanitizeCsvCell neutralize XSS and CSV formula injection", () => {
    expect(sanitizeText("<script>alert(1)</script>Aarohi")).toBe(
      "scriptalert(1)/scriptAarohi"
    );
    expect(sanitizePhone("+91 81261-80408<script>")).toBe("+91 81261-80408");
    expect(escapeHtml('<img src="x" onerror=\'alert(1)\'>')).toBe(
      "&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt;"
    );
    expect(sanitizeCsvCell("=CMD|' /C calc'!A0")).toBe("\"'=CMD|' /C calc'!A0\"");
    expect(sanitizeCsvCell('+HYPERLINK("http://evil")')).toBe(
      "\"'+HYPERLINK(\"\"http://evil\"\")\""
    );
    expect(sanitizeCsvCell("@SUM(1+1)")).toBe("\"'@SUM(1+1)\"");
  });

  it("rateLimiter enforces brute-force lockout after 5 attempts and resets cleanly", () => {
    const key = "test_login_lockout";
    rateLimiter.reset(key);
    const t0 = 1_700_000_000_000;

    for (let i = 1; i <= 4; i++) {
      const res = rateLimiter.consume(key, {
        maxAttempts: 5,
        windowMs: 60_000,
        lockoutMs: 30_000,
        now: t0 + i * 100,
      });
      expect(res.allowed).toBe(true);
      expect(res.retryAfterSeconds).toBe(0);
    }

    const fifth = rateLimiter.consume(key, {
      maxAttempts: 5,
      windowMs: 60_000,
      lockoutMs: 30_000,
      now: t0 + 500,
    });
    expect(fifth.retryAfterSeconds).toBe(30);

    const statusDuringLockout = rateLimiter.getStatus(key, 5, 60_000, t0 + 5_500);
    expect(statusDuringLockout.allowed).toBe(false);
    expect(statusDuringLockout.retryAfterSeconds).toBe(25);

    rateLimiter.reset(key);
    const statusAfterReset = rateLimiter.getStatus(key, 5, 60_000, t0 + 6_000);
    expect(statusAfterReset.allowed).toBe(true);
  });

  it("Edge Functions & deployment config enforce tenant isolation, strict CSP, and zero super_admin", () => {
    const dispatchSource = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/functions/dispatch-whatsapp/index.ts"),
      "utf8"
    );
    expect(dispatchSource.includes('"Access-Control-Allow-Origin": "*"')).toBe(false);
    expect(dispatchSource.includes("supabase.auth.getUser")).toBe(true);
    expect(dispatchSource.includes("AUTHORIZED_DISPATCH_ROLES")).toBe(true);
    expect(dispatchSource.includes("super_admin")).toBe(false);
    expect(dispatchSource.includes("institute_id")).toBe(true);

    const webhookSource = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/functions/whatsapp-webhook/index.ts"),
      "utf8"
    );
    expect(webhookSource.includes("pradeep_classes_wa_verify_2026")).toBe(false);
    expect(webhookSource.includes("verifyMetaSignature")).toBe(true);

    const vercelConfig = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "vercel.json"), "utf8")
    );
    const allHeaders = (vercelConfig.headers || []).flatMap((rule: any) => rule.headers || []);
    const cspHeader = allHeaders.find((h: any) => h.key === "Content-Security-Policy");
    expect(Boolean(cspHeader)).toBe(true);
    expect(cspHeader.value.includes("script-src 'self'")).toBe(true);
    expect(cspHeader.value.includes("script-src 'self' 'unsafe-inline'")).toBe(false);

    const deployGuide = fs.readFileSync(
      path.resolve(process.cwd(), "PRODUCTION_DEPLOYMENT_GUIDE.md"),
      "utf8"
    );
    expect(deployGuide.includes("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9")).toBe(false);
    expect(fs.existsSync(path.resolve(process.cwd(), "scratch/extracted_raw_forms.json"))).toBe(
      false
    );
  });

  it("Service worker never caches Supabase/private API responses and clears caches on sign-out", () => {
    const swSource = fs.readFileSync(path.resolve(process.cwd(), "public/sw.js"), "utf8");
    expect(swSource.includes("isSensitiveOrApiRequest")).toBe(true);
    expect(swSource.includes("supabase.co")).toBe(true);
    expect(swSource.includes("/rest/v1/")).toBe(true);
    expect(swSource.includes("CLEAR_USER_CACHES")).toBe(true);
    expect(swSource.includes("clearAllCaches")).toBe(true);
  });

  it("Login screen removes email enumeration, guessed emails, 2025 hardcodes, mascot, and stale parent copy", () => {
    const loginSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/pages/Login.tsx"),
      "utf8"
    );
    expect(loginSource.includes("resolve_login_identifier")).toBe(false);
    expect(loginSource.includes("pc-2025-")).toBe(false);
    expect(loginSource.includes("admin@pradeepclasses.in")).toBe(false);
    expect(loginSource.toLowerCase().includes("parents")).toBe(false);
    expect(loginSource.includes("AnimatedLoginMascot")).toBe(false);
    expect(loginSource.includes("VALID_APP_ROLES")).toBe(true);
    expect(loginSource.includes("Remember login ID")).toBe(true);
  });

  it("rememberedCredentials module persists login ID only and never stores password", () => {
    const credSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/utils/rememberedCredentials.ts"),
      "utf8"
    );
    expect(credSource.toLowerCase().includes("password:")).toBe(false);
    expect(credSource.includes("identifier")).toBe(true);
  });

  it("admin-impersonate Edge Function enforces strict CORS, JWT verification, tenant matching, and audit logging", () => {
    const fnSource = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/functions/admin-impersonate/index.ts"),
      "utf8"
    );
    expect(fnSource.includes('"Access-Control-Allow-Origin": "*"')).toBe(false);
    expect(fnSource.includes("adminClient.auth.getUser(jwt)")).toBe(true);
    expect(fnSource.includes("targetProfile.institute_id !== callerProfile.institute_id")).toBe(
      true
    );
    expect(fnSource.includes("ADMIN_IMPERSONATE_USER")).toBe(true);
    expect(fnSource.includes("audit_logs")).toBe(true);
    expect(fnSource.includes("super_admin")).toBe(false);
  });

  it("Migration 0038 resolves role aliases strictly from active DB profiles and auth-login forbids wildcard CORS", () => {
    const migSource = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/0038_fix_login_identifier_role_fallback.sql"),
      "utf8"
    );
    expect(migSource.includes("GRANT EXECUTE ON FUNCTION public.resolve_login_identifier(text) TO service_role")).toBe(
      true
    );
    expect(migSource.includes("REVOKE ALL ON FUNCTION public.resolve_login_identifier(text) FROM PUBLIC, anon, authenticated")).toBe(
      true
    );
    expect(migSource.includes("p.role::text IN ('owner', 'admin')") || migSource.includes("p.role::text IN ('admin')")).toBe(true);

    const authLoginSource = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/functions/auth-login/index.ts"),
      "utf8"
    );
    expect(authLoginSource.includes('"Access-Control-Allow-Origin": "*"')).toBe(false);
    expect(authLoginSource.includes("isTrustedOrigin")).toBe(true);
    expect(authLoginSource.includes("auth_record_failed_login")).toBe(true);
  });

  it("Edge shared CORS blocks Vercel/Run wildcard origins and save-whatsapp-token enforces AES-GCM v2 encryption", () => {
    const corsSource = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/functions/_shared/cors.ts"),
      "utf8"
    );
    expect(corsSource.includes("vercel.app")).toBe(false);
    expect(corsSource.includes("run.app")).toBe(false);
    expect(corsSource.includes("rejectUntrustedOrigin")).toBe(true);

    const saveTokenSource = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/functions/save-whatsapp-token/index.ts"),
      "utf8"
    );
    expect(saveTokenSource.includes("WHATSAPP_TOKEN_ENCRYPTION_KEY")).toBe(true);
    expect(saveTokenSource.includes('action === "rotate"')).toBe(true);
  });
});
