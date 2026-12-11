# Pradeep Classes Management Platform — Production Deployment Guide

**Target Subdomain:** `app.pradeepclasses.in`  
**Public Website (Untouched):** `pradeepclasses.in`  
**Hosting Provider:** Vercel Global Edge Network  
**Database Provider:** Supabase PostgreSQL (Production Instance)  

---

## 1. Domain & DNS Routing Policy

> [!IMPORTANT]
> The public marketing site `pradeepclasses.in` MUST NOT BE TOUCHED OR REPLACED.
> The institute management application is strictly deployed to the subdomain `app.pradeepclasses.in`.

### DNS Record Setup (in Cloudflare, GoDaddy, or Namecheap)
Add the following DNS CNAME record to route the management portal:

| Type | Name / Host | Target / Value | TTL | Proxy Status |
|---|---|---|---|---|
| **CNAME** | `app` | `cname.vercel-dns.com` | Automatic / 300s | DNS Only (or Proxied) |

---

## 2. Environment Variables Configuration

In your Vercel Project Settings > **Environment Variables**, configure the following variables for **Production** and **Preview** environments:

```bash
# Supabase Client Variables (Browser-Safe Public Values Only)
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-supabase-publishable-or-anon-key>
VITE_APP_URL=https://app.pradeepclasses.in
# Optional explicit institute slug/UUID override for public landing & enquiry routes
VITE_DEFAULT_INSTITUTE_ID=
```

### Supabase Edge Function Secrets (`supabase secrets set`)

Configure these server-only secrets in **Supabase Dashboard -> Edge Functions -> Secrets** (never prefix private secrets with `VITE_` or commit them to Git):

- `WHATSAPP_TOKEN_ENCRYPTION_KEY`: High-entropy passphrase/key used by `save-whatsapp-token` and `dispatch-whatsapp` for AES-256-GCM (`aesgcm:v2:`) token encryption.
- `PREVIOUS_WHATSAPP_TOKEN_ENCRYPTION_KEY`: Previous encryption key during key rotation windows (allows fallback decryption before `action: "rotate"` re-encrypts tokens).
- `PUBLIC_INSTITUTE_ID`: Explicit institute UUID for public Edge endpoints (`public-notices`, `submit-enquiry`) when overriding automatic `resolve_public_institute_id` lookup.
- `ALLOWED_ORIGIN`: Comma-separated exact origin allowlist (e.g., `https://app.pradeepclasses.in,https://pradeepclasses.in,https://<your-preview-host>`) enforced by `_shared/cors.ts` (wildcard `.vercel.app` and `.run.app` suffix matching is disabled).
- `WHATSAPP_VERIFY_TOKEN` and `WHATSAPP_APP_SECRET`: Meta WhatsApp Cloud API verification & webhook signature secrets.

> [!CAUTION]
> Keep `SUPABASE_SERVICE_ROLE_KEY`, secret API keys (`sb_secret_*`), and `WHATSAPP_TOKEN_ENCRYPTION_KEY` strictly in server-side secrets. If a secret key is ever pasted or exposed in logs/chat, immediately rotate it in **Supabase Dashboard -> Project Settings -> API Keys**.

---

## 3. Database Migration & Edge Function Status

Migrations are strictly sequential from `0001_initial_schema.sql` through `0043_schools_master_onboarding_and_storage_isolation.sql` with zero duplicate version prefixes:

