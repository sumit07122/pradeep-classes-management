# Pradeep Classes Management ERP — Complete Customer Handover & User Manual

**Client Organization:** Pradeep Classes (Main Campus, Mathura)  
**Campus Address:** Narsi Vihar, Transport Nagar, Sonkh Road, Mathura, Uttar Pradesh – 281001  
**Official Helpline:** +91 81261 80408 | **Email:** pradeepclasses.in@gmail.com  
**Academic Session:** 2026–2027  
**Document Package:** Master Client Handover Packet (4-in-1 Official Documentation)

---

## Package Contents (Documents Included for Client Handover)

1. **Document 1: Official System Handover Certificate & Role Login Guide**
2. **Document 2: Complete Role-by-Role User Manual (Owner, Admin, Finance, Faculty, Student & Parent)**
3. **Document 3: Day-1 Go-Live & Campus Onboarding Checklist**
4. **Document 4: Financial Security, Data Privacy & Support SOP**

---

# DOCUMENT 1: Official System Handover Certificate & Role Login Guide

## 1.1 System Overview
The **Pradeep Classes Management ERP & Portal** is a mobile-first, Progressive Web Application (PWA) and desktop ERP engineered specifically for Pradeep Classes. It unifies:
- **Public Marketing Website & Online Admission Enquiry Funnel** (`/`)
- **Executive & Campus Administration Command Center** (`/dashboard`)
- **Dedicated Finance, Cash Counter, Fee Billing & Payroll Suite** (`/finance`)
- **Faculty Academic Workspace (Attendance, Diary, Exams, Notes, Doubts)** (`/dashboard`, `/attendance`, `/diary`, `/academics`, `/materials`)
- **Student & Parent Transparency Portal** (`/portal`)

## 1.2 Official Role Sign-In Guide (`/login`)
All campus users sign in through a single unified login page (`/login`). The system automatically detects the user's role and routes them to their dedicated workspace.

| Campus Role | Login Username / ID Format | Default Landing Workspace | How Credentials Are Managed |
| :--- | :--- | :--- | :--- |
| **Institute Owner / Director** | `admin` (or `admin@pradeepclasses.in`) | Executive Overview Hub (`/dashboard`) | Managed in **Settings → My Profile & Security** |
| **Campus Administrator** | Assigned Admin Email / Username | Campus Admin Dashboard (`/dashboard`) | Provisioned by Owner in **Settings → User Accounts & Logins** |
| **Finance & Accounts Officer** | `finance@pradeepclasses.in` (or `finance`) | Finance & P&L Command Center (`/finance`) | Provisioned by Owner in **Settings → User Accounts & Logins** |
| **Subject Faculty / Teacher** | Teacher Name or Handle (e.g. `Avinash Sir` or `avinash.sir@faculty.pradeepclasses.in`) | Faculty Workspace (`/dashboard`) | Auto-linked in **Settings → User Accounts & Logins** |
| **Enrolled Student & Parent** | Admission No. (e.g. `PC001` or `PC-2026-0001`) | Student & Parent Portal (`/portal`) | Auto-generated upon admission & shared via 1-click WhatsApp |

> **Remember login ID:** Every user can tick **"Remember login ID"** on the sign-in screen so their device remembers their login identifier for faster sign-in without ever storing plaintext passwords in browser storage.

---

# DOCUMENT 2: Complete Role-by-Role User Manual

## 2.1 Institute Owner & Campus Administrator Manual

### A. Dashboard Actions & Governance Settings (`/dashboard`)
1. **Top KPIs & Live Rings:** View active student count, batch occupancy, today's attendance check-in ratio, and month-to-date fee collections vs. pending dues.
2. **Admin Settings Desk (Inline on Dashboard):**
   - Click **Admin Settings** at the top-right of the dashboard.
   - Configure **Defaulter Attendance Threshold (%)** (default `75%`), **Active Academic Session** (`2026-2027`), **Admission Number Prefix** (`PC-2026-`), **Auto-Queue Absent WhatsApp Alerts**, and **Lock Student Self-Profile Edits**.
   - Click **Save Governance Settings**.
3. **1-Click WhatsApp Defaulter Alerts:**
   - In the **Attendance Defaulters** card, click **WhatsApp Alert All** to open the pre-filled parent notification dispatcher.

### B. Student Admissions, Deduplication & Walk-In Enquiries (`/enquiries` & `/students`)
1. **Walk-In / Website Enquiries (`/enquiries`):**
   - Log new walk-in or phone leads, schedule demo classes, record follow-up notes, and click **Admit** on any lead to open the pre-filled Admission form and mark the enquiry as enrolled in one step.
