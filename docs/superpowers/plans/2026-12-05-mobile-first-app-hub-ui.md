# Mobile-First App-Hub UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign Pradeep Classes CMS into a fast, modern, mobile-first App-Hub UI across Student/Parent, Teacher, Admin/Owner, and Accountant roles, verified on `localhost:3000` with zero git commits until user sign-off.

**Architecture:** Introduce shared pure-SVG/Tailwind App-Hub card primitives (`src/components/hub/*`) and a mobile-first shell (`Topbar`, `MobileBottomNav`, `AppShell`) featuring circular quick-action icons (`Bell`, `Settings`, `Refresh`) and a sticky mobile bottom bar (`<= 768px`). Rebuild `Portal.tsx`, `Dashboard.tsx`, and `FinanceDashboard.tsx` using these primitives while preserving all existing Supabase services, strict RBAC routes, `startTransition` tab performance, and `fixed inset-0` modal blurs.

**Architecture Diagram:**

```mermaid
graph TD
    subgraph "Shared Shell (AppShell)"
        Topbar["Topbar (Logo, Menu, Bell, Settings, Refresh)"]
        BottomNav["MobileBottomNav (Role Tabs + More Drawer)"]
        Sidebar["Desktop Sidebar (Collapsible)"]
    end

    subgraph "App-Hub Primitives (src/components/hub)"
        Hero["WaveHeroCard + MiniDonutRing (Pure SVG)"]
        Kpi["DualKpiRow (Progress + Pay/Action CTA)"]
        Strip["RemarkStrip (2-Slot Notice Bar)"]
        Grid["LauncherSectionCard (4-Col Icon Grid)"]
    end

    Topbar --> Portal["Portal.tsx (Student)"]
    Topbar --> Dash["Dashboard.tsx (Admin/Owner/Teacher)"]
    Topbar --> Fin["FinanceDashboard.tsx (Accountant)"]
    BottomNav --> Portal
    BottomNav --> Dash
    BottomNav --> Fin
    Hero --> Portal
    Hero --> Dash
    Kpi --> Portal
    Kpi --> Dash
    Kpi --> Fin
    Strip --> Portal
    Strip --> Dash
    Grid --> Portal
    Grid --> Dash
    Grid --> Fin
```

**Tech Stack:** React 18, TypeScript ~5.7, Tailwind CSS 3.4, `lucide-react`, `react-router-dom` v7, `npx tsx` unit test scripts, Vite 6 (`localhost:3000`).

