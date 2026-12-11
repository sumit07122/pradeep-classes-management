import type { UserRole } from "../types";

export interface RoleActionSpec {
  id: string;
  label: string;
  description: string;
  category: "operations" | "academics" | "finance" | "communication" | "administration" | "student";
  targetPath?: string;
  modalTriggerId?: string;
}

export interface RoleSettingSpec {
  id: string;
  label: string;
  description: string;
  controlType: "toggle" | "number" | "text" | "select";
}

export interface RoleSpecification {
  role: UserRole;
  displayTitle: string;
  shortBadge: string;
  primaryDashboardPath: string;
  settingsPath: string;
  scopeSummary: string;
  dashboardActions: RoleActionSpec[];
  roleSettings: RoleSettingSpec[];
}

export interface AdminGovernanceSettings {
  attendanceThresholdPct: number;
  academicSession: string;
  admissionPrefix: string;
  autoWhatsAppAbsentAlert: boolean;
  enquiryFollowUpHours: number;
  lockStudentProfileEdits: boolean;
}

export interface FinanceDeskSettings {
  receiptPrefix: string;
  defaultPaymentMode: "cash" | "upi" | "bank_transfer";
  instituteUpiId: string;
  lateFeePerDay: number;
  dueReminderDaysBefore: number;
  autoReceiptWhatsApp: boolean;
  cashDrawerOpeningBalance: number;
}

export interface TeacherWorkspaceSettings {
  defaultRollCallStatus: "present" | "absent";
  defaultHomeworkDueDays: number;
  autoPublishDiaryToPortal: boolean;
  doubtDeskInstantAlert: boolean;
  defaultExamMaxMarks: number;
}

export interface StudentPortalSettings {
  parentWhatsAppAlerts: boolean;
  homeworkReminderBanner: boolean;
  examScorecardAlerts: boolean;
  defaultPortalLandingTab: "overview" | "homework" | "attendance" | "exams" | "fees";
}

const ADMIN_SETTINGS_KEY = "pc_admin_governance_settings_v1";
const FINANCE_SETTINGS_KEY = "pc_finance_desk_settings_v1";
const TEACHER_SETTINGS_KEY = "pc_teacher_workspace_settings_v1";
const STUDENT_SETTINGS_KEY = "pc_student_portal_settings_v1";

export const DEFAULT_ADMIN_SETTINGS: AdminGovernanceSettings = {
  attendanceThresholdPct: 75,
  academicSession: "2026-2027",
  admissionPrefix: "PC-2026-",
  autoWhatsAppAbsentAlert: true,
  enquiryFollowUpHours: 24,
  lockStudentProfileEdits: false,
};

export const DEFAULT_FINANCE_SETTINGS: FinanceDeskSettings = {
  receiptPrefix: "PC-REC-2026-",
  defaultPaymentMode: "upi",
  instituteUpiId: "pradeepclasses@upi",
  lateFeePerDay: 0,
  dueReminderDaysBefore: 3,
  autoReceiptWhatsApp: true,
  cashDrawerOpeningBalance: 5000,
};

export const DEFAULT_TEACHER_SETTINGS: TeacherWorkspaceSettings = {
  defaultRollCallStatus: "present",
  defaultHomeworkDueDays: 2,
  autoPublishDiaryToPortal: true,
  doubtDeskInstantAlert: true,
  defaultExamMaxMarks: 50,
};

export const DEFAULT_STUDENT_SETTINGS: StudentPortalSettings = {
  parentWhatsAppAlerts: true,
  homeworkReminderBanner: true,
  examScorecardAlerts: true,
  defaultPortalLandingTab: "overview",
};

function readJsonStorage<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return fallback;
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

function writeJsonStorage<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function getAdminSettings(): AdminGovernanceSettings {
  return readJsonStorage(ADMIN_SETTINGS_KEY, DEFAULT_ADMIN_SETTINGS);
}