2. **Admitting & Managing Students (`/students`):**
   - Click **Admit New Student**.
   - Live duplicate warnings highlight matching name + mobile or admission IDs before saving.
   - Enter student name, class/course, assigned batch, guardian name, and parent WhatsApp mobile number.
   - Optionally configure a custom fee package or scholarship discount and provision a portal account during admission.
   - Upon saving, the system generates an official sequential Admission ID (`PC-2026-XXXX`).
   - Use **Check Duplicates / Remove Duplicates** to inspect duplicate groups and archive or remove redundant entries safely.
3. **Batch Transfers & Lifecycle Status:**
   - Transfer a student between batches with full capacity checks and an immutable transfer history log.

### C. User Account Provisioning, Role Switch & WhatsApp Credential Sharing (`/settings/users`)
1. Open **Menu -> User Accounts & Logins** (or **Settings -> User Accounts & Logins**).
2. Click **Create New User**:
   - Choose the role (**Student**, **Teacher**, **Accountant**, **Admin**, or **Owner**).
   - Link directly to an enrolled student or faculty profile—name, phone, and login ID auto-populate.
3. Click **Create User** and then click **Send via WhatsApp** in the credentials popup to send the login URL, User ID, and password directly to the student's or teacher's WhatsApp.
4. To reset any forgotten password, click **Reset** on that user's row and share the new password over WhatsApp.

---

## 2.2 Finance & Accounts Officer Manual (`/finance`)

### A. Finance Command Header & Counter Settings (`/finance`)
1. **Finance Settings Desk:**
   - Click **Finance Settings** in the top command bar.
   - Configure **Receipt Series Prefix** (`PC-REC-2026-`), **Default Counter Payment Mode** (`UPI`, `Cash`, or `Bank Transfer`), **Official Campus UPI Handle** (`pradeepclasses@upi`), **Daily Cash Drawer Opening Float (₹)**, **Overdue Late Fine (₹/day)**, and **Auto-Prompt Receipt on WhatsApp**.
2. **Quick Financial Actions Bar & 12-Tile Launcher:**
   - **Collect Fee:** Record full or partial installment payments against a student's fee invoice and print an official receipt (`REC-YYYY-XXXX`).
   - **Issue Fee (Single) & Batch Billing (Bulk):** Generate fee invoices for an individual student or an entire batch at once.
   - **Fee Plans:** Create standardized course fee templates and installment schedules.
   - **Add Income / Add Expense:** Log non-tuition income (admission forms, study kits) and campus expenses (rent, electricity, printing) with voucher attachments.
   - **Past / Historical Fee:** Backfill prior offline receipts into the digital ledger.
   - **Due Reminders (WhatsApp):** Dispatch automated payment reminders with exact due amounts to parents.

### B. Dedicated Finance Sub-Ledgers
- **Cash & Profit Desk (`/finance/cash-profit`):** Reconcile daily physical cash in drawer vs. UPI/Bank collections and net operating profit.
- **Sales & Leads CRM (`/finance/sales-leads`):** Track admission conversion value and counseling pipeline revenue.
- **Stock & Campus Ops (`/finance/stock-ops`):** Track study material kits, uniform/ID card stock, and campus maintenance items with atomic inventory & ledger rollback safety.
- **Teacher Payroll (`/finance/payroll`):** Configure monthly faculty salaries, allowances, and deductions, and record salary disbursements.
- **Centralized Export Hub (`/reports`):** Export P&L statements, Fee Ledgers, Expense Registers, and Defaulter lists to formula-safe CSV/Excel.

---

## 2.3 Subject Faculty & Teacher Manual

### A. Faculty Dashboard & Preferences (`/dashboard`)
1. Click **Faculty Settings** on the dashboard to set:
   - **Default Roll-Call Marking** (`Mark All Present` or `Mark All Absent` by default)
   - **Default Homework Due Window (Days)**
   - **Default Weekly Test Max Marks**
   - **Auto-Sync Class Diary to Parent Portal**
2. View today's assigned lecture slots, room numbers, and active batches.

### B. Daily Classroom Workflow
1. **Mark Roll Call (`/attendance`):**
   - Select your batch and date -> tap any student who is Absent, Late, or on Leave -> click **Submit Batch Attendance**.
2. **Log Class Diary & Syllabus Progress (`/diary`):**
   - Record the chapter and topic taught in today's lecture so parents and students can track daily syllabus completion.
3. **Assign Homework (`/materials/homework`) & Upload Notes (`/materials`):**
   - Post daily homework assignments with due dates and upload chapter PDFs, formula sheets, and PYQs.
