import type { UserRole } from "../types";

export interface BreadcrumbItem {
  label: string;
  path?: string;
}

export interface QuickJumpModule {
  id: string;
  label: string;
  subtitle: string;
  path: string;
  section: "Workspace" | "Academics" | "Finance" | "Student Portal" | "Administration";
  roles: UserRole[];
  keywords: string[];
}

export interface PrimaryTopNavItem {
  id: string;
  label: string;
  path: string;
  matchPrefixes: string[];
}

export const SIDEBAR_COLLAPSED_STORAGE_KEY = "pc:sidebarCollapsed";

export function getHomePathForRole(role: UserRole): string {
  if (role === "student") return "/portal";
  if (role === "accountant") return "/finance";
  return "/dashboard";
}

export function getHomeLabelForRole(role: UserRole): string {
  if (role === "student") return "Student Portal";
  if (role === "accountant") return "Finance Desk";
  return "Dashboard";
}

export function getPrimaryTopNavForRole(role: UserRole): PrimaryTopNavItem[] {
  if (role === "student") {
    return [
      { id: "portal", label: "Home", path: "/portal", matchPrefixes: ["/portal"] },
      { id: "homework", label: "Homework", path: "/portal/homework", matchPrefixes: ["/portal/homework"] },
      { id: "attendance", label: "Attendance", path: "/portal/attendance", matchPrefixes: ["/portal/attendance"] },
      { id: "exams", label: "Exams", path: "/portal/exams", matchPrefixes: ["/portal/exams"] },
      { id: "fees", label: "Fees", path: "/portal/fees", matchPrefixes: ["/portal/fees"] },
    ];
  }

  if (role === "accountant") {
    return [
      { id: "finance", label: "Finance Desk", path: "/finance", matchPrefixes: ["/finance"] },
      { id: "fees", label: "Fee Ledger", path: "/fees", matchPrefixes: ["/fees"] },
      { id: "cash-profit", label: "Cash Counter", path: "/finance/cash-profit", matchPrefixes: ["/finance/cash-profit"] },
      { id: "payroll", label: "Payroll", path: "/finance/payroll", matchPrefixes: ["/finance/payroll"] },
      { id: "reports", label: "Reports", path: "/reports", matchPrefixes: ["/reports"] },
    ];
  }

  if (role === "teacher") {
    return [
      { id: "dashboard", label: "Overview", path: "/dashboard", matchPrefixes: ["/dashboard"] },
      { id: "batches", label: "Batches", path: "/batches", matchPrefixes: ["/batches"] },
      { id: "attendance", label: "Attendance", path: "/attendance", matchPrefixes: ["/attendance"] },
      { id: "academics", label: "Exams", path: "/academics", matchPrefixes: ["/academics"] },
      { id: "materials", label: "Homework", path: "/materials/homework", matchPrefixes: ["/materials", "/diary"] },
    ];
  }

  return [
    { id: "dashboard", label: "Overview", path: "/dashboard", matchPrefixes: ["/dashboard"] },
    { id: "students", label: "Students", path: "/students", matchPrefixes: ["/students", "/enquiries"] },
    { id: "attendance", label: "Attendance", path: "/attendance", matchPrefixes: ["/attendance", "/batches"] },
    { id: "fees", label: "Fees", path: "/fees", matchPrefixes: ["/fees"] },
    { id: "finance", label: "Finance", path: "/finance", matchPrefixes: ["/finance", "/reports"] },
  ];
}

