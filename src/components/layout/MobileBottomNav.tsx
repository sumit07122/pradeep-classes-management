import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Home,
  ClipboardCheck,
  BookOpen,
  Clock,
  FolderDown,
  Users,
  FileSpreadsheet,
  IndianRupee,
  Receipt,
  CalendarDays,
  Menu,
  Plus,
  X,
  UserPlus,
  HelpCircle,
  BookCheck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { UserRole } from "../../types";

export interface MobileNavItem {
  id: string;
  label: string;
  path: string;
  icon: LucideIcon;
}

export interface MobileQuickAction {
  id: string;
  label: string;
  description: string;
  path: string;
  icon: LucideIcon;
  toneClass: string;
}

export function getMobileNavItemsForRole(role: UserRole): MobileNavItem[] {
  switch (role) {
    case "student":
      return [
        { id: "home", label: "Home", path: "/portal", icon: Home },
        { id: "diary", label: "Diary", path: "/diary", icon: BookOpen },
        { id: "timetable", label: "Schedule", path: "/timetable", icon: Clock },
        { id: "materials", label: "Materials", path: "/materials", icon: FolderDown },
      ];
    case "teacher":
      return [
        { id: "home", label: "Home", path: "/dashboard", icon: Home },
        { id: "attendance", label: "Roll Call", path: "/attendance", icon: ClipboardCheck },
        { id: "diary", label: "Diary", path: "/diary", icon: BookOpen },
        { id: "exams", label: "Exams", path: "/academics", icon: CalendarDays },
      ];
    case "accountant":
      return [
        { id: "home", label: "Home", path: "/finance", icon: Home },
        { id: "fees", label: "Fees", path: "/fees", icon: IndianRupee },
        { id: "expenses", label: "Expenses", path: "/finance/expenses", icon: Receipt },
        { id: "reports", label: "Reports", path: "/reports", icon: FileSpreadsheet },
      ];
    case "admin":
    case "manager":
    default:
      return [
        { id: "home", label: "Home", path: "/dashboard", icon: Home },
        { id: "attendance", label: "Roll Call", path: "/attendance", icon: ClipboardCheck },
        { id: "students", label: "Students", path: "/students", icon: Users },
        { id: "reports", label: "Reports", path: "/reports", icon: FileSpreadsheet },
      ];
  }
}

export function getMobileQuickActionsForRole(role: UserRole): MobileQuickAction[] {
  switch (role) {
    case "student":
      return [
        {
          id: "qa-doubt",
          label: "Ask a Doubt",
          description: "Post a question to batch faculty",
          path: "/portal/doubts",
          icon: HelpCircle,
          toneClass: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
        },
        {
          id: "qa-hw",
          label: "Homework Tasks",
          description: "Submit pending assignments",
          path: "/portal/homework",
          icon: BookCheck,
          toneClass: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
        },
        {
          id: "qa-fees",
          label: "Fees & Receipts",
          description: "Check dues & download receipts",
          path: "/portal/fees",
          icon: IndianRupee,
          toneClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
        },
      ];
    case "teacher":
      return [
        {
          id: "qa-roll",
          label: "Take Roll Call",
          description: "Mark today's batch attendance",
          path: "/attendance",
          icon: ClipboardCheck,
          toneClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
        },
        {
          id: "qa-diary",
          label: "Log Class Diary",
          description: "Record topics taught & homework",
          path: "/diary",
          icon: BookCheck,
          toneClass: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
        },
        {
          id: "qa-doubts",
          label: "Doubt Desk",
          description: "Reply to pending student questions",
          path: "/materials/doubts",
          icon: HelpCircle,
          toneClass: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
        },
      ];
    case "accountant":
      return [
        {
          id: "qa-collect",
          label: "Collect Tuition Fee",
          description: "Record payment & issue receipt",
          path: "/fees",
          icon: IndianRupee,
          toneClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
        },
        {
          id: "qa-expense",
          label: "Record Expense Voucher",
          description: "Log rent, bills or petty cash",
          path: "/finance/expenses",
          icon: Receipt,
          toneClass: "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
        },
        {
          id: "qa-export",
          label: "Export P&L CSV",
          description: "Open centralized reports hub",
          path: "/reports",
          icon: FileSpreadsheet,
          toneClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300",
        },
      ];
    case "admin":
    case "manager":
    default:
      return [
        {
          id: "qa-roll",
          label: "Mark Attendance",
          description: "Open daily roll call sheet",
          path: "/attendance",
          icon: ClipboardCheck,
          toneClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
        },
        {
          id: "qa-enq",
          label: "Add Walk-In Enquiry",
          description: "Capture prospective student lead",
          path: "/enquiries",
          icon: UserPlus,
          toneClass: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
        },
        {
          id: "qa-collect",
          label: "Fee Desk & Collections",
          description: "Collect dues or send reminders",
          path: "/fees",
          icon: IndianRupee,
          toneClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300",
        },
      ];
  }
}

