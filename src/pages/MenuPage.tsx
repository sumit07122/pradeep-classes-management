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
  ShieldCheck,
  Database,
  LogOut,
  ChevronRight,
  Sparkles,
  Search,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { PWAInstallPrompt } from "../components/common/PWAInstallPrompt";
import type { UserRole } from "../types";

interface MenuTile {
  label: string;
  description: string;
  path: string;
  icon: LucideIcon;
  iconBg: string;
  iconColor: string;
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
    title: "Core Workspace",
    subtitle: "Daily attendance, admissions, batches & students",
    items: [
      {
        label: "Platform Admin",
        description: "Multi-tenant platform controls",
        path: "/platform",
        icon: ShieldCheck,
        iconBg: "bg-purple-50",
        iconColor: "text-purple-700",
        roles: ["super_admin"],
      },
      {
        label: "Overview Hub",
        description: "Live metrics & quick actions",
        path: "/dashboard",
        icon: LayoutDashboard,
        iconBg: "bg-blue-50",
        iconColor: "text-blue-700",
        roles: ["super_admin", "owner", "admin", "teacher"],
      },
      {
        label: "Student Portal",
        description: "Attendance, fees, exams & doubts",
        path: "/portal",
        icon: Sparkles,
        iconBg: "bg-indigo-50",
        iconColor: "text-indigo-700",
        roles: ["student"],
      },
      {
        label: "Students",
        description: "Admissions, profiles & transfers",
        path: "/students",
        icon: Users,
        iconBg: "bg-sky-50",
        iconColor: "text-sky-700",
        roles: ["super_admin", "owner", "admin"],
      },
      {
        label: "Admission Enquiries",
        description: "Website, walk-in & referral leads",
        path: "/enquiries",
        icon: UserPlus,
        iconBg: "bg-indigo-50",
        iconColor: "text-indigo-700",
        roles: ["super_admin", "owner", "admin"],
      },
      {
        label: "Teachers",
        description: "Faculty profiles & assignments",
        path: "/teachers",
        icon: GraduationCap,
        iconBg: "bg-violet-50",
        iconColor: "text-violet-700",
        roles: ["super_admin", "owner", "admin"],
      },
      {
        label: "Batches & Courses",
        description: "Class sections, rooms & subjects",
        path: "/batches",
        icon: BookOpen,
        iconBg: "bg-amber-50",
        iconColor: "text-amber-700",
        roles: ["super_admin", "owner", "admin", "teacher"],
      },
      {
        label: "Attendance",
        description: "Daily roll call & defaulter alerts",
        path: "/attendance",
        icon: ClipboardCheck,
        iconBg: "bg-emerald-50",
        iconColor: "text-emerald-700",
        roles: ["super_admin", "owner", "admin", "teacher"],
      },
    ],
  },
  {
    id: "academics",
    title: "Academics & Learning",
    subtitle: "Exams, class diary, schedules & study resources",
    items: [
      {
        label: "Exams & Marks",
        description: "Tests, marks entry & scorecards",
        path: "/academics",
        icon: CalendarDays,
        iconBg: "bg-purple-50",
        iconColor: "text-purple-700",
        roles: ["super_admin", "owner", "admin", "teacher"],
      },
      {
        label: "Class Diary & Syllabus",
        description: "Daily topics covered & progress",
        path: "/diary",
        icon: BookOpen,
        iconBg: "bg-sky-50",
        iconColor: "text-sky-700",
        roles: ["super_admin", "owner", "admin", "teacher", "student"],
      },
      {
        label: "Timetable",
        description: "Weekly class slots & rooms",
        path: "/timetable",
        icon: Clock,
        iconBg: "bg-blue-50",
        iconColor: "text-blue-700",
        roles: ["super_admin", "owner", "admin", "teacher", "student"],
      },
      {
        label: "Study Materials",
        description: "Notes, homework & doubt inbox",
        path: "/materials",
        icon: FolderDown,
        iconBg: "bg-indigo-50",
        iconColor: "text-indigo-700",
        roles: ["super_admin", "owner", "admin", "teacher", "student"],
      },
      {
        label: "Announcements",
        description: "Broadcasts & WhatsApp queue",
        path: "/announcements",
        icon: Bell,
        iconBg: "bg-rose-50",
        iconColor: "text-rose-700",
        roles: ["super_admin", "owner", "admin", "teacher", "student"],
      },
    ],
  },
  {
    id: "finance",
    title: "Finance & Accounts",
    subtitle: "Fee collections, expenses, payroll & cashflow",
    items: [
      {
        label: "Finance Executive Desk",
        description: "Cash, profit, leads & stock ops",
        path: "/finance",
        icon: TrendingUp,
        iconBg: "bg-emerald-50",
        iconColor: "text-emerald-700",
        roles: ["accountant"],
      },
      {
        label: "Fee Records & Collections",
        description: "Invoices, receipts & dues",
        path: "/fees",
        icon: IndianRupee,
        iconBg: "bg-green-50",
        iconColor: "text-green-700",
        roles: ["accountant"],
      },
      {
        label: "Expense Ledger",
        description: "Operational expenses & audits",
        path: "/finance/expenses",
        icon: Receipt,
        iconBg: "bg-rose-50",
        iconColor: "text-rose-700",
        roles: ["accountant"],
      },
      {
        label: "Teacher Payroll",
        description: "Faculty salaries & slips",
        path: "/finance/payroll",
        icon: Briefcase,
        iconBg: "bg-teal-50",
        iconColor: "text-teal-700",
        roles: ["accountant"],
      },
      {
        label: "Reports & Export",
        description: "Attendance & institute exports",
        path: "/reports",
        icon: FileSpreadsheet,
        iconBg: "bg-amber-50",
        iconColor: "text-amber-700",
        roles: ["super_admin", "owner", "admin", "accountant"],
      },
    ],
  },
  {
    id: "system",
    title: "System & Settings",
    subtitle: "Profile, institute preferences & data tools",
    items: [
      {
        label: "Data Migration",
        description: "Bulk onboarding & imports",
        path: "/migration",
        icon: Database,
        iconBg: "bg-slate-100",
        iconColor: "text-slate-700",
        roles: ["super_admin"],
      },
      {
        label: "Settings & Profile",
        description: "Password, institute & WhatsApp",
        path: "/settings",
        icon: Settings,
        iconBg: "bg-slate-100",
        iconColor: "text-slate-700",
        roles: ["super_admin", "owner", "admin", "accountant", "teacher", "student"],
      },
    ],
  },
];