- `0001`–`0036`: Core institute tables, attendance, fees, exams, timetables, payroll, backup/recovery (`admin_export_institute_backup`, `admin_restore_institute_backup`, `admin_undo_audit_action`, `admin_purge_demo_data`), and lifecycle workflows.
- `0037`–`0039`: Isolated `whatsapp_secrets` table, server-only `resolve_login_identifier`, active profile login matching, and zero-trust `auth_login_attempts`.
- `0040_fix_remaining_rls_and_finance_dues.sql`: Resolved former duplicate `0036` prefix into clean sequential migration `0040` for concession-aware dues and accountant RLS.
- `0041_tenant_rate_limit_and_token_hardening.sql`: Atomic PostgreSQL login rate-limiting RPCs (`auth_check_rate_limit`, `auth_record_failed_login`, `auth_clear_login_attempts` granted exclusively to `service_role`), WhatsApp encryption rotation metadata (`key_version`, `rotated_at`, `encryption_status`), fail-closed tenant isolation across admin/finance/syllabus/course/storage policies (removing all `super_admin` and hardcoded UUID fallbacks), and `resolve_public_institute_id`.
- `0042_ensure_student_delete_and_details.sql`: Student deletion & extended profile compatibility columns.
- `0043_schools_master_onboarding_and_storage_isolation.sql`: Tenant-scoped `schools` master table, `student_admission_date_audits`, `institute_onboarding_progress`, extended admission/school/parent columns on `students`, private `student-documents` storage bucket (`public = false`), and tenant-scoped `storage.objects` RLS policies (`student_docs_*`).

### Push Migrations & Redeploy Edge Functions

Run from your authenticated local terminal (on a dedicated Git branch, never directly on `main` without review):

```bash
# 1. Push pending database migrations (0040 - 0043)
supabase db push

# 2. Deploy all 7 hardened Edge Functions
supabase functions deploy auth-login admin-impersonate save-whatsapp-token dispatch-whatsapp whatsapp-webhook public-notices submit-enquiry
```

### WhatsApp Legacy Migration & Key Rotation
1. Set `WHATSAPP_TOKEN_ENCRYPTION_KEY` (and `PREVIOUS_WHATSAPP_TOKEN_ENCRYPTION_KEY` when rotating) in Supabase Edge Secrets.
2. Call `save-whatsapp-token` as an Owner/Admin with `{ "action": "migrate_legacy" }` to encrypt existing `legacy:` rows, or `{ "action": "rotate" }` to re-encrypt stored tokens onto `aesgcm:v2:`.

---

## 4. Vercel Deployment Configuration (`vercel.json`)

The root `vercel.json` enforces SPA rewrites, strict CSP (`script-src 'self'` without `'unsafe-inline'`), HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, and `Cross-Origin-Resource-Policy: same-origin`.

---

## 5. Deployment Verification Checklist

After deploying to Vercel and pushing migrations + Edge Functions to Supabase:
1. Run offline CI verification locally: `npm run lint && npm test && npx tsx --test src/tests/corePureLogic.node.test.ts src/tests/studentDeduplicationNode.test.ts && npm run test:users && npm run test:backup && npm run test:lifecycle && npm run test:teachers-ui && npm run test:students-ui && npm run test:batches-payroll && npm run test:onboarding && npm run test:backup-ui && npm run build`.
2. Execute the read-only SQL check `scripts/verify_migrations_0040_0043.sql` in **Supabase SQL Editor** and confirm:
   - `schools`, `student_admission_date_audits`, and `institute_onboarding_progress` have `rls_enabled = true`.
   - `student-documents` bucket has `public = false` and all 4 `student_docs_*` policies exist.
   - Zero `super_admin` policies remain and `auth_record_failed_login` has `anon_can_exec = false` and `auth_can_exec = false`.
3. Run live two-tenant isolation verification against two separate institute accounts:
   ```bash
   TENANT_A_EMAIL=... TENANT_A_PASSWORD=... TENANT_B_EMAIL=... TENANT_B_PASSWORD=... npx tsx scripts/verify_two_tenant_isolation.ts
   ```
4. Open `https://app.pradeepclasses.in` and confirm valid SSL, PWA manifest (`/manifest.json`), and zero console errors.
5. Verify login rate limiting (`auth-login` returns HTTP `429` after repeated failed attempts) and strict origin checking (`rejectUntrustedOrigin` blocks untrusted `Origin` headers).
6. Verify Owner/Admin/Accountant impersonation (`admin-impersonate`) logs to `audit_logs` and rejects cross-tenant targets.
7. Verify Student portal routing (`/portal`) blocks admin routes (`/fees`, `/students`, `/teachers`, `/settings`, `/finance`) and contains zero `super_admin` or parent-role navigation entries.


