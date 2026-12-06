import React from "react";
import { Link, useLocation } from "react-router-dom";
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
  Settings,
  ShieldCheck,
  Menu,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { UserRole } from "../../types";

export interface MobileNavItem {
  id: string;
  label: string;
  path: string;
  icon: LucideIcon;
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
    case "super_admin":
      return [
        { id: "platform", label: "Platform", path: "/platform", icon: ShieldCheck },
        { id: "overview", label: "Home", path: "/dashboard", icon: Home },
        { id: "students", label: "Students", path: "/students", icon: Users },
        { id: "settings", label: "Settings", path: "/settings", icon: Settings },
      ];
    case "owner":
    case "admin":
    default:
      return [
        { id: "home", label: "Home", path: "/dashboard", icon: Home },
        { id: "attendance", label: "Roll Call", path: "/attendance", icon: ClipboardCheck },
        { id: "students", label: "Students", path: "/students", icon: Users },
        { id: "reports", label: "Reports", path: "/reports", icon: FileSpreadsheet },
      ];
  }
}

export interface MobileBottomNavProps {
  userRole: UserRole;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ userRole }) => {
  const location = useLocation();
  const items = getMobileNavItemsForRole(userRole);
  const isMenuActive = location.pathname === "/menu";

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#111c2e]/95 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800 px-1.5 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgba(15,23,42,0.07)] dark:shadow-[0_-6px_24px_rgba(2,6,23,0.5)]"
    >
      <div className="grid grid-cols-5 gap-1 max-w-md mx-auto">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive =
            location.pathname === item.path ||
            (item.path !== "/" && location.pathname.startsWith(item.path));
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
  );
};