export const MenuPage: React.FC = () => {
  const { role, user, signOut } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const displayName = user?.full_name || "Institute User";
  const q = searchQuery.trim().toLowerCase();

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
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Top Bento Identity & Quick Actions Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/logo.webp"
              alt="Pradeep Classes"
              className="w-12 h-12 rounded-2xl object-contain border border-slate-200 bg-white p-1 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-blue-600">
                All Modules &amp; Directory
              </div>
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 truncate font-['Manrope']">
                {displayName}
              </h1>
              <p className="text-xs text-slate-500 capitalize">
                Signed in as <strong className="text-slate-700">{role.replace("_", " ")}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallPrompt />
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-extrabold transition"
            >
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-4 bg-gradient-to-br from-[#102f50] to-[#1d5284] rounded-2xl p-4 sm:p-5 text-white shadow-sm flex flex-col justify-between gap-2">
          <div className="text-[10px] font-extrabold uppercase tracking-widest text-amber-300">
            Need Assistance?
          </div>
          <p className="text-xs text-slate-200 leading-relaxed">
            Contact Pradeep Classes Administration Desk at{" "}
            <strong className="text-white">+91 81261 80408</strong> for batch or account help.
          </p>
          <Link
            to="/settings"
            className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-300 hover:underline self-start"
          >
            <span>Manage Profile &amp; Security</span>
            <ChevronRight size={14} />
          </Link>
        </div>
      </div>

      {/* Instant Module Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3 flex items-center gap-2.5">
        <Search size={17} className="text-slate-400 shrink-0 ml-1" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search any module... (e.g. Attendance, Fees, Diary, Enquiries, Settings)"
          className="w-full text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 bg-transparent focus:outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className="text-xs font-bold text-slate-500 hover:text-slate-800 px-2 py-1 rounded-lg bg-slate-100"
          >
            Clear
          </button>
        )}
      </div>

      {/* Bento Directory Grid */}
      {visibleGroups.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-10 text-center text-xs text-slate-500">
          No modules matched <strong className="text-slate-800">"{searchQuery}"</strong>.
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visibleGroups.map((group) => (
          <section
            key={group.id}
            className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-3.5"
          >
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                {group.title}
              </h2>
              <p className="text-xs text-slate-500">{group.subtitle}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className="group flex items-center gap-3 p-3 rounded-xl border border-slate-100 hover:border-blue-200 hover:bg-slate-50/80 transition"
                  >
                    <span
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${item.iconBg} ${item.iconColor}`}
                    >
                      <Icon size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-extrabold text-slate-900 truncate">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {item.description}
                      </div>
                    </div>
                    <ChevronRight
                      size={14}
                      className="text-slate-300 group-hover:text-blue-600 shrink-0 transition"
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
