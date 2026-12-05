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
      className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-1.5 py-1.5 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
    >
      <div className="grid grid-cols-5 gap-1">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive =
            location.pathname === item.path ||
            (item.path !== "/" && location.pathname.startsWith(item.path));
          return (
            <Link
              key={item.id}
              to={item.path}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl text-[10px] font-bold transition ${
                isActive
                  ? "text-blue-600 bg-blue-50/90"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Icon size={18} />
              <span className="truncate max-w-full">{item.label}</span>
            </Link>
          );
        })}

        <Link
          to="/menu"
          className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl text-[10px] font-bold transition ${
            isMenuActive
              ? "text-blue-600 bg-blue-50/90"
              : "text-slate-500 hover:text-slate-800"
          }`}
        >
          <Menu size={18} />
          <span>Menu</span>
        </Link>
      </div>
    </nav>
  );
};