export function saveAdminSettings(next: Partial<AdminGovernanceSettings>): AdminGovernanceSettings {
  const merged: AdminGovernanceSettings = {
    ...getAdminSettings(),
    ...next,
    attendanceThresholdPct: Math.min(99, Math.max(40, Number(next.attendanceThresholdPct ?? getAdminSettings().attendanceThresholdPct) || 75)),
  };
  writeJsonStorage(ADMIN_SETTINGS_KEY, merged);
  return merged;
}

export function getFinanceSettings(): FinanceDeskSettings {
  return readJsonStorage(FINANCE_SETTINGS_KEY, DEFAULT_FINANCE_SETTINGS);
}

export function saveFinanceSettings(next: Partial<FinanceDeskSettings>): FinanceDeskSettings {
  const merged: FinanceDeskSettings = {
    ...getFinanceSettings(),
    ...next,
  };
  writeJsonStorage(FINANCE_SETTINGS_KEY, merged);
  return merged;
}

export function getTeacherSettings(): TeacherWorkspaceSettings {
  return readJsonStorage(TEACHER_SETTINGS_KEY, DEFAULT_TEACHER_SETTINGS);
}

export function saveTeacherSettings(next: Partial<TeacherWorkspaceSettings>): TeacherWorkspaceSettings {
  const merged: TeacherWorkspaceSettings = {
    ...getTeacherSettings(),
    ...next,
  };
  writeJsonStorage(TEACHER_SETTINGS_KEY, merged);
  return merged;
}

export function getStudentSettings(): StudentPortalSettings {
  return readJsonStorage(STUDENT_SETTINGS_KEY, DEFAULT_STUDENT_SETTINGS);
}

export function saveStudentSettings(next: Partial<StudentPortalSettings>): StudentPortalSettings {
  const merged: StudentPortalSettings = {
    ...getStudentSettings(),
    ...next,
  };
  writeJsonStorage(STUDENT_SETTINGS_KEY, merged);
  return merged;
}

const ADMIN_ACTIONS: RoleActionSpec[] = [
  {
    id: "admit-student",
    label: "Admit Student",
    description: "Enroll new student & assign batch",
    category: "operations",
    targetPath: "/students",
  },
  {
    id: "walkin-enquiry",
    label: "Walk-In Lead",
    description: "Log demo class & admission enquiry",
    category: "operations",
    targetPath: "/enquiries",
  },
  {
    id: "roll-call",
    label: "Take Roll Call",
    description: "Mark daily batch attendance register",
    category: "operations",
    targetPath: "/attendance",
  },
  {
    id: "manage-batches",
    label: "Manage Batches",
    description: "Configure sections, timings & rooms",
    category: "operations",
    targetPath: "/batches",
  },
  {
    id: "onboard-faculty",
    label: "Faculty Roster",
    description: "Assign teachers, subjects & batches",
    category: "administration",
    targetPath: "/teachers",
  },
  {
    id: "broadcast-notice",
    label: "Broadcast Notice",
    description: "Send campus announcement to portals",
    category: "communication",
    targetPath: "/announcements",
  },
  {
    id: "whatsapp-defaulters",
    label: "WhatsApp Alert",
    description: "Alert attendance/fee defaulters",
    category: "communication",
    modalTriggerId: "whatsapp-defaulters",
  },
  {
    id: "user-logins",
    label: "User Logins",
    description: "Provision staff & student credentials",
    category: "administration",
    targetPath: "/settings/users",
  },
  {
    id: "finance-desk",
    label: "Finance & P&L",
    description: "Open fee collections, cash & payroll",
    category: "finance",
    targetPath: "/finance",
  },
  {
    id: "export-hub",
    label: "Export Hub",
    description: "Download CSV registers & statements",
    category: "administration",
    targetPath: "/reports",
  },
];

