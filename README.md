# Pradeep Classes Management System

A production-grade, secure, responsive institute management application for Pradeep Classes, designed for standalone institute operations with multi-tenant SaaS extensibility.

---

## Technology Stack

- **Frontend**: React 18, TypeScript 5.7, Vite 6, Tailwind CSS 3.4
- **Routing & State**: React Router 7, AuthContext with Supabase Session Persistence
- **Backend & Database**: Supabase (PostgreSQL 15+, Auth, Row Level Security)
- **Deployment**: Vercel ready (app subdomain deployment: `app.pradeepclasses.in`)

---

## Milestone 1 Implementation Highlights

### 1. Modular Architecture
- `src/components/common/`: Reusable UI primitives (`Button`, `Input`, `Select`, `Modal`, `Badge`, `StatCard`, `EmptyState`, `LoadingSpinner`, `AlertNotice`, `DemoBanner`).
- `src/components/layout/`: Responsive academic layout shell (`AppShell`, `Sidebar`, `Topbar`, `RoleSwitcherDev`).
- `src/context/`: `AuthContext` with Supabase session management, auth listeners, and dev preview mode.
- `src/services/`: Decoupled data layer (`authService`, `studentsService`, `teachersService`, `batchesService`).
- `src/routes/`: Declarative protected routes with client-side role guards (`ProtectedRoute`).

### 2. Role-Based Access Control (RBAC)
Supports 5 strict operational roles:
- **Owner (`owner`)**: Full administrative, financial, backup/recovery, and governance control.
- **Admin (`admin`)**: Student admissions, enquiries, teachers, batches, attendance, and operations.
- **Accountant (`accountant`)**: Fee counter, unified cash/profit ledger, expenses, and teacher payroll.
- **Teacher (`teacher`)**: Batch-scoped attendance, class diary, exams/marks, homework, materials, and doubts.
- **Student (`student`)**: Self-service student & guardian portal for attendance, timetables, homework, fee receipts, and results.

### 3. Production Security Guarantees
- **Dynamic Tenant Isolation**: Client services resolve `institute_id` strictly from the authenticated profile via `src/utils/tenantContext.ts` (and `resolve_public_institute_id` / `VITE_DEFAULT_INSTITUTE_ID` for public routes) with zero hardcoded institute UUID fallbacks.
- **No Self-Privilege Escalation**: Legacy `super_admin` bypasses are eliminated across database triggers, RPCs, Edge Functions, and UI routes. Unknown roles fail closed to `/unauthorized`.
- **Atomic Auth Rate Limiting & Encrypted Secrets**: `auth-login` uses atomic PostgreSQL rate-limiting RPCs (`auth_check_rate_limit`, `auth_record_failed_login`, `auth_clear_login_attempts`), while `save-whatsapp-token` encrypts WhatsApp API tokens (`aesgcm:v2:`) with `WHATSAPP_TOKEN_ENCRYPTION_KEY` rotation (`action: "rotate" | "migrate_legacy"`).
- **Strict Origin Allowlist & Server-Side RLS**: Edge Functions validate exact `ALLOWED_ORIGIN` matches without wildcards (`vercel.app` / `run.app` wildcards blocked), and PostgreSQL RLS enforces per-institute scoping across all tables.

---

## Local Setup

1. **Install Dependencies**:
```bash
npm install
```

2. **Configure Environment Variables**:
Copy `.env.example` to `.env.local` and configure your Supabase project (browser-safe variables only):
```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-supabase-publishable-or-anon-key>
VITE_APP_URL=http://localhost:3000
VITE_DEFAULT_INSTITUTE_ID=
```
> Keep secret/service-role keys and `WHATSAPP_TOKEN_ENCRYPTION_KEY` strictly in Supabase Edge Function secrets—never commit `.env.local` or expose private secrets in browser variables.

3. **Run Development Server & Tests**:
```bash
npm run dev
npm run lint
npm test
npm run build
```

---

## Database Migrations & Edge Functions

Sequential migrations `supabase/migrations/0001_*.sql` through `0041_tenant_rate_limit_and_token_hardening.sql` (including duplicate `0036` resolved into `0040_fix_remaining_rls_and_finance_dues.sql`) manage the schema, RLS policies, and RPCs.

- Push migrations via Supabase CLI (`supabase db push`) from a linked workspace.
- Configure Edge Function secrets (`WHATSAPP_TOKEN_ENCRYPTION_KEY`, `PREVIOUS_WHATSAPP_TOKEN_ENCRYPTION_KEY`, `PUBLIC_INSTITUTE_ID`, `ALLOWED_ORIGIN`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`) before deploying functions (`auth-login`, `admin-impersonate`, `dispatch-whatsapp`, `save-whatsapp-token`, `public-notices`, `submit-enquiry`, `whatsapp-webhook`).
- Follow [docs/OWNER_BOOTSTRAP.md](docs/OWNER_BOOTSTRAP.md) to bootstrap your initial institute owner account safely.

---

## Documentation Links

- [Production Deployment Guide](PRODUCTION_DEPLOYMENT_GUIDE.md)
- [Customer Handover & User Manual](CUSTOMER_HANDOVER_AND_USER_MANUAL.md)
- [Full System Summary & Audit Report](FULL_SYSTEM_SUMMARY_AND_AUDIT_REPORT.md)
- [Owner Bootstrap Guide](docs/OWNER_BOOTSTRAP.md)
- [Database & Security Architecture](docs/DATABASE_ARCHITECTURE.md)