**Spec:** [2026-12-05-mobile-first-app-hub-ui-design.md](file:///c:/Users/hp/OneDrive/Desktop/antigravity%20workspace/pradeep-classes-management/docs/superpowers/specs/2026-12-05-mobile-first-app-hub-ui-design.md)

## Global Constraints

- **No `git commit` or `git push`** during execution until localhost verification and user review are complete.
- **No new npm packages** (use React, Tailwind CSS, `lucide-react`, and pure inline SVG only).
- **Strict RBAC preserved:** `/finance`, `/fees`, `/finance/expenses`, `/finance/payroll` remain `accountant`-only per `AppRoutes.tsx` and `Sidebar.tsx`.
- **No backend/RPC/DB schema changes:** Reuse existing services (`attendanceService`, `feesService`, `academicsService`, `materialsService`, `diaryService`, `financeService`, `settingsService`, `notificationService`).
- **Mobile & Blur Integrity:** Zero horizontal overflow on `360px`–`430px` viewports; all modals keep `fixed inset-0` blur overlays.

## Review Focus

1. **Zero-data division on `MiniDonutRing`:** `0` total sessions (`present=0, absent=0`) must render a clean neutral slate ring and `0%` without `NaN` SVG `strokeDashoffset` (pinned in Task 1 test).
2. **RBAC leak in `MobileBottomNav`:** `student`, `teacher`, `owner`/`admin`, and `accountant` must each receive strictly allowed navigation paths (never exposing `/fees` or `/finance` to `owner`/`admin`/`student`) (pinned in Task 2 test).
3. **Topbar `Refresh` button without full page reload:** Clicking Refresh dispatches `window` custom event `"pc:refresh"` so dashboards re-fetch silently without wiping auth/UI state (pinned in Task 2 test).
4. **Student `Pay` CTA with zero vs positive balance:** `Pay` opens the Fee Due & Payment Instructions Modal cleanly whether `totalFeeDue > 0` or `totalFeeDue === 0`, without calling external payment gateways (pinned in Task 3 test).
5. **`Dashboard.tsx` period switcher (`Today` / `This Week` / `This Month`):** Changing `selectedPeriod` state re-queries period-scoped attendance/diary via `getPeriodInfo()` while keeping `feesService.getFeeSummary()` all-time (pinned in Task 4 verification).

---

### Task 1: Reusable App-Hub UI Primitives (`src/components/hub/*`)

**Files:**
- Create: `src/components/hub/MiniDonutRing.tsx`
- Create: `src/components/hub/WaveHeroCard.tsx`
- Create: `src/components/hub/DualKpiRow.tsx`
- Create: `src/components/hub/RemarkStrip.tsx`
- Create: `src/components/hub/LauncherSectionCard.tsx`
- Create: `src/components/hub/index.ts`
- Test: `src/tests/appHubComponents.test.ts`

**Interfaces:**
- Produces:
  - `MiniDonutRing({ segments: { value: number; color: string; label?: string }[]; centerLabel: string; size?: number; strokeWidth?: number })`
  - `WaveHeroCard({ avatarUrl?: string | null; avatarFallback: string; isOnline?: boolean; title: string; badgeText: string; metaLines: Array<{ label: string; value: string; tone?: "default" | "success" | "danger" | "accent" }>; rightLegend?: Array<{ label: string; value: number | string; dotColor: string }>; donut?: React.ReactNode; onAvatarClick?: () => void })`
  - `DualKpiRow({ left: { icon: LucideIcon; title: string; valueText: string; progressPercent?: number; footerLeft?: string; footerRight?: string; onClick?: () => void }; right: { icon: LucideIcon; primaryLabel: string; primaryValue: string; secondaryLabel: string; secondaryValue: string; dueLabel: string; dueValue: string; ctaLabel: string; onCtaClick: () => void } })`
  - `RemarkStrip({ left: { icon: LucideIcon; label: string; value?: string; onClick?: () => void }; right: { icon: LucideIcon; label: string; value?: string; onClick?: () => void } })`
  - `LauncherSectionCard({ title: string; icon: LucideIcon; actionLabel?: string; onActionClick?: () => void; items: Array<{ id: string; label: string; icon: LucideIcon; iconBgClass?: string; iconColorClass?: string; badgeCount?: number; onClick: () => void }> })`

- [ ] **Step 1: Write failing component render test `src/tests/appHubComponents.test.ts`**

Create `src/tests/appHubComponents.test.ts` using `react-dom/server` (`renderToStaticMarkup`) asserting:
1. `MiniDonutRing` with zero-value segments (`[{ value: 0, color: "#22c55e" }, { value: 0, color: "#ef4444" }]`) renders without `NaN` in HTML output and displays `centerLabel`.
2. `WaveHeroCard`, `DualKpiRow`, `RemarkStrip`, and `LauncherSectionCard` render expected text, `Pay` CTA button, and 4-column launcher grid classes (`grid-cols-4`).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx src/tests/appHubComponents.test.ts`
Expected: FAIL (`Cannot find module '../components/hub'`).

- [ ] **Step 3: Implement `src/components/hub/*` primitives and `index.ts`**

Implement clean, lightweight Tailwind + inline SVG components matching the reference screenshot:
- `MiniDonutRing.tsx`: SVG `<circle>` segments (`strokeDasharray` / `strokeDashoffset`), guarding `total <= 0` with a neutral `#e2e8f0` ring.
- `WaveHeroCard.tsx`: White `rounded-2xl` card with decorative bottom SVG soft-blue wave (`pointer-events-none`), left circular avatar + status dot + royal-blue pill badge + meta lines, right legend + donut slot.
- `DualKpiRow.tsx`: `grid grid-cols-2 gap-3` keeping both cards side-by-side cleanly from `360px` upward, pale-blue left progress KPI and pale-green right summary + rounded green CTA pill.
- `RemarkStrip.tsx`: `grid grid-cols-2 divide-x divide-slate-100 bg-white rounded-xl border border-slate-100 shadow-sm`.
- `LauncherSectionCard.tsx`: Header with `View More >` action + `grid grid-cols-4 gap-2.5` icon tiles with pastel tinted icon badges and `11px`–`12px` centered labels.

- [ ] **Step 4: Run test and verify it passes**

Run: `npx tsx src/tests/appHubComponents.test.ts`
Expected: PASS (`All App-Hub component tests passed`).

---

### Task 2: Mobile-First Topbar, Sticky Bottom Nav & Shell (`Topbar.tsx`, `MobileBottomNav.tsx`, `AppShell.tsx`, `index.css`)

**Files:**
- Create: `src/components/layout/MobileBottomNav.tsx`
- Modify: `src/components/layout/Topbar.tsx:1-136`
- Modify: `src/components/layout/AppShell.tsx:1-105`
- Modify: `src/index.css`
- Test: `src/tests/mobileShellNav.test.ts`

**Interfaces:**
- Consumes: `UserRole` from `src/types`, `NotificationDrawer` from `src/components/layout/NotificationDrawer`
- Produces:
  - `getMobileNavItemsForRole(role: UserRole): Array<{ id: string; label: string; path: string; icon: LucideIcon }>` exported from `MobileBottomNav.tsx`
  - `window` custom event `"pc:refresh"` dispatched by `Topbar.tsx` Refresh button

- [ ] **Step 1: Write failing RBAC & Topbar shell test `src/tests/mobileShellNav.test.ts`**

Assert `getMobileNavItemsForRole`:
- `"student"` contains `/portal`, `/diary`, `/timetable` and never `/fees` or `/finance`.
- `"admin"` / `"owner"` contains `/dashboard`, `/attendance`, `/students`, `/reports` and never `/fees` or `/finance`.
- `"accountant"` contains `/finance`, `/fees`, `/finance/expenses`, `/reports`.
- `"teacher"` contains `/dashboard`, `/attendance`, `/diary`, `/academics`.
- Also render `MobileBottomNav` and `Topbar` via `renderToStaticMarkup` (inside `MemoryRouter` if needed, or export pure helper/nav rendering) and assert circular `Settings` & `Refresh` buttons exist.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx src/tests/mobileShellNav.test.ts`
Expected: FAIL (`Cannot find module '../components/layout/MobileBottomNav'`).

- [ ] **Step 3: Implement `MobileBottomNav.tsx` and update `Topbar.tsx`, `AppShell.tsx`, `index.css`**

- `MobileBottomNav.tsx`: Fixed bottom bar (`md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200`), 4 role tabs + `Menu` button calling `onOpenMenu()`.
- `Topbar.tsx`: Clean white header with Institute logo mark + Drawer toggle + Institute/Page title on left, circular outlined `Bell` (unread badge), `Settings` (`/settings` link), and `Refresh` button (`window.dispatchEvent(new CustomEvent("pc:refresh"))`) on right; preserve desktop date & role pill on `sm:`/`lg:`.
- `AppShell.tsx` & `index.css`: Mount `<MobileBottomNav />` wired to `setMobileNavOpen(true)` and add `pb-24 md:pb-6` bottom clearance on `.page-content`.

- [ ] **Step 4: Run test and build check**

Run: `npx tsx src/tests/mobileShellNav.test.ts; npm run build`
Expected: PASS & clean TypeScript/Vite build.

---

### Task 3: Student & Parent App-Hub Redesign (`src/pages/Portal.tsx`)

**Files:**
- Modify: `src/pages/Portal.tsx:430-800` (and add `"pc:refresh"` listener + Fee Due/Instructions Modal)
- Test: `src/tests/portalHub.test.ts` (or extend `appHubComponents.test.ts`)

**Interfaces:**
- Consumes: `WaveHeroCard`, `MiniDonutRing`, `DualKpiRow`, `RemarkStrip`, `LauncherSectionCard` from `../components/hub`, `settingsService` from `../services/settingsService`

- [ ] **Step 1: Write failing verification test `src/tests/portalHub.test.ts`**

Test pure helper `buildPortalFeeInstructions({ totalDue: number; institutePhone?: string | null; instituteName: string })` verifying positive due returns pending amount + instruction copy and zero due returns settled confirmation without throwing.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx src/tests/portalHub.test.ts`
Expected: FAIL (`Cannot find module` / missing export).

- [ ] **Step 3: Redesign `Portal.tsx` App-Hub home and sub-view navigation**

- Add `buildPortalFeeInstructions` helper (either in `Portal.tsx` or `src/utils/portalHubHelpers.ts` so node test imports cleanly without pulling browser-only Supabase env issues).
- On `activeTab === "overview"`:
  1. Top student switcher pill strip (active student avatar + name with emerald ring, structured cleanly for future `parent_students` sibling pills).
  2. `WaveHeroCard`: Circular student photo (or upload trigger), online status dot, `displayName`, batch pill, Admission ID, today/latest attendance status, plus Monthly `MiniDonutRing` (`P: attended` / `Ab: absent` + current short month label).
  3. `DualKpiRow`: Left card `Attendance` % + progress bar (`This Month`), Right card `Total Fee` / `T. Paid` / `Total due` + green **`Pay`** button opening the Fee Due & Payment Instructions Modal (with institute phone/UPI note from `settingsService.getInstituteSettings()` and direct receipt button).
  4. `RemarkStrip`: `Document Remark` (`studentDocs.length` docs) & `General/Fee Remark` (`announcements.length` notices) jumping cleanly to `documents` / `/announcements`.
  5. Three `LauncherSectionCard` sections (`Academics`, `Fees & Payments`, `Exam & Result`) with `View More >` and 4-column tiles triggering `startTransition(() => setActiveTab(...))` or navigating to `/diary` / `/announcements`.
- On any `activeTab !== "overview"`: render a sleek sticky `<- Back to Portal Home` bar above the existing tab content (preserving all 10+ student features intact).
- Subscribe to `"pc:refresh"` window event to reload student portal data seamlessly.

- [ ] **Step 4: Run test and build check**

Run: `npx tsx src/tests/portalHub.test.ts; npm run build`
Expected: PASS & clean build.

---

### Task 4: Staff Overview App-Hub Redesign (`src/pages/Dashboard.tsx`)

**Files:**
- Modify: `src/pages/Dashboard.tsx:25-600`

**Interfaces:**
- Consumes: `WaveHeroCard`, `MiniDonutRing`, `DualKpiRow`, `RemarkStrip`, `LauncherSectionCard` from `../components/hub`

- [ ] **Step 1: Upgrade `Dashboard.tsx` period state & App-Hub layout**

- Convert `selectedPeriod` into React state (`"today" | "week" | "month"`) wired to `useEffect` + `"pc:refresh"` listener so switching top pills (`Today`, `This Week`, `This Month`) updates period-scoped attendance & diary via `getPeriodInfo()`, while `feesService.getFeeSummary()` remains all-time.
- Replace the dark hero banner with:
  1. Top period switcher pills (`Today`, `This Week`, `This Month`).
  2. `WaveHeroCard`: Institute summary (`Pradeep Classes`), active role pill, active students & batches count, and Today/Period Attendance `MiniDonutRing` (`Present` vs `Absent`).
  3. `DualKpiRow`: Left card `Attendance Rate %` + progress bar, Right card `Fee Collected` / `Pending Dues` + green **`Roll Call`** CTA (`/attendance`) for all staff roles (preserving strict RBAC).
  4. `RemarkStrip`: `Defaulters (<75%)` count + `Today's Diary Logs` count.
  5. Role-filtered `LauncherSectionCard` hubs (`Daily Operations`, `Academics & Messaging`, plus `Reports & Admin` for `owner`/`admin`/`super_admin` linking strictly to `/reports`, `/timetable`, `/teachers`, `/settings` — never `/fees` or `/finance`).
  6. Keep Defaulters & Today's Diary detail cards right below.

- [ ] **Step 2: Run build and existing operations tests**

Run: `npm run build; npm run test:operations; npm run test:auth`
Expected: PASS with zero TypeScript errors.

---

### Task 5: Finance App-Hub Header (`src/pages/FinanceDashboard.tsx`) & Full Localhost Verification

**Files:**
- Modify: `src/pages/FinanceDashboard.tsx:1-420` (add `DualKpiRow`, `LauncherSectionCard`, `"pc:refresh"` listener)

**Interfaces:**
- Consumes: `DualKpiRow`, `LauncherSectionCard` from `../components/hub`

- [ ] **Step 1: Upgrade `FinanceDashboard.tsx` mobile-first App-Hub header**

- Add `"pc:refresh"` listener calling `loadData()`.
- Above the active `startTransition` panel (`overview`, `cash_profit`, `sales_leads`, `stock_ops`, `ledger`, `expenses`), render:
  1. Compact `DualKpiRow`: Left card (`Fee Collection Progress %` = collected / billed), Right card (`Collected` / `Expenses` / `Pending Dues` + green **`Collect Fee`** CTA opening `CollectFeeModal`).
  2. Two 4-column `LauncherSectionCard` hubs (`Quick Actions`: `Collect Fee`, `Add Income`, `Add Expense`, `Fee Ledger` -> `/fees`; `Ledgers & Ops`: `Cash & Profit`, `Sales & Leads`, `Stock Ops`, `Payroll` -> `/finance/payroll`) replacing crowded top button rows on mobile while keeping `startTransition` tab switching fast.

- [ ] **Step 2: Run full build and test suite**

Run: `npm run build; npx tsx src/tests/appHubComponents.test.ts; npx tsx src/tests/mobileShellNav.test.ts; npx tsx src/tests/portalHub.test.ts; npm run test:operations; npm run test:auth`
Expected: All builds and tests PASS.

- [ ] **Step 3: Start localhost dev server & inspect mobile/desktop UI (`NO git commit`)**

Run `npm run dev` (`http://localhost:3000`) and verify mobile (`390x844`) & desktop (`1280x800`) rendering across roles before reporting back to the user.