const ADMIN_SETTINGS_SPECS: RoleSettingSpec[] = [
  {
    id: "attendanceThresholdPct",
    label: "Defaulter Attendance Threshold (%)",
    description: "Minimum required attendance percentage before flagging student",
    controlType: "number",
  },
  {
    id: "academicSession",
    label: "Active Academic Session",
    description: "Session label applied to admissions, batches, and reports",
    controlType: "text",
  },
  {
    id: "admissionPrefix",
    label: "Admission Number Prefix",
    description: "Default ID prefix for newly enrolled students",
    controlType: "text",
  },
  {
    id: "autoWhatsAppAbsentAlert",
    label: "Auto-Queue Absent WhatsApp Alerts",
    description: "Prompt parent WhatsApp notification when student is marked absent",
    controlType: "toggle",
  },
  {
    id: "lockStudentProfileEdits",
    label: "Lock Student Self-Profile Edits",
    description: "Prevent students from changing profile photo without admin approval",
    controlType: "toggle",
  },
];

const FINANCE_ACTIONS: RoleActionSpec[] = [
  {
    id: "collect-fee",
    label: "Collect Fee",
    description: "Receive student payment & print receipt",
    category: "finance",
    modalTriggerId: "collect-fee",
  },
  {
    id: "issue-invoice",
    label: "Issue Invoice",
    description: "Bill individual student fee record",
    category: "finance",
    modalTriggerId: "issue-invoice",
  },
  {
    id: "batch-invoice",
    label: "Batch Billing",
    description: "Generate bulk invoices for entire batch",
    category: "finance",
    modalTriggerId: "batch-invoice",
  },
  {
    id: "fee-structures",
    label: "Fee Plans",
    description: "Configure course & installment templates",
    category: "finance",
    modalTriggerId: "fee-structures",
  },
  {
    id: "add-income",
    label: "Add Income",
    description: "Record form sale, material or misc inflow",
    category: "finance",
    modalTriggerId: "add-income",
  },
  {
    id: "add-expense",
    label: "Add Expense",
    description: "Log rent, electricity or operational bill",
    category: "finance",
    modalTriggerId: "add-expense",
  },
  {
    id: "past-fee",
    label: "Past / Historical Fee",
    description: "Backfill prior session or offline receipt",
    category: "finance",
    modalTriggerId: "past-fee",
  },
  {
    id: "whatsapp-fee-reminders",
    label: "Due Reminders",
    description: "Dispatch WhatsApp alerts to fee defaulters",
    category: "communication",
    modalTriggerId: "whatsapp-fee-reminders",
  },
  {
    id: "teacher-payroll",
    label: "Faculty Payroll",
    description: "Process monthly teacher salaries",
    category: "finance",
    targetPath: "/finance/payroll",
  },
  {
    id: "cash-counter",
    label: "Cash & Profit",
    description: "Reconcile daily physical cash & UPI",
    category: "finance",
    targetPath: "/finance/cash-profit",
  },
];

const FINANCE_SETTINGS_SPECS: RoleSettingSpec[] = [
  {
    id: "receiptPrefix",
    label: "Official Fee Receipt Prefix",
    description: "Serial prefix printed on digital & thermal fee receipts",
    controlType: "text",
  },
  {
    id: "defaultPaymentMode",
    label: "Default Counter Payment Mode",
    description: "Pre-selected payment channel when collecting student fees",
    controlType: "select",
  },
  {
    id: "instituteUpiId",
    label: "Official Campus UPI Handle",
    description: "Displayed on student portal fee payment instructions",
    controlType: "text",
  },
  {
    id: "lateFeePerDay",
    label: "Overdue Late Fine (₹ / Day)",
    description: "Optional daily late fee suggested after due date",
    controlType: "number",
  },
  {
    id: "cashDrawerOpeningBalance",
    label: "Daily Cash Drawer Float (₹)",
    description: "Opening cash float for daily counter reconciliation",
    controlType: "number",
  },
  {
    id: "autoReceiptWhatsApp",
    label: "Auto-Prompt Receipt on WhatsApp",
    description: "Offer 1-tap WhatsApp receipt share after payment collection",
    controlType: "toggle",
  },
];