export function isPrimaryTopNavActive(item: PrimaryTopNavItem, pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (normalized === item.path) return true;
  if (item.path === "/portal" || item.path === "/finance") {
    return normalized === item.path;
  }
  return item.matchPrefixes.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export const QUICK_JUMP_MODULES: QuickJumpModule[] = [
  {
    id: "dashboard",
    label: "Overview Hub",
    subtitle: "Live KPIs, daily classes & priorities",
    path: "/dashboard",
    section: "Workspace",
    roles: ["admin", "manager", "teacher"],
    keywords: ["home", "overview", "kpi", "dashboard"],
  },
  {
    id: "students",
    label: "Students Directory",
    subtitle: "Admissions, profiles & batch transfers",
    path: "/students",
    section: "Workspace",
    roles: ["admin", "manager"],
    keywords: ["admission", "roll", "learner", "directory", "profile"],
  },
  {
    id: "enquiries",
    label: "Admission Enquiries",
    subtitle: "Walk-in, demo & website leads",
    path: "/enquiries",
    section: "Workspace",
    roles: ["admin", "manager"],
    keywords: ["lead", "crm", "followup", "demo", "enquiry"],
  },
  {
    id: "teachers",
    label: "Teachers & Faculty",
    subtitle: "Faculty directory, subjects & assignments",
    path: "/teachers",
    section: "Workspace",
    roles: ["admin", "manager"],
    keywords: ["faculty", "staff", "mentor", "instructor"],
  },
  {
    id: "batches",
    label: "Batches & Courses",
    subtitle: "Sections, rooms, capacity & rosters",
    path: "/batches",
    section: "Academics",
    roles: ["admin", "manager", "teacher"],
    keywords: ["class", "course", "roster", "room", "section"],
  },
  {
    id: "attendance",
    label: "Attendance Register",
    subtitle: "Daily roll call & defaulter alerts",
    path: "/attendance",
    section: "Academics",
    roles: ["admin", "manager", "teacher"],
    keywords: ["roll call", "present", "absent", "defaulter"],
  },
  {
    id: "academics",
    label: "Exams & Marks",
    subtitle: "Tests, marks entry & rank cards",
    path: "/academics",
    section: "Academics",
    roles: ["admin", "manager", "teacher"],
    keywords: ["exam", "test", "marks", "scorecard", "result"],
  },
  {
    id: "diary",
    label: "Class Diary & Syllabus",
    subtitle: "Daily lecture topics & syllabus logs",
    path: "/diary",
    section: "Academics",
    roles: ["admin", "manager", "teacher", "student"],
    keywords: ["lesson", "topic", "syllabus", "lecture"],
  },
  {
    id: "timetable",
    label: "Class Timetable",
    subtitle: "Weekly schedule, slots & rooms",
    path: "/timetable",
    section: "Academics",
    roles: ["admin", "manager", "teacher", "student"],
    keywords: ["schedule", "slots", "timing", "weekly"],
  },
  {
    id: "materials",
    label: "Study Materials & Notes",
    subtitle: "Chapter PDFs, PYQs & formula sheets",
    path: "/materials",
    section: "Academics",
    roles: ["admin", "manager", "teacher", "student"],
    keywords: ["pdf", "notes", "pyq", "resources"],
  },
  {
    id: "homework",
    label: "Homework & Assignments",
    subtitle: "Daily exercises & due dates",
    path: "/materials/homework",
    section: "Academics",
    roles: ["admin", "manager", "teacher", "student"],
    keywords: ["assignment", "homework", "exercise", "due"],
  },
  {
    id: "doubts",
    label: "Student Doubt Desk",
    subtitle: "Subject questions & faculty answers",
    path: "/materials/doubts",
    section: "Academics",
    roles: ["admin", "manager", "teacher", "student"],
    keywords: ["question", "doubt", "query", "mentor"],
  },
  {
    id: "announcements",
    label: "Announcements & Notices",
    subtitle: "Campus circulars & broadcasts",
    path: "/announcements",
    section: "Academics",
    roles: ["admin", "manager", "teacher", "student"],
    keywords: ["notice", "broadcast", "alert", "circular"],
  },
  {
    id: "finance",
    label: "Finance Overview & P&L",
    subtitle: "Revenue, dues & monthly P&L",
    path: "/finance",
    section: "Finance",
    roles: ["admin", "accountant"],
    keywords: ["pnl", "profit", "accounts", "revenue"],
  },
  {
    id: "cash-profit",
    label: "Cash & Profit Desk",
    subtitle: "Daily physical cash & UPI tally",
    path: "/finance/cash-profit",
    section: "Finance",
    roles: ["admin", "accountant"],
    keywords: ["cash", "upi", "drawer", "tally"],
  },
  {
    id: "sales-leads",
    label: "Sales & Leads CRM",
    subtitle: "Fee conversions & counsellor funnel",
    path: "/finance/sales-leads",
    section: "Finance",
    roles: ["admin", "accountant"],
    keywords: ["sales", "conversion", "crm", "funnel"],
  },
  {
    id: "stock-ops",
    label: "Stock & Campus Ops",
    subtitle: "Modules, uniforms & stationery stock",
    path: "/finance/stock-ops",
    section: "Finance",
    roles: ["admin", "accountant"],
    keywords: ["inventory", "stock", "books", "ops"],
  },
  {
    id: "fees",
    label: "Fee Records & Collections",
    subtitle: "Invoices, receipts & due follow-ups",
    path: "/fees",
    section: "Finance",
    roles: ["admin", "accountant"],
    keywords: ["invoice", "receipt", "due", "payment", "installment"],
  },
  {
    id: "expenses",
    label: "Expense & Income Ledger",
    subtitle: "Bills, vouchers & direct entries",
    path: "/finance/expenses",
    section: "Finance",
    roles: ["admin", "accountant"],
    keywords: ["voucher", "expense", "bill", "ledger"],
  },
  {
    id: "payroll",
    label: "Teacher Payroll",
    subtitle: "Faculty salaries & payouts",
    path: "/finance/payroll",
    section: "Finance",
    roles: ["admin", "accountant"],
    keywords: ["salary", "payout", "payroll", "wages"],
  },
  {
    id: "reports",
    label: "Export & Reports Hub",
    subtitle: "CSV & statement exports",
    path: "/reports",
    section: "Finance",
    roles: ["admin", "accountant"],
    keywords: ["csv", "export", "report", "download"],
  },
  {
    id: "portal",
    label: "Student Portal Home",
    subtitle: "Classes, attendance & quick summary",
    path: "/portal",
    section: "Student Portal",
    roles: ["student"],
    keywords: ["home", "portal", "student"],
  },
  {
    id: "portal-fees",
    label: "My Fees & Receipts",
    subtitle: "Installments & downloadable receipts",
    path: "/portal/fees",
    section: "Student Portal",
    roles: ["student"],
    keywords: ["fees", "receipt", "dues"],
  },
  {
    id: "portal-exams",
    label: "My Exams & Results",
    subtitle: "Scores, percentage & rank cards",
    path: "/portal/exams",
    section: "Student Portal",
    roles: ["student"],
    keywords: ["marks", "result", "exam", "test"],
  },
  {
    id: "settings",
    label: "Profile & Security",
    subtitle: "Account preferences & password",
    path: "/settings",
    section: "Administration",
    roles: ["admin", "manager", "accountant", "teacher", "student"],
    keywords: ["profile", "password", "theme", "preferences"],
  },
  {
    id: "settings-users",
    label: "User Accounts & Logins",
    subtitle: "Student & staff credentials",
    path: "/settings/users",
    section: "Administration",
    roles: ["admin", "manager"],
    keywords: ["login", "credentials", "access", "users"],
  },
  {
    id: "settings-whatsapp",
    label: "WhatsApp Cloud API",
    subtitle: "Messaging templates & delivery queue",
    path: "/settings/whatsapp",
    section: "Administration",
    roles: ["admin"],
    keywords: ["whatsapp", "alerts", "templates", "sms"],
  },
  {
    id: "settings-activity",
    label: "Activity & Audit Log",
    subtitle: "Immutable staff & security events",
    path: "/settings/activity",
    section: "Administration",
    roles: ["admin"],
    keywords: ["audit", "history", "logs", "security"],
  },
  {
    id: "settings-backup",
    label: "Backup & Crisis Recovery",
    subtitle: "Encrypted snapshots & exports",
    path: "/settings/backup",
    section: "Administration",
    roles: ["admin"],
    keywords: ["backup", "restore", "snapshot"],
  },
  {
    id: "migration",
    label: "Data Migration Center",
    subtitle: "Bulk admission sheet & CSV imports",
    path: "/migration",
    section: "Administration",
    roles: ["admin"],
    keywords: ["import", "bulk", "csv", "migration"],
  },
  {
    id: "menu",
    label: "All Modules Directory",
    subtitle: "Browse every module available to your role",
    path: "/menu",
    section: "Workspace",
    roles: ["admin", "manager", "accountant", "teacher", "student"],
    keywords: ["all", "menu", "directory", "modules"],
  },
];

export function getQuickJumpModulesForRole(
  role: UserRole,
  query = ""
): QuickJumpModule[] {
  const allowed = QUICK_JUMP_MODULES.filter((item) => item.roles.includes(role));
  const q = query.trim().toLowerCase();
  if (!q) return allowed;

  return allowed
    .map((item) => {
      const labelMatch = item.label.toLowerCase();
      const subtitleMatch = item.subtitle.toLowerCase();
      const sectionMatch = item.section.toLowerCase();
      const keywordHit = item.keywords.some((kw) => kw.toLowerCase().includes(q));

      let score = 0;
      if (labelMatch.startsWith(q)) score = 4;
      else if (labelMatch.includes(q)) score = 3;
      else if (keywordHit) score = 2;
      else if (subtitleMatch.includes(q) || sectionMatch.includes(q)) score = 1;

      return { item, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);
}

export function getBreadcrumbsForRoute(
  pathname: string,
  role: UserRole,
  fallbackTitle = "Workspace"
): BreadcrumbItem[] {
  const homePath = getHomePathForRole(role);
  const homeLabel = getHomeLabelForRole(role);

  if (!pathname || pathname === "/" || pathname === homePath) {
    return [{ label: homeLabel }];
  }

  const normalized = pathname.replace(/\/+$/, "");

  const subRoutes: Record<string, BreadcrumbItem[]> = {
    "/finance/cash-profit": [
      { label: "Finance Desk", path: "/finance" },
      { label: "Cash & Profit Desk" },
    ],
    "/finance/sales-leads": [
      { label: "Finance Desk", path: "/finance" },
      { label: "Sales & Leads CRM" },
    ],
    "/finance/stock-ops": [
      { label: "Finance Desk", path: "/finance" },
      { label: "Stock & Campus Operations" },
    ],
    "/finance/expenses": [
      { label: "Finance Desk", path: "/finance" },
      { label: "Expense Ledger" },
    ],
    "/finance/payroll": [
      { label: "Finance Desk", path: "/finance" },
      { label: "Teacher Payroll" },
    ],
    "/materials/homework": [
      { label: "Study Materials", path: "/materials" },
      { label: "Homework & Assignments" },
    ],
    "/materials/doubts": [
      { label: "Study Materials", path: "/materials" },
      { label: "Student Doubt Desk" },
    ],
    "/settings/users": [
      { label: "Settings", path: "/settings" },
      { label: "User Accounts & Logins" },
    ],
    "/settings/whatsapp": [
      { label: "Settings", path: "/settings" },
      { label: "WhatsApp Cloud API" },
    ],
    "/settings/activity": [
      { label: "Settings", path: "/settings" },
      { label: "Activity & Audit Log" },
    ],
    "/settings/backup": [
      { label: "Settings", path: "/settings" },
      { label: "Backup & Crisis Recovery" },
    ],
    "/portal/homework": [
      { label: "Student Portal", path: "/portal" },
      { label: "Homework" },
    ],
    "/portal/attendance": [
      { label: "Student Portal", path: "/portal" },
      { label: "Attendance" },
    ],
    "/portal/exams": [
      { label: "Student Portal", path: "/portal" },
      { label: "Exams & Results" },
    ],
    "/portal/fees": [
      { label: "Student Portal", path: "/portal" },
      { label: "Fees & Receipts" },
    ],
    "/portal/materials": [
      { label: "Student Portal", path: "/portal" },
      { label: "Study Materials" },
    ],
    "/portal/timetable": [
      { label: "Student Portal", path: "/portal" },
      { label: "Timetable" },
    ],
    "/portal/doubts": [
      { label: "Student Portal", path: "/portal" },
      { label: "Doubt Desk" },
    ],
    "/portal/badges": [
      { label: "Student Portal", path: "/portal" },
      { label: "Merit Badges" },
    ],
    "/portal/certificates": [
      { label: "Student Portal", path: "/portal" },
      { label: "Certificates" },
    ],
    "/portal/documents": [
      { label: "Student Portal", path: "/portal" },
      { label: "Documents Vault" },
    ],
  };

  if (subRoutes[normalized]) {
    const trail = subRoutes[normalized];
    if (trail[0]?.path === homePath) {
      return trail;
    }
    return [{ label: homeLabel, path: homePath }, ...trail];
  }

  return [{ label: homeLabel, path: homePath }, { label: fallbackTitle }];
}

export function readSidebarCollapsedPref(): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeSidebarCollapsedPref(collapsed: boolean): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    // ignore storage quota / privacy mode errors
  }
}
