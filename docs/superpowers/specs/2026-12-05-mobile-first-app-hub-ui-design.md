# Mobile-First App-Hub UI Redesign — Design Specification

**Date:** 2026-12-05
**Repository:** `pradeep-classes-management`
**Status:** Draft (Pending Builder Check & User Approval — **No `git commit` until localhost verification is complete**)

---

## 1. Intent & Why

Transform **Pradeep Classes CMS** from a desktop-first dark-banner/tab-heavy interface into a **clean, fast, friendly, mobile-first "App-Hub" UI** inspired by modern student/parent & coaching mobile apps, across **all user roles** (`student`, `teacher`, `admin`, `owner`, `accountant`, `super_admin`).

Today:
- [Portal.tsx](src/pages/Portal.tsx) opens with a heavy dark-navy rectangular banner and an 11-item horizontally scrolling tab bar.
- [Dashboard.tsx](src/pages/Dashboard.tsx) and [FinanceDashboard.tsx](src/pages/FinanceDashboard.tsx) present dense desktop grids and multi-row action bars.
- [Topbar.tsx](src/components/layout/Topbar.tsx) and [AppShell.tsx](src/components/layout/AppShell.tsx) lack quick mobile circular actions (Settings, Refresh) and a sticky mobile bottom navigation bar.

The redesign brings a unified light elevated-card visual language: circular profile/brand header controls, context switcher pills, white wave-accent hero cards with inline SVG attendance/collection donuts, compact dual KPI cards with high-contrast CTAs (`Pay`, `Roll Call`, `Collect`), sleek remark strips, and categorized 4-column icon-grid launchers.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Unified App-Hub Shell (`AppShell`, `Topbar`, `MobileBottomNav`)**:
   - Clean light topbar (`bg-white/95 border-b border-slate-200`) with Institute Logo + Menu Toggle + Institute/Page Title on the left, and circular outlined icon buttons on the right: **Notification Bell** (with unread dot/badge), **Settings** (`/settings`), and **Refresh** (triggers route data reload / soft re-fetch). Desktop viewports (`> 768px`) retain the collapsible sidebar ([Sidebar.tsx](src/components/layout/Sidebar.tsx)) and date/role badge cleanly.
   - Sticky **Mobile Bottom Navigation Bar** (`<= 768px`, hidden on `md:` and up) with 4–5 role-appropriate primary tabs (`Home`, role primary ops like `Attendance`/`Classes`, `Fees`/`Pay`, `Academics`/`Diary`, and `More` to open the full navigation drawer).