const TEACHER_ACTIONS: RoleActionSpec[] = [
  {
    id: "roll-call",
    label: "Mark Roll Call",
    description: "Record batch attendance for today's class",
    category: "operations",
    targetPath: "/attendance",
  },
  {
    id: "write-diary",
    label: "Log Class Diary",
    description: "Record topics covered & chapter progress",
    category: "academics",
    targetPath: "/diary",
  },
  {
    id: "assign-homework",
    label: "Assign Homework",
    description: "Post daily assignment & due date",
    category: "academics",
    targetPath: "/materials/homework",
  },
  {
    id: "upload-notes",
    label: "Upload Notes",
    description: "Share PDF study materials & formulas",
    category: "academics",
    targetPath: "/materials",
  },
  {
    id: "resolve-doubts",
    label: "Doubt Desk",
    description: "Answer student subject questions",
    category: "academics",
    targetPath: "/materials/doubts",
  },
  {
    id: "enter-marks",
    label: "Exams & Marks",
    description: "Create test & publish student scorecards",
    category: "academics",
    targetPath: "/academics",
  },
  {
    id: "my-timetable",
    label: "My Timetable",
    description: "Check weekly lecture rooms & timings",
    category: "operations",
    targetPath: "/timetable",
  },
  {
    id: "batch-notice",
    label: "Class Notice",
    description: "View or post academic announcements",
    category: "communication",
    targetPath: "/announcements",
  },
];

const TEACHER_SETTINGS_SPECS: RoleSettingSpec[] = [
  {
    id: "defaultRollCallStatus",
    label: "Default Roll Call Marking",
    description: "Initial status pre-selected when opening a new batch roll call",
    controlType: "select",
  },
  {
    id: "defaultHomeworkDueDays",
    label: "Default Homework Due Window (Days)",
    description: "Standard submission window for new homework assignments",
    controlType: "number",
  },
  {
    id: "defaultExamMaxMarks",
    label: "Default Weekly Test Max Marks",
    description: "Pre-filled maximum marks when creating Saturday chapter tests",
    controlType: "number",
  },
  {
    id: "autoPublishDiaryToPortal",
    label: "Auto-Sync Diary to Student Portal",
    description: "Immediately publish logged lecture topics to the student portal",
    controlType: "toggle",
  },
  {
    id: "doubtDeskInstantAlert",
    label: "Highlight Unresolved Student Doubts",
    description: "Show priority badge on dashboard when students post new doubts",
    controlType: "toggle",
  },
];

const STUDENT_ACTIONS: RoleActionSpec[] = [
  {
    id: "submit-homework",
    label: "Submit Homework",
    description: "View pending tasks & upload answers",
    category: "student",
    targetPath: "/portal/homework",
  },
  {
    id: "ask-doubt",
    label: "Ask a Doubt",
    description: "Post subject question to faculty",
    category: "student",
    targetPath: "/portal/doubts",
  },
  {
    id: "pay-fee",
    label: "Pay Fee Dues",
    description: "View UPI / campus fee payment desk",
    category: "finance",
    modalTriggerId: "pay-fee",
  },
  {
    id: "download-receipt",
    label: "Fee Receipts",
    description: "Download printable official fee receipts",
    category: "finance",
    targetPath: "/portal/fees",
  },
  {
    id: "study-materials",
    label: "Study Notes",
    description: "Download chapter PDFs & practice sheets",
    category: "academics",
    targetPath: "/portal/materials",
  },
  {
    id: "exam-results",
    label: "Report Cards",
    description: "Check weekly test marks & batch rank",
    category: "academics",
    targetPath: "/portal/exams",
  },
  {
    id: "upload-document",
    label: "Document Vault",
    description: "Upload ID proof & academic records",
    category: "student",
    targetPath: "/portal/documents",
  },
  {
    id: "update-photo",
    label: "ID Card Photo",
    description: "Update official student profile photo",
    category: "student",
    modalTriggerId: "update-photo",
  },
];