export interface MobileBottomNavProps {
  userRole: UserRole;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ userRole }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [quickOpen, setQuickOpen] = useState(false);

  const items = getMobileNavItemsForRole(userRole);
  const quickActions = getMobileQuickActionsForRole(userRole);
  const isMenuActive = location.pathname === "/menu";

  return (
    <>
      {/* Mobile Floating Quick Action Button */}
      <div className="md:hidden fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-30">
        {quickOpen && (
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px] z-20"
            onClick={() => setQuickOpen(false)}
            aria-hidden="true"
          />
        )}

        {quickOpen && (
          <div
            role="menu"
            aria-label="Quick actions"
            className="relative z-30 mb-3 w-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111c2e] shadow-xl p-2.5 space-y-1.5"
          >
            <div className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Quick Actions
            </div>
            {quickActions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setQuickOpen(false);
                    navigate(act.path);
                  }}
                  className="w-full min-h-[48px] flex items-center gap-3 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/80 text-left transition"
                >
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${act.toneClass}`}
                  >
                    <Icon size={17} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                      {act.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {act.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={() => setQuickOpen((v) => !v)}
          aria-expanded={quickOpen}
          aria-label={quickOpen ? "Close quick actions" : "Open quick actions"}
          className="relative z-30 ml-auto w-12 h-12 rounded-2xl bg-[#102f50] hover:bg-[#16466f] dark:bg-blue-600 dark:hover:bg-blue-500 text-white shadow-lg border border-white/15 flex items-center justify-center active:scale-95 transition"
        >
          {quickOpen ? <X size={20} /> : <Plus size={22} />}
        </button>
      </div>

      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#111c2e]/95 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800 px-1.5 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgba(15,23,42,0.07)] dark:shadow-[0_-6px_24px_rgba(2,6,23,0.5)]"
      >
        <div className="grid grid-cols-5 gap-1 max-w-md mx-auto">
          {items.map((item) => {
            const Icon = item.icon;
            const exactOnlyPaths = new Set(["/", "/portal", "/finance", "/dashboard", "/menu"]);
            const isActive =
              location.pathname === item.path ||
              (!exactOnlyPaths.has(item.path) && location.pathname.startsWith(item.path));
            return (
              <Link
                key={item.id}
                to={item.path}
                aria-current={isActive ? "page" : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[50px] px-1 py-1.5 rounded-2xl text-[10px] font-bold active:scale-95 transition whitespace-nowrap ${
                  isActive
                    ? "text-[#102f50] bg-blue-50/95 dark:text-blue-300 dark:bg-blue-950/60"
                    : "text-slate-500 hover:text-slate-800 hover:bg-slate-50 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/70"
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-[2.5px] rounded-full bg-[#16466f] dark:bg-blue-400" />
                )}
                <Icon size={20} strokeWidth={isActive ? 2.4 : 1.9} />
                <span className="truncate max-w-full leading-tight tracking-tight">{item.label}</span>
              </Link>
            );
          })}

          <Link
            to="/menu"
            aria-current={isMenuActive ? "page" : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[50px] px-1 py-1.5 rounded-2xl text-[10px] font-bold active:scale-95 transition whitespace-nowrap ${
              isMenuActive
                ? "text-[#102f50] bg-blue-50/95 dark:text-blue-300 dark:bg-blue-950/60"
                : "text-slate-500 hover:text-slate-800 hover:bg-slate-50 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/70"
            }`}
          >
            {isMenuActive && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-[2.5px] rounded-full bg-[#16466f] dark:bg-blue-400" />
            )}
            <Menu size={20} strokeWidth={isMenuActive ? 2.4 : 1.9} />
            <span className="leading-tight tracking-tight">Menu</span>
          </Link>
        </div>
      </nav>
    </>
  );
};
