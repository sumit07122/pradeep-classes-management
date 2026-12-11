import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  UserPlus,
  GraduationCap,
  BookOpen,
  ClipboardCheck,
  IndianRupee,
  Receipt,
  Briefcase,
  TrendingUp,
  CalendarDays,
  Clock,
  FolderDown,
  Bell,
  FileSpreadsheet,
  Settings,
  Database,
  LogOut,
  ChevronRight,
  Sparkles,
  Search,
  Wallet,
  Layers,
  Activity,
  MessageSquare,
  FileText,
  HelpCircle,
  Award,
  Download,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { ThemeToggle } from "../components/common/ThemeToggle";
import type { UserRole } from "../types";
import { getRoleSpecification } from "../utils/roleCapabilities";

interface MenuTile {
  label: string;
  description: string;
  path: string;
  icon: LucideIcon;
  iconBg: string;
  iconColor: string;
  badge?: string;
  roles: UserRole[];
}

interface MenuGroup {
  id: string;
  title: string;
  subtitle: string;
  items: MenuTile[];
}

const MENU_GROUPS: MenuGroup[] = [
  {
    id: "core",
    title: "Core Campus Operations",
    subtitle: "Daily attendance, admissions, batches, faculty & students",
    items: [
      {
        label: "Overview Hub",
        description: "Live KPIs, batches & quick actions",
        path: "/dashboard",
        icon: LayoutDashboard,
        iconBg: "bg-blue-50 dark:bg-blue-950/60",
        iconColor: "text-blue-700 dark:text-blue-300",
        roles: ["admin", "manager", "teacher"],
      },
      {
        label: "Students Directory",
        description: "Admissions, profiles & transfers",
        path: "/students",
        icon: Users,
        iconBg: "bg-sky-50 dark:bg-sky-950/60",
        iconColor: "text-sky-700 dark:text-sky-300",
        roles: ["admin", "manager"],
      },
      {
        label: "Admission Enquiries",
        description: "Website, walk-in & demo leads",
        path: "/enquiries",
        icon: UserPlus,
        iconBg: "bg-indigo-50 dark:bg-indigo-950/60",
        iconColor: "text-indigo-700 dark:text-indigo-300",
        roles: ["admin", "manager"],
      },
      {
        label: "Teachers & Faculty",
        description: "Faculty profiles & subjects",
        path: "/teachers",
        icon: GraduationCap,
        iconBg: "bg-violet-50 dark:bg-violet-950/60",
        iconColor: "text-violet-700 dark:text-violet-300",
        roles: ["admin", "manager"],
      },
      {
        label: "Batches & Courses",
        description: "Class sections, rooms & timings",
        path: "/batches",
        icon: BookOpen,
        iconBg: "bg-amber-50 dark:bg-amber-950/60",
        iconColor: "text-amber-700 dark:text-amber-300",
        roles: ["admin", "manager", "teacher"],
      },
      {
        label: "Attendance Register",
        description: "Daily roll call & defaulter alerts",
        path: "/attendance",
        icon: ClipboardCheck,
        iconBg: "bg-emerald-50 dark:bg-emerald-950/60",
        iconColor: "text-emerald-700 dark:text-emerald-300",
        roles: ["admin", "manager", "teacher"],
      },
      {
        label: "Announcements & Alerts",
        description: "Campus notices & broadcasts",
        path: "/announcements",
        icon: Bell,
        iconBg: "bg-rose-50 dark:bg-rose-950/60",
        iconColor: "text-rose-700 dark:text-rose-300",
        roles: ["admin", "manager", "teacher", "student"],
      },
      {
        label: "Finance & Accounts Dashboard",
        description: "Open Finance Dashboard & all 8 dedicated ledgers",
        path: "/finance",
        icon: IndianRupee,
        iconBg: "bg-emerald-50 dark:bg-emerald-950/60",
        iconColor: "text-emerald-700 dark:text-emerald-300",
        badge: "FINANCE DESK",
        roles: ["admin", "accountant"],
      },
    ],
  },
  {
    id: "academics",
    title: "Academics, Learning & Doubt Desk",
    subtitle: "Dedicated pages for exams, diary, notes, homework & student doubts",
    items: [
      {
        label: "Exams & Marks",
        description: "Tests, marks entry & scorecards",
        path: "/academics",
        icon: CalendarDays,
        iconBg: "bg-purple-50 dark:bg-purple-950/60",
        iconColor: "text-purple-700 dark:text-purple-300",
        roles: ["admin", "manager", "teacher"],
      },
      {
        label: "Class Diary & Syllabus",
        description: "Daily lecture topics & progress",
        path: "/diary",
        icon: BookOpen,
        iconBg: "bg-sky-50 dark:bg-sky-950/60",
        iconColor: "text-sky-700 dark:text-sky-300",
        roles: ["admin", "manager", "teacher", "student"],
      },
      {
        label: "Class Timetable",
        description: "Weekly class slots & rooms",
        path: "/timetable",
        icon: Clock,
        iconBg: "bg-blue-50 dark:bg-blue-950/60",
        iconColor: "text-blue-700 dark:text-blue-300",
        roles: ["admin", "manager", "teacher", "student"],
      },
      {
        label: "Study Materials & Notes",
        description: "Chapter PDFs, PYQs & formulas",
        path: "/materials",
        icon: FolderDown,
        iconBg: "bg-indigo-50 dark:bg-indigo-950/60",
        iconColor: "text-indigo-700 dark:text-indigo-300",
        roles: ["admin", "manager", "teacher", "student"],
      },
      {
        label: "Homework & Assignments",
        description: "Daily exercises & due dates",
        path: "/materials/homework",
        icon: FileText,
        iconBg: "bg-amber-50 dark:bg-amber-950/60",
        iconColor: "text-amber-700 dark:text-amber-300",
        roles: ["admin", "manager", "teacher", "student"],
      },
      {
        label: "Student Doubt Desk",
        description: "Subject queries & faculty answers",
        path: "/materials/doubts",
        icon: HelpCircle,
        iconBg: "bg-teal-50 dark:bg-teal-950/60",
        iconColor: "text-teal-700 dark:text-teal-300",
        roles: ["admin", "manager", "teacher", "student"],
      },
    ],
  },
  {
    id: "finance",
    title: "Finance, Accounts & Dedicated Ledgers",
    subtitle: "Dedicated pages for P&L, cash counter, sales leads, stock ops, fees & payroll",
    items: [
      {
        label: "Finance Overview & P&L",
        description: "Executive P&L, charts & dues",
        path: "/finance",
        icon: TrendingUp,
        iconBg: "bg-emerald-50 dark:bg-emerald-950/60",
        iconColor: "text-emerald-700 dark:text-emerald-300",
        roles: ["admin", "accountant"],
      },
      {
        label: "Cash & Profit Desk",
        description: "Daily physical cash & UPI tally",
        path: "/finance/cash-profit",
        icon: Wallet,
        iconBg: "bg-indigo-50 dark:bg-indigo-950/60",
        iconColor: "text-indigo-700 dark:text-indigo-300",
        roles: ["admin", "accountant"],
      },
      {
        label: "Sales & Leads CRM",
        description: "Walk-in conversions & revenue",
        path: "/finance/sales-leads",
        icon: Users,
        iconBg: "bg-sky-50 dark:bg-sky-950/60",
        iconColor: "text-sky-700 dark:text-sky-300",
        roles: ["admin", "accountant"],
      },
      {
        label: "Stock & Campus Ops",
        description: "Inventory, books & maintenance",
        path: "/finance/stock-ops",
        icon: Layers,
        iconBg: "bg-purple-50 dark:bg-purple-950/60",
        iconColor: "text-purple-700 dark:text-purple-300",
        roles: ["admin", "accountant"],
      },
      {
        label: "Fee Records & Collections",
        description: "Invoices, receipts & concessions",
        path: "/fees",
        icon: IndianRupee,
        iconBg: "bg-green-50 dark:bg-green-950/60",
        iconColor: "text-green-700 dark:text-green-300",
        roles: ["admin", "accountant"],
      },
      {
        label: "Expense & Income Ledger",
        description: "Vouchers, bills & direct income",
        path: "/finance/expenses",
        icon: Receipt,
        iconBg: "bg-rose-50 dark:bg-rose-950/60",
        iconColor: "text-rose-700 dark:text-rose-300",
        roles: ["admin", "accountant"],
      },
      {
        label: "Teacher Payroll",
        description: "Faculty salaries & disbursements",
        path: "/finance/payroll",
        icon: Briefcase,
        iconBg: "bg-teal-50 dark:bg-teal-950/60",
        iconColor: "text-teal-700 dark:text-teal-300",
        roles: ["admin", "accountant"],
      },
      {
        label: "Export & Data Hub",
        description: "All CSV & P&L exports in one place",
        path: "/reports",
        icon: FileSpreadsheet,
        iconBg: "bg-amber-50 dark:bg-amber-950/60",
        iconColor: "text-amber-700 dark:text-amber-300",
        badge: "ALL EXPORTS",
        roles: ["admin", "accountant"],
      },
    ],
  },
  {
    id: "student_portal",
    title: "Student Portal Dedicated Pages",
    subtitle: "Direct access to every student academic, fee, and achievement tab",
    items: [
      {
        label: "Student Portal Home",
        description: "Overview, streak & today's classes",
        path: "/portal",
        icon: Sparkles,
        iconBg: "bg-indigo-50 dark:bg-indigo-950/60",
        iconColor: "text-indigo-700 dark:text-indigo-300",
        roles: ["student"],
      },
      {
        label: "My Homework",
        description: "Pending & submitted assignments",
        path: "/portal/homework",
        icon: FileText,
        iconBg: "bg-amber-50 dark:bg-amber-950/60",
        iconColor: "text-amber-700 dark:text-amber-300",
        roles: ["student"],
      },
      {
        label: "My Attendance",
        description: "Daily check-in & monthly rate",
        path: "/portal/attendance",
        icon: ClipboardCheck,
        iconBg: "bg-emerald-50 dark:bg-emerald-950/60",
        iconColor: "text-emerald-700 dark:text-emerald-300",
        roles: ["student"],
      },
      {
        label: "My Exams & Report Cards",
        description: "Weekly test marks & ranks",
        path: "/portal/exams",
        icon: Award,
        iconBg: "bg-purple-50 dark:bg-purple-950/60",
        iconColor: "text-purple-700 dark:text-purple-300",
        roles: ["student"],
      },
      {
        label: "My Fees & Receipts",
        description: "Digital receipts & fee ledger",
        path: "/portal/fees",
        icon: IndianRupee,
        iconBg: "bg-green-50 dark:bg-green-950/60",
        iconColor: "text-green-700 dark:text-green-300",
        roles: ["student"],
      },
      {
        label: "My Study Notes",
        description: "Download chapter PDFs & PYQs",
        path: "/portal/materials",
        icon: FolderDown,
        iconBg: "bg-blue-50 dark:bg-blue-950/60",
        iconColor: "text-blue-700 dark:text-blue-300",
        roles: ["student"],
      },
      {
        label: "Ask a Doubt",
        description: "Submit questions to faculty",
        path: "/portal/doubts",
        icon: HelpCircle,
        iconBg: "bg-teal-50 dark:bg-teal-950/60",
        iconColor: "text-teal-700 dark:text-teal-300",
        roles: ["student"],
      },
      {
        label: "Merit Badges & Awards",
        description: "Academic streaks & awards",
        path: "/portal/badges",
        icon: Award,
        iconBg: "bg-rose-50 dark:bg-rose-950/60",
        iconColor: "text-rose-700 dark:text-rose-300",
        roles: ["student"],
      },
      {
        label: "My Class Timetable",
        description: "Daily batch schedule & slots",
        path: "/portal/timetable",
        icon: Clock,
        iconBg: "bg-indigo-50 dark:bg-indigo-950/60",
        iconColor: "text-indigo-700 dark:text-indigo-300",
        roles: ["student"],
      },
      {
        label: "Certificates",
        description: "Earned course & merit certificates",
        path: "/portal/certificates",
        icon: Award,
        iconBg: "bg-amber-50 dark:bg-amber-950/60",
        iconColor: "text-amber-700 dark:text-amber-300",
        roles: ["student"],
      },
      {
        label: "My Documents & ID",
        description: "Digital ID card & study receipts",
        path: "/portal/documents",
        icon: FileText,
        iconBg: "bg-slate-100 dark:bg-slate-800",
        iconColor: "text-slate-700 dark:text-slate-200",
        roles: ["student"],
      },
    ],
  },
  {
    id: "system",
    title: "System, Security & Administration",
    subtitle: "Dedicated pages for profile security, user logins, WhatsApp & audit logs",
    items: [
      {
        label: "My Profile & Password",
        description: "Account details & security",
        path: "/settings",
        icon: Settings,
        iconBg: "bg-slate-100 dark:bg-slate-800",
        iconColor: "text-slate-700 dark:text-slate-200",
        roles: ["admin", "manager", "accountant", "teacher", "student"],
      },
      {
        label: "User Accounts & Logins",
        description: "Manage student & staff logins",
        path: "/settings/users",
        icon: Users,
        iconBg: "bg-blue-50 dark:bg-blue-950/60",
        iconColor: "text-blue-700 dark:text-blue-300",
        roles: ["admin", "manager"],
      },
      {
        label: "WhatsApp Cloud API",
        description: "Automated parent notifications",
        path: "/settings/whatsapp",
        icon: MessageSquare,
        iconBg: "bg-emerald-50 dark:bg-emerald-950/60",
        iconColor: "text-emerald-700 dark:text-emerald-300",
        roles: ["admin"],
      },
      {
        label: "Activity & Audit Log",
        description: "Immutable security & staff log",
        path: "/settings/activity",
        icon: Activity,
        iconBg: "bg-amber-50 dark:bg-amber-950/60",
        iconColor: "text-amber-700 dark:text-amber-300",
        roles: ["admin"],
      },
      {
        label: "Backup & Recovery",
        description: "Encrypted database snapshots",
        path: "/settings/backup",
        icon: Database,
        iconBg: "bg-purple-50 dark:bg-purple-950/60",
        iconColor: "text-purple-700 dark:text-purple-300",
        roles: ["admin"],
      },
      {
        label: "Data Migration",
        description: "Bulk onboarding & imports",
        path: "/migration",
        icon: Database,
        iconBg: "bg-slate-100 dark:bg-slate-800",
        iconColor: "text-slate-700 dark:text-slate-200",
        roles: ["admin"],
      },
    ],
  },
];

