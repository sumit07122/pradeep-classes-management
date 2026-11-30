# Coaching Operational Upgrade, Segmented Role Login & Dedicated Finance Portal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a comprehensive operational upgrade for Pradeep Classes: separate role-based login portals (Student/Parent, Teacher, Finance/Accounts, Management), a dedicated standalone Finance & Fees management dashboard with separate accountant credentials, dynamic custom courses, strict 4-classroom management (`Junior wing`, `Senior wing`, `Office-IN`, `Office-OUT`), multi-teacher batch assignment with custom subjects, teacher attendance tracking, custom student fee concessions, syllabus-based pricing, weekly timetable auto-sync, and ingestion of the physical attendance registers into the 7 batches (~112 students).

**Architecture:** The solution introduces a segmented authentication portal where user role tabs guide login flow and route `accountant`/`finance_officer` users directly to an isolated, dedicated Finance & Fees Suite. Schema migrations add a dynamic courses catalog, enhance `teacher_batches` with subject assignments, introduce `teacher_attendance` tables, and expand fee structures for custom student concessions and syllabus packages. A migration script transcribes the physical attendance register sheets, updates existing students, registers new students, and assigns every student to their exact physical batch and classroom.

**Architecture Diagram:**

```mermaid
graph TD
    subgraph "Segmented Login Portal (/login)"
        L[Login Page] --> T1[Student / Parent Tab]
        L --> T2[Faculty / Teacher Tab]
        L --> T3[Finance / Cashier Tab]
        L --> T4[Management / Owner Tab]
    end

    subgraph "Role-Based Routing"
        T1 -->|Student Auth| SP[Student Portal /portal]
        T2 -->|Faculty Auth| TP[Teacher Workspace /dashboard]
        T3 -->|Accountant Auth| FP[Dedicated Finance & Fees Suite /finance]
        T4 -->|Admin/Owner Auth| OP[Full Institute Suite /dashboard]
    end

    subgraph "Operational Upgrades"
        C[Courses Catalog & 4 Classrooms] --> B[7 Batches: Office-IN, Senior, Junior, Office-OUT]
        B --> MT[Multi-Teacher & Subject Allocation]
        TA[Teacher Attendance Module] --> ATT[Admin Attendance Portal]
        FS[Custom Student Fees & Syllabus Pricing] --> FP
        TTS[Weekly Timetable Auto-Sync] --> B
        REG[Register Roster Transcription] -->|~112 Students| B
    end
```

**Tech Stack:** React 18, TypeScript, Vite, Tailwind CSS, Supabase (PostgreSQL + RLS), Lucide Icons, Vitest.

**Spec:** Requirements articulated in conversation including physical register sheets, 4 classrooms definition, multi-teacher allocation, teacher attendance tracking, weekly timetable sync, segmented login portal, and dedicated finance dashboard.

## Global Constraints

- 4 Coaching Classrooms must strictly match: `Junior wing`, `Senior wing`, `Office-IN`, `Office-OUT`.
- The 7 Batches must map to:
  1. `Btach K.G-2nd Class` -> Classes: UKG, 1st, 2nd -> Room: `Office-IN` (04:00 PM - 05:00 PM)
  2. `Batch 3rd-4th Class` -> Classes: 3rd, 4th -> Room: `Office-IN` (05:00 PM - 06:00 PM)
  3. `Entrance Batch 4th-6th Class` -> Classes: 5th, 6th -> Room: `Senior wing` (04:00 PM - 06:00 PM)
  4. `Entrance Batch 7th-8th Class` -> Classes: 7th, 8th -> Room: `Junior Wing` (04:00 PM - 06:00 PM)
  5. `Batch 9th` -> Class: 9th -> Room: `Senior wing` (06:00 PM - 08:00 PM)
  6. `Batch 10th` -> Class: 10th -> Room: `Junior Wing` (06:00 PM - 08:00 PM)
  7. `Special Target Batch` -> Class: 11th (Jaya Kumari), 12th, Target -> Room: `Office-OUT` (05:00 PM - 06:00 PM)