const STUDENT_SETTINGS_SPECS: RoleSettingSpec[] = [
  {
    id: "defaultPortalLandingTab",
    label: "Default Portal Start View",
    description: "Preferred section shown first when opening the student portal",
    controlType: "select",
  },
  {
    id: "parentWhatsAppAlerts",
    label: "Parent Attendance Check-In Alerts",
    description: "Receive daily roll-call confirmation on registered parent mobile",
    controlType: "toggle",
  },
  {
    id: "homeworkReminderBanner",
    label: "Pending Homework Priority Banner",
    description: "Highlight due assignments at the top of the student dashboard",
    controlType: "toggle",
  },
  {
    id: "examScorecardAlerts",
    label: "Weekly Test Result Notifications",
    description: "Notify immediately when Saturday test marks are published",
    controlType: "toggle",
  },
];

export const ROLE_SPECIFICATIONS: Record<UserRole, RoleSpecification> = {
  admin: {
    role: "admin",
    displayTitle: "Campus Administrator",
    shortBadge: "ADMIN",
    primaryDashboardPath: "/dashboard",
    settingsPath: "/settings",
    scopeSummary: "Day-to-day administration of student admissions, walk-in enquiries, batches, timetables, user logins, and campus operations.",
    dashboardActions: ADMIN_ACTIONS,
    roleSettings: ADMIN_SETTINGS_SPECS,
  },
  manager: {
    role: "manager",
    displayTitle: "Operations Manager",
    shortBadge: "MANAGER",
    primaryDashboardPath: "/dashboard",
    settingsPath: "/settings",
    scopeSummary: "Coaching operations management across students, batches, teacher workloads, attendance compliance, enquiries, and academic performance.",
    dashboardActions: ADMIN_ACTIONS,
    roleSettings: ADMIN_SETTINGS_SPECS,
  },
  accountant: {
    role: "accountant",
    displayTitle: "Finance & Accounts Officer",
    shortBadge: "FINANCE OFFICER",
    primaryDashboardPath: "/finance",
    settingsPath: "/settings",
    scopeSummary: "Dedicated financial control over fee billing, counter collections, cash & profit reconciliation, expense vouchers, and faculty payroll.",
    dashboardActions: FINANCE_ACTIONS,
    roleSettings: FINANCE_SETTINGS_SPECS,
  },
  teacher: {
    role: "teacher",
    displayTitle: "Subject Faculty & Teacher",
    shortBadge: "FACULTY WORKSPACE",
    primaryDashboardPath: "/dashboard",
    settingsPath: "/settings",
    scopeSummary: "Academic workspace for assigned batches, daily roll call, class diary logs, homework assignments, study notes, and student doubts.",
    dashboardActions: TEACHER_ACTIONS,
    roleSettings: TEACHER_SETTINGS_SPECS,
  },
  student: {
    role: "student",
    displayTitle: "Enrolled Student & Parent",
    shortBadge: "STUDENT & PARENT",
    primaryDashboardPath: "/portal",
    settingsPath: "/settings",
    scopeSummary: "Personal learning and parent transparency hub for attendance, homework submission, study notes, test report cards, and fee receipts.",
    dashboardActions: STUDENT_ACTIONS,
    roleSettings: STUDENT_SETTINGS_SPECS,
  },
};

export function getRoleSpecification(role?: UserRole | string | null): RoleSpecification {
  if (role && role in ROLE_SPECIFICATIONS) {
    return ROLE_SPECIFICATIONS[role as UserRole];
  }
  return ROLE_SPECIFICATIONS.student;
}

export interface RolePreviewFallbackContext {
  isActive?: boolean;
  adminRole?: UserRole | string | null;
  adminUserId?: string;
  targetUserId?: string;
}

/**
 * Permit falling back to the first active student/teacher row ONLY when an
 * authenticated Owner/Admin is actively using synthetic Role Switcher preview
 * (where targetUserId === adminUserId). Real unlinked users must fail closed.
 */
export function canUseRolePreviewFallback(
  impersonation?: RolePreviewFallbackContext | null
): boolean {
  if (!impersonation?.isActive) return false;
  if (impersonation.adminRole !== "admin" && impersonation.adminRole !== "admin") {
    return false;
  }
  if (!impersonation.adminUserId || !impersonation.targetUserId) {
    return false;
  }
  return impersonation.targetUserId === impersonation.adminUserId;
}