export const MenuPage: React.FC = () => {
  const { role, user, signOut } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const displayName = user?.full_name || "Institute User";
  const q = searchQuery.trim().toLowerCase();
  const roleSpec = getRoleSpecification(role);

  const canExport = ["admin", "manager", "accountant"].includes(role);

  const visibleGroups = MENU_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter(
      (item) =>
        item.roles.includes(role) &&
        (!q ||
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q))
    ),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-12">
      {/* Top Bento Identity & Quick Actions Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/logo.webp"
              alt="Pradeep Classes"
              width={48}
              height={48}
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-2xl object-contain border border-slate-200 dark:border-slate-700 bg-white p-1 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-[#16466f] dark:text-blue-400">
                  {roleSpec.displayTitle}
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-blue-50 text-[#16466f] border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800">
                  {roleSpec.shortBadge}
                </span>
              </div>
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 truncate font-['Manrope']">
                {displayName}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {roleSpec.scopeSummary}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
            <ThemeToggle variant="labeled" />
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new CustomEvent("pc:refresh"));
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 sm:h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold active:scale-95 transition whitespace-nowrap"
            >
              <span>Sync Data</span>
            </button>
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 sm:h-10 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-950/80 text-rose-700 dark:text-rose-300 text-xs font-bold active:scale-95 transition whitespace-nowrap"
            >
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Centralized Export Hub Spotlight Banner (or Profile Security Card for Teacher/Student) */}
        {canExport ? (
          <Link
            to="/reports"
            className="lg:col-span-4 bg-gradient-to-br from-[#102f50] via-[#16466f] to-[#1d5284] dark:from-[#0f1d33] dark:to-[#172e4f] dark:border dark:border-slate-800 rounded-2xl p-5 text-white shadow-sm hover:shadow-md transition-all duration-200 flex flex-col justify-between gap-2.5 group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/40 text-[11px] font-extrabold text-amber-300 tracking-wide">
                <Download size={12} />
                CENTRALIZED EXPORT HUB
              </span>
              <FileSpreadsheet size={18} className="text-amber-300 shrink-0" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white font-['Manrope']">
                Export All CSVs &amp; P&amp;L Statements
              </h2>
              <p className="text-xs text-slate-200 mt-0.5 leading-relaxed">
                Download Student Roster, Fee Ledger, Attendance Roll, Defaulters, Financial P&amp;L, and Audit Logs from one tab.
              </p>
            </div>
            <div className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-300 group-hover:translate-x-0.5 transition">
              <span>Open Export &amp; Reports Hub</span>
              <ChevronRight size={14} />
            </div>
          </Link>
        ) : (
          <div className="lg:col-span-4 bg-gradient-to-br from-[#102f50] to-[#1d5284] dark:from-[#0f1d33] dark:to-[#172e4f] dark:border dark:border-slate-800 rounded-2xl p-5 text-white shadow-sm flex flex-col justify-between gap-2.5">
            <div className="text-xs font-bold text-amber-300">
              Account &amp; Campus Support
            </div>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              Reach Pradeep Classes Reception at{" "}
              <a href="tel:+918126180408" className="font-bold text-white underline underline-offset-2">
                +91 81261 80408
              </a>{" "}
              for schedule or portal assistance.
            </p>
            <Link
              to="/settings"
              className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-300 hover:underline self-start py-1"
            >
              <span>Manage Profile &amp; Security</span>
              <ChevronRight size={14} />
            </Link>
          </div>
        )}
      </div>

      {/* Role-Specified Primary Actions Strip */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {roleSpec.shortBadge} • Primary Dashboard Actions &amp; Role Settings
          </div>
          <Link
            to="/settings"
            className="text-xs font-extrabold text-[#16466f] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
          >
            <span>Configure Role Preferences</span>
            <ChevronRight size={13} />
          </Link>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {roleSpec.dashboardActions.map((act) => (
            <Link
              key={act.id}
              to={act.targetPath || roleSpec.primaryDashboardPath}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 hover:border-blue-400 text-xs font-extrabold text-slate-800 dark:text-slate-100 shrink-0 transition"
            >
              <span>{act.label}</span>
              <ChevronRight size={13} className="text-slate-400" />
            </Link>
          ))}
        </div>
      </div>

      {/* Instant Module Search Bar */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm px-4 py-2 flex items-center gap-3">
        <Search size={18} className="text-slate-400 shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search any dedicated page... (Export, Cash & Profit, Attendance, Fees, WhatsApp)"
          className="w-full h-11 sm:h-9 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-transparent focus:outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className="min-h-[36px] px-3 text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition whitespace-nowrap"
          >
            Clear
          </button>
        )}
      </div>

      {/* Bento Directory Grid */}
      {visibleGroups.length === 0 ? (
        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-10 text-center text-xs text-slate-500 dark:text-slate-400">
          No modules matched <strong className="text-slate-800 dark:text-slate-100">"{searchQuery}"</strong>.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleGroups.map((group) => (
            <section
              key={group.id}
              className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
                    {group.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{group.subtitle}</p>
                </div>
                <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                  {group.items.length}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      className="group flex items-center gap-3 p-3 min-h-[62px] rounded-xl border border-slate-200/70 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-slate-50/80 dark:hover:bg-slate-800/60 transition"
                    >
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${item.iconBg} ${item.iconColor}`}
                      >
                        <Icon size={19} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[13px] font-extrabold text-slate-900 dark:text-slate-100 truncate">
                            {item.label}
                          </span>
                          {item.badge && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[9px] font-extrabold shrink-0">
                              {item.badge}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {item.description}
                        </div>
                      </div>
                      <ChevronRight
                        size={16}
                        className="text-slate-300 dark:text-slate-600 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0 transition"
                      />
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