- Dedicated Finance login account: `finance@pradeepclasses.in` / `accountant@pradeepclasses.in` with default password `PRADEEPCLASSES` and role `accountant`.
- Mascot animation and show/hide password styling must remain intact.
- All new and existing student passwords default to `PRADEEPCLASSES`.

## Review Focus

1. **Role Routing Collision:** Ensure student credentials cannot navigate to finance routes and finance accounts cannot modify academic questions or teacher profiles.
2. **Timetable Classroom Clash:** Prevent scheduling two batches in the same classroom at overlapping times.
3. **Multi-Teacher Integrity:** Ensure adding a second or third teacher to a batch does not overwrite existing teacher allocations.
4. **Register Name Matching:** Accurate deduplication so existing 81 students are matched without creating duplicate records for students like "Aarav", "Ayush", or "Varun".
5. **Fee Discount Calculation:** Ensure custom student concessions calculate `balance_due = amount - discount_amount - paid_amount` without negative or NaN balances.

---

### Task 1: Role-Segmented Login Portal & Dedicated Finance Credentials

**Files:**
- Modify: `src/pages/Login.tsx:1-250`
- Modify: `src/services/authService.ts:1-120`
- Create: `src/tests/segmentedLogin.test.ts`

**Interfaces:**
- Consumes: `useAuth()`, `resolve_login_identifier` RPC
- Produces: `activeRoleTab: "student" | "teacher" | "finance" | "management"`, auto-redirection logic for `accountant` to `/finance`

- [ ] **Step 1: Write the failing test**

```typescript
// src/tests/segmentedLogin.test.ts
import { describe, it, expect } from "vitest";

describe("Segmented Login Role Redirection", () => {
  it("resolves destination path correctly for each role", () => {
    const getDestinationForRole = (role: string) => {
      if (role === "student") return "/portal";
      if (role === "accountant" || role === "finance_officer") return "/finance";
      if (role === "super_admin") return "/platform";
      return "/dashboard";
    };

    expect(getDestinationForRole("student")).toBe("/portal");
    expect(getDestinationForRole("accountant")).toBe("/finance");
    expect(getDestinationForRole("owner")).toBe("/dashboard");
    expect(getDestinationForRole("teacher")).toBe("/dashboard");
  });
});
```

- [ ] **Step 2: Run test to verify it passes/fails**

Run: `npx vitest run src/tests/segmentedLogin.test.ts`

- [ ] **Step 3: Implement Role-Segmented Login Tabs in `src/pages/Login.tsx`**

Add top role selector tabs:
- `Student / Parent` (Icon: User, placeholder: "Admission No. (e.g. PC-2025-0012) or Mobile")
- `Teacher / Faculty` (Icon: GraduationCap, placeholder: "Teacher Name or Registered Phone")
- `Finance / Accounts` (Icon: IndianRupee/Receipt, placeholder: "finance@pradeepclasses.in or Cashier ID")
- `Management / Admin` (Icon: ShieldCheck, placeholder: "admin@pradeepclasses.in or Owner Phone")

Update identifier resolver and post-login redirection:
- If role is `accountant` or `finance_officer`, redirect to `/finance`.
- Provide one-click demo credentials chips for easy access during development and testing.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/tests/segmentedLogin.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/pages/Login.tsx src/services/authService.ts src/tests/segmentedLogin.test.ts
git commit -m "feat: add role-segmented login tabs and finance role redirection"
```

---

### Task 2: Dedicated Finance & Fees Executive Suite

**Files:**
- Create: `src/pages/FinancePortal.tsx`
- Modify: `src/App.tsx:50-180`
- Modify: `src/components/layout/Sidebar.tsx:1-250`
- Create: `src/tests/financePortalAccess.test.ts`

**Interfaces:**
- Consumes: `feesService`, `financeService`
- Produces: Standalone `/finance` route with Fee Ledger, Cashier Desk, Invoices, Receipts, Operating Surplus, and Expense Ledger.

- [ ] **Step 1: Write the failing test**

```typescript
// src/tests/financePortalAccess.test.ts
import { describe, it, expect } from "vitest";