2. **White Wave Hero Card + Inline SVG Donut (`WaveHeroCard`, `MiniDonutRing`)**:
   - Elevated white card (`rounded-2xl shadow-sm border border-slate-100`) with a subtle layered soft-blue SVG wave footer.
   - Left column: Circular avatar/logo with status indicator dot, full name / institute title, primary royal-blue pill badge (Batch/Class or Active Role), compact metadata lines (`Admission ID`, today's `Attend: P / Ab / Not Marked` or active batch count).
   - Right column: Compact legend (`P: X`, `Ab: Y` or `Paid / Due`) + crisp lightweight inline SVG donut ring with center label (e.g., current month `Dec` or `%`).
3. **Dual Compact KPI Row (`DualKpiRow`)**:
   - Two equal cards side by side (`grid-cols-2 gap-3` even on narrow `360px` mobile screens):
     - **Left KPI**: Pale-blue icon badge + metric title + percentage/value + thin progress bar + period delta footer (`This Month`, `↑ X%`).
     - **Right KPI**: Pale-green icon badge + two summary figures (`Total Fee` / `T. Paid`, or `Today` / `Target`) + bottom due/alert readout + bold green rounded-full **`Pay`** / **`Collect`** / **`Roll Call`** CTA button.
4. **Compact Remark / Alert Strip (`RemarkStrip`)**:
   - Single sleek 2-column horizontal white card below KPIs showing key remarks/alerts (`Document Remark` / `General/Fee Remark` on Student Portal; `Defaulters <75%` / `Pending Enquiries` on Staff Dashboard). Clicking opens the corresponding detail drawer/section.
5. **Categorized 4-Column Icon-Grid Launchers (`LauncherSectionCard`)**:
   - Replaces cramped horizontal tab strips on `/portal` and heavy button walls on `/dashboard` & `/finance`.
   - Each section card has a crisp icon + title + `View More >` action on top, followed by a `grid-cols-4` (4-column on mobile and desktop inside centered app container, or responsive `grid-cols-4 sm:grid-cols-4`) icon tile grid with subtle tinted rounded-xl icon containers and centered 11–12px labels:
     - **Student Portal (`/portal`)**:
       - *Academics* (`View More >` -> `/diary`): `Homework` (inline tab), `Syllabus` (navigates to `/diary`), `Study Material` (inline tab), `Doubt Desk` (inline tab), plus `Timetable` (inline tab or `/timetable`).
       - *Fees & Payments* (`View More >` -> inline `fees` view): `Fee Ledger` (inline `fees` tab), `Fee Receipt` (opens latest `PrintableReceiptModal` or `fees` tab), `Pay Dues` (opens instant **Fee Due & Payment Instructions Modal** showing exact pending balance, institute UPI/contact details from `settingsService`, and quick link to receipts — no external payment gateway checkout in this UI phase), `Announcements` (navigates to `/announcements`).
       - *Exam & Result* (`View More >` -> inline `exams` view): `Exams & Marks` (inline `exams` tab), `Certificates` (inline `certificates` tab), `Badges & Streaks` (inline `gamification` tab), `Document Vault` (inline `documents` tab).
       - Clicking any inline tile opens that focused sub-view cleanly with a sticky `<- Back to Hub` header bar (zero heavy re-renders, wrapped in `startTransition`).
     - **Admin / Owner / Teacher (`/dashboard`)** *(Strictly preserving existing RBAC from `Sidebar.tsx` & `AppRoutes.tsx` — no widening of `/finance` or `/fees` routes)*:
       - *Daily Operations*: `Roll Call` (`/attendance`), `Students` (`/students`), `Enquiries` (`/enquiries`, Admin/Owner), `Batches` (`/batches`).
       - *Academics & Messaging*: `Exams & Marks` (`/academics`), `Class Diary` (`/diary`), `Materials` (`/materials`), `Announcements` (`/announcements`).
       - *Reports & Admin* (Owner/Admin only): `Reports` (`/reports`), `Timetable` (`/timetable`), `Teachers` (`/teachers`), `Settings` (`/settings`).
       - Note on KPI CTA & Period Switcher: `selectedPeriod` (`Today` / `This Week` / `This Month`) becomes React state wired to `Dashboard.tsx`'s existing `getPeriodInfo()` for attendance & diary, while the Fee Summary KPI stays all-time (`feesService.getFeeSummary()`) with `Roll Call` (`/attendance`) or `Reports` (`/reports`) as the green CTA for Owner/Admin (preserving accountant-only `/fees` RBAC).
     - **Finance / Accountant (`/finance`)**:
       - *Quick Actions*: `Collect Fee` (opens `CollectFeeModal`), `Add Income` (opens `IncomeModal`), `Add Expense` (opens `ExpenseModal`), `Fee Ledger` (`/fees`).
       - *Ledgers & Ops*: `Cash & Profit` (panel), `Sales & Leads` (panel), `Stock Ops` (panel), `Payroll` (`/finance/payroll`).
     - **Super Admin (`/platform`)**: Inherits the updated `AppShell`, `Topbar`, and `MobileBottomNav` wrapper automatically without rebuilding `PlatformAdmin.tsx` internals in this pass.
6. **Context Switcher Pills**:
   - Horizontal scrollable pill strip at the very top of the home view:
     - On **Student Portal (`/portal`)**: Active student pill (`Avatar + Name` with green border ring); structured so future multi-ward `parent_students` linkages render sibling pills side-by-side seamlessly without UI changes.
     - On **Staff Dashboard (`/dashboard`)**: Period/view filter pills (`Today`, `This Week`, `This Month`) matching the same pill aesthetic.
7. **Responsive Inner Pages & Safe Localhost Workflow**:
   - Ensure existing inner pages (`/students`, `/fees`, `/attendance`, `/enquiries`, `/academics`, `/settings`) remain cleanly usable on mobile (bottom padding clearance for `MobileBottomNav`, no horizontal overflow).
   - **No `git commit` or `git push`** during implementation until tested on `localhost` and approved by the user.

### Non-Goals
- No database migrations, RLS schema changes, or backend RPC rewrites in this phase (reuses existing services: `attendanceService`, `feesService`, `academicsService`, `materialsService`, `diaryService`, `financeService`, `notificationService`).
- No removal of any existing modal, report, or workflow (all 11 Portal sections, Finance sub-panels, and Staff widgets remain 100% accessible).
- No new third-party UI/chart npm packages (pure Tailwind + `lucide-react` + inline SVG).

### Anti-Goals
- Do not break existing `fixed inset-0` modal/drawer blur overlays (`Modal.tsx`, `StudentDetailDrawer.tsx`).
- Do not leave horizontal page overflow on `360px`–`430px` mobile screens.
- Do not block tab/section transitions with synchronous slow renders (preserve `startTransition` and lightweight SVG rendering).

---

## 3. Approaches Considered

1. **Approach A — Unified App-Hub Shell + Role Launchers *(Chosen)***: Upgrade shared `AppShell`/`Topbar` + add `MobileBottomNav` + rebuild `Portal`, `Dashboard`, and `FinanceDashboard` using reusable `hub/` primitives (`WaveHeroCard`, `MiniDonutRing`, `DualKpiRow`, `RemarkStrip`, `LauncherSectionCard`). Gives one consistent modern codebase across every role.
2. **Approach B — Mobile-Only Overlay Home**: Leave desktop unchanged and mount separate `<MobileAppHome />` below `768px`. Rejected because it duplicates UI maintenance for every future feature.
3. **Approach C — Phased Portal-First Redesign**: Restyle `/portal` first while leaving `AppShell`/staff dashboards in the old style. Rejected because the user requested all roles be unified in this mobile-first style together.

---

## 4. Architecture & File Map

### New Reusable Components
- `src/components/layout/MobileBottomNav.tsx` — Role-aware sticky mobile bottom navigation (`md:hidden`), plus `"More"` button opening the existing `Sidebar` slide-over drawer.
- `src/components/hub/MiniDonutRing.tsx` — Lightweight pure-SVG two-segment (or multi-segment) donut chart with center label (e.g., `Dec`, `84%`) and zero external dependencies.
- `src/components/hub/WaveHeroCard.tsx` — Elevated white student/institute hero card with soft-blue bottom SVG wave, avatar/logo slot, status pill, metadata lines, and right-aligned donut + legend.
- `src/components/hub/DualKpiRow.tsx` — Two-column compact KPI summary cards (`grid-cols-2 gap-3`) supporting progress bar mode and summary + green pill CTA button mode.
- `src/components/hub/RemarkStrip.tsx` — Sleek 2-column horizontal notice/remark strip.
- `src/components/hub/LauncherSectionCard.tsx` — White rounded section card with `View More >` header and 4-column icon tile grid.

### Modified Existing Files
- `src/components/layout/Topbar.tsx` — Mobile-first clean app header (`Logo`, `Drawer Toggle`, `Title`, circular `Bell`, `Settings`, `Refresh` buttons; preserve desktop breadcrumb & date cleanly).
- `src/components/layout/AppShell.tsx` — Integrate `MobileBottomNav`, wire `onRefresh` event (or custom refresh callback / event dispatch), and add `pb-20 md:pb-6` bottom clearance.
- `src/index.css` — Mobile typography refinements, `.pb-safe` bottom padding utilities, and clean card elevation tokens without breaking modal/drawer blur rules.
- `src/pages/Portal.tsx` — Hub home view matching the reference screenshot (switcher pill, `WaveHeroCard`, `DualKpiRow` with `Pay` CTA opening fees/receipt modal, `RemarkStrip`, 3 categorized `LauncherSectionCard` hubs) + fast `startTransition` drill-down into all 10+ existing sub-views (`homework`, `attendance`, `exams`, `fees`, `materials`, `timetable`, `gamification`, `certificates`, `documents`, `doubts`, plus `syllabus` via `diaryService`/sessions) with a sticky `<- Back` header.
- `src/pages/Dashboard.tsx` — Unified App-Hub layout for `admin`, `owner`, `teacher`, `super_admin`: period pill switcher, `WaveHeroCard` with Today's Attendance Donut, `DualKpiRow` (Attendance % + Fee/Pending Summary with `Roll Call` / `Collect` CTA), `RemarkStrip` (Defaulters + Pending Enquiries/Diary), role-filtered `LauncherSectionCard` hubs, followed by Defaulters & Today's Diary cards.
- `src/pages/FinanceDashboard.tsx` — Clean App-Hub top header (`WaveHeroCard` or compact `DualKpiRow` + 4-column `LauncherSectionCard` replacing crowded button cluster) wrapping the existing `startTransition` sub-panels (`overview`, `cash_profit`, `sales_leads`, `stock_ops`, `ledger`, `expenses`).

### Calls & Clarifications Resolved
- **RBAC Preserved (No Finance Route Widening):** `/finance`, `/fees`, `/finance/expenses`, and `/finance/payroll` stay strictly `accountant`-only per `AppRoutes.tsx` and `Sidebar.tsx`. Owner/Admin hubs on `/dashboard` link to `Reports`, `Enquiries`, `Students`, `Teachers`, and `Settings`.
- **Student `Pay` CTA (UI-Only Scope):** Opens a clean **Fee Due & Payment Instructions Modal** (pending balance + institute contact/payment instructions + receipt access) rather than integrating a live payment gateway in this pass.
- **Dashboard Period Switcher:** `Today` / `This Week` / `This Month` filters attendance & diary via existing `getPeriodInfo()`, while fee totals remain all-time (`feesService.getFeeSummary()`).
- **Student Sub-Views vs Routes:** `Syllabus` navigates to existing `/diary` (`ClassDiary.tsx`); `Homework`, `Study Material`, `Doubt Desk`, `Timetable`, `Exams`, `Certificates`, `Badges`, `Documents`, and `Fees` use fast inline `Portal.tsx` sub-views with `<- Back to Hub`.
- **Platform Admin (`/platform`):** Receives the shared `AppShell`, `Topbar`, and `MobileBottomNav` shell upgrade without altering `PlatformAdmin.tsx` internals.
- Exact Tailwind color tokens for each launcher tile's pastel icon background (keep harmonious blue/indigo/emerald/amber/purple accents matching existing `#16466f` / `#102f50` brand palette).
- Exact mapping of "Refresh" circular topbar button (e.g. dispatching a `window` `"pc:refresh"` event listened to by active dashboards, falling back to soft state reload without full browser hard-refresh).
- Handling empty/zero-data states gracefully on Donut Ring (`0` sessions -> neutral slate ring with `0%` / `No Data`).

---

## 5. Verification Plan (Localhost First — Before Any Commit)

1. Run `npm run build` and `npm run test` to verify zero TypeScript, bundle, or unit test regressions.
2. Start local dev server (`npm run dev`) and inspect in browser across:
   - **Mobile viewport (`390x844`)** for Student (`/portal`), Admin (`/dashboard`), Teacher (`/dashboard`), and Accountant (`/finance`) — verifying bottom nav clearance, 2-column KPI row legibility, 4-column icon grid alignment, zero horizontal overflow, and sub-view Back navigation.
   - **Desktop viewport (`1280x800`)** — verifying sidebar collapse, clean grid proportions, and modal backdrop blur integrity.
3. Present localhost preview for user review **before** running any `git commit`.