4. **Resolve Student Doubts (`/materials/doubts`):**
   - View subject questions submitted by students and post faculty explanations.
5. **Exams & Auto-Graded Marks (`/academics`):**
   - Create weekly/chapter tests, enter student marks, and publish results to automatically compute percentages, letter grades (`A+` to `F`), and batch ranks (`#1`, `#2`, etc.).

---

## 2.4 Student & Parent Portal Manual (`/portal`)

### A. Portal Home & Personal Preferences (`/portal`)
1. Sign in using the student's **Admission Number** (e.g. `PC-2026-0001`).
2. **Quick Top Actions:**
   - **ID Photo:** Upload or update the student's official ID card photo (until locked by administration after ID printing).
   - **Pay Fee:** View current fee balance, copy the official institute UPI ID (`pradeepclasses@upi` or configured handle), and tap **Pay via UPI** to open any installed UPI app directly with the balance pre-filled.
   - **Ask Doubt:** Submit a question directly to subject faculty.
   - **Portal Settings:** Configure **Default Portal Start View**, **Parent Attendance Check-In Alerts**, **Pending Homework Banner**, and **Weekly Test Score Alerts**.
3. **Dedicated Student Modules:**
   - **Homework (`/portal/homework`):** View pending assignments and submit answers online.
   - **Attendance (`/portal/attendance`):** Track monthly attendance percentage ring and daily check-in history.
   - **Exams & Report Cards (`/portal/exams`):** View published test marks, grades, and batch rank.
   - **Fees & Receipts (`/portal/fees`):** Download and print official digital fee receipts anytime.
   - **Study Notes (`/portal/materials`):** Download teacher-uploaded PDFs and practice papers.
   - **Badges & Certificates (`/portal/badges`, `/portal/certificates`):** View attendance streaks, merit points, and digital certificates.

---

# DOCUMENT 3: Day-1 Go-Live & Campus Onboarding Checklist

Use this checklist when handing over the platform to the Pradeep Classes administration team:

- [ ] **Step 1 — Owner Sign-In & Password Update:** Sign in at `/login`, open **Settings -> My Profile & Security**, and set the Owner's private production password.
- [ ] **Step 2 — Verify Role & Governance Settings:** On `/dashboard`, open **Admin Settings** and confirm the Academic Session (`2026-2027`), Admission Prefix (`PC-2026-`), and Attendance Threshold (`75%`).
- [ ] **Step 3 — Configure Finance Counter Settings:** On `/finance`, open **Finance Settings** and confirm the Receipt Prefix (`PC-REC-2026-`), Official Campus UPI ID, and opening cash drawer float.
- [ ] **Step 4 — Verify Batches & Class Timetables:** Open `/batches` and `/timetable` to confirm all active batches, classroom capacities, and weekly lecture slots.
- [ ] **Step 5 — Provision Staff Logins & WhatsApp Secrets:** Open **Settings -> User Accounts & Logins** (`/settings/users`), create accounts for the Finance Officer and Faculty members, and verify encrypted WhatsApp dispatch credentials in **Settings -> WhatsApp Integration**.
- [ ] **Step 6 — Install Mobile App (PWA):** On mobile or desktop browser, open `pradeepclasses.in` or `app.pradeepclasses.in/login` and tap **Install App** so staff and students have the 1-tap Pradeep Classes icon on their home screen.

---

# DOCUMENT 4: Financial Security, Data Privacy & Support SOP

1. **Append-Only Financial Ledger:** All fee payments recorded in `fee_payments` are protected by immutable database triggers. Payments cannot be silently deleted; any correction must use the audited **Reverse Payment** workflow with a mandatory reason.
2. **Strict Multi-Tenant Isolation & RBAC:** Row-Level Security (RLS) and dynamic `institute_id` enforcement isolate every institute tenant. Students can only view their own records; teachers manage assigned batches; finance and management access financial ledgers; Owner/Admin impersonation enforces matching `institute_id` and records audit logs.
3. **Atomic Brute-Force Lockout, Encrypted Tokens & Strict Origin Guard:** Login attempts use atomic PostgreSQL rate-limiting (`auth_record_failed_login`), WhatsApp API tokens are stored encrypted (`aesgcm:v2:`) in `whatsapp_secrets` with key rotation support, and Edge Functions validate exact `ALLOWED_ORIGIN` matches.
4. **Full Backup, Snapshot Restore & Audit Undo:** Owners and Admins can export full JSON snapshots, restore snapshots safely (creating an automatic pre-restore backup and rejecting cross-tenant files), undo audited deletions, and download sanitized CSV reports from `/reports`.