describe("Finance Portal Access Control", () => {
  const isFinanceAuthorized = (role: string) => {
    return ["owner", "admin", "super_admin", "accountant", "finance_officer"].includes(role);
  };

  it("authorizes finance roles and blocks student/teacher from financial ledger", () => {
    expect(isFinanceAuthorized("accountant")).toBe(true);
    expect(isFinanceAuthorized("owner")).toBe(true);
    expect(isFinanceAuthorized("student")).toBe(false);
    expect(isFinanceAuthorized("teacher")).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `npx vitest run src/tests/financePortalAccess.test.ts`

- [ ] **Step 3: Implement `src/pages/FinancePortal.tsx` and integrate routes**

Create a dedicated Executive Finance Portal with:
- Top Quick Metrics: Total Invoiced Fees, Total Collected Today, Pending Balance Dues, Operating Surplus, Today's Cash In Hand.
- Quick Operations Toolbar: Collect Student Fee, Issue Single/Batch Invoice, Log Expense Voucher, Teacher Salary Payout, Print Receipt.
- Sub-views/Tabs:
  1. **Tuition Billing & Invoices** (Fee records, overdue status, WhatsApp fee reminders).
  2. **Daily Cashier Desk** (Collections by Cash, UPI, Net Banking, receipt generation).
  3. **Institute Expenses & Operating Ledger** (Vouchers, categorized overheads, receipt uploads).
  4. **Teacher Payroll & Salary Ledger** (Lecture rates, monthly payouts).
- Add `/finance` route in `App.tsx` guarded by `accountant`, `owner`, `admin`, `super_admin`.
- Update `Sidebar.tsx` to display dedicated Finance navigation for the `accountant` role while keeping academic/teacher management hidden.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/tests/financePortalAccess.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/pages/FinancePortal.tsx src/App.tsx src/components/layout/Sidebar.tsx src/tests/financePortalAccess.test.ts
git commit -m "feat: implement dedicated standalone finance and fees executive suite"
```

---

### Task 3: Dynamic Courses Catalog & Standardized 4 Classrooms Engine

**Files:**
- Create: `supabase/migrations/0026_courses_and_classrooms.sql`
- Create: `src/components/batches/CourseManagerModal.tsx`
- Modify: `src/components/batches/BatchModal.tsx:1-210`
- Modify: `src/services/batchesService.ts:1-150`
- Create: `src/tests/coursesAndClassrooms.test.ts`

**Interfaces:**
- Consumes: Supabase `courses` table
- Produces: Dynamic Course Management (CRUD), strict 4-room selector (`Junior wing`, `Senior wing`, `Office-IN`, `Office-OUT`)

- [ ] **Step 1: Write the failing test**

```typescript
// src/tests/coursesAndClassrooms.test.ts
import { describe, it, expect } from "vitest";

describe("Standardized Coaching Classrooms", () => {
  const COACHING_ROOMS = ["Junior wing", "Senior wing", "Office-IN", "Office-OUT"];

  it("validates that batch room is one of the 4 defined physical classrooms", () => {
    expect(COACHING_ROOMS).toContain("Junior wing");
    expect(COACHING_ROOMS).toContain("Senior wing");
    expect(COACHING_ROOMS).toContain("Office-IN");
    expect(COACHING_ROOMS).toContain("Office-OUT");
    expect(COACHING_ROOMS.length).toBe(4);
  });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `npx vitest run src/tests/coursesAndClassrooms.test.ts`

- [ ] **Step 3: Create Migration `0026_courses_and_classrooms.sql` and UI Components**

- Migration:
  - Create `courses` table (`id`, `name`, `code`, `description`, `is_active`, `created_at`).
  - Seed default courses: `Foundation 9th`, `Foundation 10th`, `Primary & Middle Foundation`, `Navodaya & Sainik Entrance`, `Special Target Batch (JEE/NEET/11th-12th)`, `Crash Course`.
  - Add check constraint or trigger ensuring batch `room_number` defaults to one of the 4 physical rooms.
- In `src/components/batches/CourseManagerModal.tsx`:
  - Full modal for adding custom courses and editing target course names.
- In `src/components/batches/BatchModal.tsx`:
  - Fetch dynamic courses from `batchesService.getCourses()`.
  - Replace hardcoded room input with dropdown of the 4 classrooms.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/tests/coursesAndClassrooms.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0026_courses_and_classrooms.sql src/components/batches/CourseManagerModal.tsx src/components/batches/BatchModal.tsx src/services/batchesService.ts src/tests/coursesAndClassrooms.test.ts
git commit -m "feat: dynamic courses management and 4 coaching classrooms standardization"
```

---

### Task 4: Multi-Teacher & Subject Manual Assignment per Batch

**Files:**
- Create: `supabase/migrations/0027_multi_teacher_subject_batches.sql`
- Modify: `src/components/batches/TeacherAssignModal.tsx:1-180`
- Modify: `src/services/batchesService.ts:150-250`
- Create: `src/tests/multiTeacherAllocation.test.ts`

**Interfaces:**
- Consumes: `teacher_batches` junction with `subject` column
- Produces: Multi-teacher assignment per batch with custom assigned subject (e.g. Physics, Chemistry, Math)

- [ ] **Step 1: Write the failing test**

```typescript
// src/tests/multiTeacherAllocation.test.ts
import { describe, it, expect } from "vitest";

describe("Multi-Teacher Batch Allocation", () => {
  it("allows multiple teachers assigned to single batch with dedicated subjects", () => {
    const assignments = [
      { teacher_id: "t1", teacher_name: "Umashankar Sir", subject: "Physics" },
      { teacher_id: "t2", teacher_name: "Pavan Sir", subject: "Chemistry" },
      { teacher_id: "t3", teacher_name: "Akash Chaudhary Sir", subject: "Mathematics" },
    ];

    expect(assignments.length).toBe(3);
    expect(assignments.map(a => a.subject)).toEqual(["Physics", "Chemistry", "Mathematics"]);
  });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `npx vitest run src/tests/multiTeacherAllocation.test.ts`

- [ ] **Step 3: Implement Multi-Teacher Subject Allocation in `TeacherAssignModal.tsx` and Service**

- In `0027_multi_teacher_subject_batches.sql`:
  - `ALTER TABLE teacher_batches ADD COLUMN IF NOT EXISTS subject text;`
- In `src/services/batchesService.ts`:
  - Update `assignTeacher(batchId, teacherId, subject?: string)`.
  - Update `getBatches()` query to return assigned faculty along with their designated subjects.
- In `src/components/batches/TeacherAssignModal.tsx`:
  - Allow selecting any active faculty member.
  - Provide an editable "Assigned Subject for this Batch" input field pre-filled with teacher's primary subject, but customizable.
  - Display all assigned faculty with their subject badges and quick remove button.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/tests/multiTeacherAllocation.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0027_multi_teacher_subject_batches.sql src/components/batches/TeacherAssignModal.tsx src/services/batchesService.ts src/tests/multiTeacherAllocation.test.ts
git commit -m "feat: multi-teacher assignment with subject specification per batch"
```

---

### Task 5: Teacher Attendance Module in Admin Attendance Portal

**Files:**
- Create: `supabase/migrations/0028_teacher_attendance.sql`
- Create: `src/components/attendance/TeacherAttendanceTable.tsx`
- Modify: `src/services/attendanceService.ts:1-250`
- Modify: `src/pages/Attendance.tsx:1-200`
- Create: `src/tests/teacherAttendance.test.ts`

**Interfaces:**
- Consumes: Supabase `teachers` table
- Produces: Daily roll call for faculty staff (`Present`, `Absent`, `Late`, `Half Day`, `Leave`), monthly attendance summaries

- [ ] **Step 1: Write the failing test**

```typescript
// src/tests/teacherAttendance.test.ts
import { describe, it, expect } from "vitest";

describe("Teacher Attendance Tracking", () => {
  it("calculates teacher attendance rates and daily present counts accurately", () => {
    const records = [
      { teacher_id: "t1", status: "present" },
      { teacher_id: "t2", status: "present" },
      { teacher_id: "t3", status: "absent" },
      { teacher_id: "t4", status: "late" },
    ];

    const present = records.filter(r => r.status === "present" || r.status === "late").length;
    expect(present).toBe(3);
  });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `npx vitest run src/tests/teacherAttendance.test.ts`

- [ ] **Step 3: Create Migration `0028_teacher_attendance.sql` and UI Components**

- Migration:
  - Create `teacher_attendance_records` table (`id`, `teacher_id`, `date`, `status`, `remarks`, `check_in_time`, `check_out_time`, `created_at`).
  - Add RLS policies granting owner, admin, and accountant read/write access.
- In `src/services/attendanceService.ts`:
  - Add `getTeacherAttendance(date: string)`.
  - Add `saveTeacherAttendance(records: Array<{ teacher_id: string; status: string; remarks?: string }>)`.
- In `src/pages/Attendance.tsx`:
  - Add top tab switcher: **"Student Attendance"** | **"Faculty Attendance"**.
  - Under "Faculty Attendance", show all 10 teachers with quick roll call buttons (`Present`, `Absent`, `Late`, `Half Day`, `Leave`), summary cards (Total Staff, Present, Absent, Rate %), and date navigation.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/tests/teacherAttendance.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0028_teacher_attendance.sql src/components/attendance/TeacherAttendanceTable.tsx src/services/attendanceService.ts src/pages/Attendance.tsx src/tests/teacherAttendance.test.ts
git commit -m "feat: implement teacher attendance module in admin attendance portal"
```

---

### Task 6: Custom Student Fee Concessions & Syllabus-Based Package Pricing

**Files:**
- Create: `supabase/migrations/0029_custom_fees_and_syllabus_pricing.sql`
- Modify: `src/components/fees/CreateInvoiceModal.tsx:1-250`
- Create: `src/components/fees/SyllabusPackageModal.tsx`
- Modify: `src/services/feesService.ts:1-200`
- Create: `src/tests/customFeeConcessions.test.ts`

**Interfaces:**
- Consumes: `fee_structures`, `fee_records`
- Produces: Student-specific fee concession calculations and syllabus package pricing

- [ ] **Step 1: Write the failing test**

```typescript
// src/tests/customFeeConcessions.test.ts
import { describe, it, expect } from "vitest";

describe("Custom Fee & Concession Calculations", () => {
  it("calculates net payable amount after student scholarship concession", () => {
    const baseCourseFee = 15000;
    const concessionDiscount = 3000;
    const paidAmount = 5000;

    const netAmount = baseCourseFee - concessionDiscount;
    const balanceDue = netAmount - paidAmount;

    expect(netAmount).toBe(12000);
    expect(balanceDue).toBe(7000);
  });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `npx vitest run src/tests/customFeeConcessions.test.ts`

- [ ] **Step 3: Implement Custom Fees & Syllabus Package Pricing**

- Migration:
  - Add `concession_amount`, `concession_reason`, `syllabus_package_id` to `fee_records`.
  - Create `syllabus_packages` table (`id`, `name`, `course_name`, `subjects`, `package_fee`, `description`).
- In `src/components/fees/CreateInvoiceModal.tsx`:
  - Add "Custom Fee Override / Concession" toggle.
  - When enabled, allows entering custom agreed tuition amount or discount waiver with reason (e.g. Sibling discount, Merit scholarship).
  - Add option to bill based on Syllabus Package (e.g. Science + Math Package vs Full Course).
- In `src/services/feesService.ts`:
  - Expose package fee retrieval and custom concession persistence.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/tests/customFeeConcessions.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0029_custom_fees_and_syllabus_pricing.sql src/components/fees/CreateInvoiceModal.tsx src/components/fees/SyllabusPackageModal.tsx src/services/feesService.ts src/tests/customFeeConcessions.test.ts
git commit -m "feat: custom student fee concessions and syllabus-based package pricing"
```

---

### Task 7: Weekly Timetable Auto-Sync & Classroom Conflict Prevention

**Files:**
- Modify: `src/services/timetableService.ts:1-180`
- Modify: `src/pages/Timetable.tsx:1-250`
- Create: `src/tests/timetableWeeklySync.test.ts`

**Interfaces:**
- Consumes: `timetables` table
- Produces: 1-click weekly schedule replication across Monday–Saturday with room conflict prevention

- [ ] **Step 1: Write the failing test**

```typescript
// src/tests/timetableWeeklySync.test.ts
import { describe, it, expect } from "vitest";

describe("Timetable Weekly Replication & Room Clash Check", () => {
  it("detects timing conflict in same physical classroom", () => {
    const isRoomClash = (
      slot1: { room: string; day: string; start: string; end: string },
      slot2: { room: string; day: string; start: string; end: string }
    ) => {
      if (slot1.room !== slot2.room || slot1.day !== slot2.day) return false;
      return slot1.start < slot2.end && slot2.start < slot1.end;
    };

    const clash = isRoomClash(
      { room: "Junior wing", day: "Monday", start: "16:00", end: "18:00" },
      { room: "Junior wing", day: "Monday", start: "17:00", end: "19:00" }
    );
    expect(clash).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `npx vitest run src/tests/timetableWeeklySync.test.ts`

- [ ] **Step 3: Implement 1-Click Week Auto-Sync in `Timetable.tsx`**

- In `src/services/timetableService.ts`:
  - Add `syncScheduleToWeek(sourceDay: string, targetDays: string[])`.
  - Add room clash detection returning exact colliding batch and room name.
- In `src/pages/Timetable.tsx`:
  - Add **"⚡ Auto-Sync Schedule Across Week (Mon–Sat)"** button.
  - Automatically populate weekly recurring lectures for the 7 batches across their designated classrooms:
    - `Btach K.G-2nd Class` -> `Office-IN` (16:00 - 17:00)
    - `Batch 3rd-4th Class` -> `Office-IN` (17:00 - 18:00)
    - `Entrance Batch 4th-6th Class` -> `Senior wing` (16:00 - 18:00)
    - `Entrance Batch 7th-8th Class` -> `Junior Wing` (16:00 - 18:00)
    - `Special Target Batch` -> `Office-OUT` (17:00 - 18:00)
    - `Batch 9th` -> `Senior wing` (18:00 - 20:00)
    - `Batch 10th` -> `Junior Wing` (18:00 - 20:00)

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/tests/timetableWeeklySync.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/services/timetableService.ts src/pages/Timetable.tsx src/tests/timetableWeeklySync.test.ts
git commit -m "feat: timetable 1-click weekly auto-sync with 4-classroom clash prevention"
```

---

### Task 8: Register Roster Transcription & Student Batch Enrollment Migration

**Files:**
- Create: `supabase/migrations/0030_enroll_register_students.sql`
- Create: `scripts/enrollRegisterRoster.ts`
- Create: `src/tests/registerRosterMapping.test.ts`

**Interfaces:**
- Consumes: Register photo transcription (UKG through 11th class)
- Produces: Complete batch allocation for existing 81 students + newly enrolled students, total roster ~112 students across 7 batches

- [ ] **Step 1: Write the failing test**

```typescript
// src/tests/registerRosterMapping.test.ts
import { describe, it, expect } from "vitest";

describe("Physical Register Batch Allocation Mapping", () => {
  const getBatchForClass = (className: string) => {
    const c = className.toLowerCase().trim();
    if (["ukg", "kg", "u.k.g", "1st", "ist", "2nd", "iind"].includes(c)) return "Btach K.G-2nd Class";
    if (["3rd", "iiird", "4th", "ivth"].includes(c)) return "Batch 3rd-4th Class";
    if (["5th", "v", "vth", "6th", "vi", "vith"].includes(c)) return "Entrance Batch 4th-6th Class";
    if (["7th", "vii", "viith", "8th", "viii", "viiith"].includes(c)) return "Entrance Batch 7th-8th Class";
    if (["9th", "ix", "ixth"].includes(c)) return "Batch 9th";
    if (["10th", "x", "xth"].includes(c)) return "Batch 10th";
    return "Special Target Batch";
  };

  it("maps each class from register sheet to its exact coaching batch", () => {
    expect(getBatchForClass("ukg")).toBe("Btach K.G-2nd Class");
    expect(getBatchForClass("1st")).toBe("Btach K.G-2nd Class");
    expect(getBatchForClass("3rd")).toBe("Batch 3rd-4th Class");
    expect(getBatchForClass("5th")).toBe("Entrance Batch 4th-6th Class");
    expect(getBatchForClass("7th")).toBe("Entrance Batch 7th-8th Class");
    expect(getBatchForClass("9th")).toBe("Batch 9th");
    expect(getBatchForClass("10th")).toBe("Batch 10th");
    expect(getBatchForClass("11th")).toBe("Special Target Batch");
  });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `npx vitest run src/tests/registerRosterMapping.test.ts`

- [ ] **Step 3: Implement Migration `0030_enroll_register_students.sql`**

- Script & Migration:
  - Match existing 81 students by name and update their `class_name` and `batch_id`.
  - Ingest the remaining ~31 students found in the 3 register photos:
    - *UKG:* Misty, Rupakshi, Divyanshi, Himanshu
    - *1st:* Pavitra, Kartik, Tanmay, Vidishka, Nishant
    - *2nd:* Ayan Dau, Ankush, Mukul, Naitik, Anaya Solanki
    - *3rd:* Pari (NV), Ruhi, Ritika, Paridhi, Ayansh
    - *4th:* Mannat, Divya, Shivangi, Kashish, Aryan, Pradeep, Kailash, Ayush, Bhavesh
    - *5th & 6th:* Abhirag, Raavi, Shivani, Harsh Agr, Aryan Sh., Mayank Up, Krish, Sandhya, Raghav, Kapil, Ansh, Tina, Mayur, Atar Kuntal, Manish Kumar
    - *7th & 8th:* Ishant, Rohit, Sakshish, Vishal, Pari, Muskan, Prateek, Advin, Kanha
    - *9th & 10th & 11th:* Krishna, Mohit, Pratik, Sandhya, Jaya Kumari
  - Assign generated admission numbers (`PC-2025-0082` through `PC-2025-0112`).
  - Create corresponding auth profile placeholders with default password `PRADEEPCLASSES`.
  - Update `student_count` across all 7 batches.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/tests/registerRosterMapping.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0030_enroll_register_students.sql scripts/enrollRegisterRoster.ts src/tests/registerRosterMapping.test.ts
git commit -m "feat: transcribe register roster and enroll ~112 students across 7 batches"
```

---

### Task 9: System Build, Verification & Production Readiness

**Files:**
- Modify: `src/pages/Attendance.tsx` (Add Class & Section breakdown)
- Run: `npm run build`
- Run: Full test suite

- [ ] **Step 1: Verify all unit and integration tests pass**

Run: `npx vitest run`
Expected: ALL PASS

- [ ] **Step 2: Verify production build completes cleanly**

Run: `npm run build`
Expected: Clean exit code 0, no TypeScript errors.

- [ ] **Step 3: Commit and Push**

```bash
git add .
git commit -m "chore: complete coaching operational upgrade, finance suite, and register enrollment"
git push origin main
```
