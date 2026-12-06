import React from "react";
import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  ClipboardCheck,
  IndianRupee,
  BookOpen,
  CalendarDays,
  Clock,
  FolderDown,
  Bell,
  FileSpreadsheet,
  Settings,
  TrendingUp,
  Receipt,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  LogOut,
  UserPlus,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { UserRole } from "../../types";

export interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  userRole: UserRole;
  userName?: string;
  onSignOut: () => void;
}

interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  roles: UserRole[];
  group: "workspace" | "academics" | "finance" | "system";
}

const NAV_ITEMS: NavItem[] = [
  {
    label: "Overview",
    path: "/dashboard",
    icon: LayoutDashboard,
    roles: ["owner", "admin", "teacher"],
    group: "workspace",
  },
  {
    label: "Student Portal",
    path: "/portal",
    icon: LayoutDashboard,
    roles: ["student"],
    group: "workspace",
  },
  {
    label: "Students",
    path: "/students",
    icon: Users,
    roles: ["owner", "admin"],
    group: "workspace",
  },
  {
    label: "Enquiries",
    path: "/enquiries",
    icon: UserPlus,
    roles: ["owner", "admin"],
    group: "workspace",
  },
  {
    label: "Teachers",
    path: "/teachers",
    icon: GraduationCap,
    roles: ["owner", "admin"],
    group: "workspace",
  },
  {
    label: "Batches",
    path: "/batches",
    icon: BookOpen,
    roles: ["owner", "admin", "teacher"],
    group: "academics",
  },
  {
    label: "Attendance",
    path: "/attendance",
    icon: ClipboardCheck,
    roles: ["owner", "admin", "teacher"],
    group: "academics",
  },
  {
    label: "Exams & Marks",
    path: "/academics",
    icon: CalendarDays,
    roles: ["owner", "admin", "teacher"],
    group: "academics",
  },
  {
    label: "Class Diary",
    path: "/diary",
    icon: BookOpen,
    roles: ["owner", "admin", "teacher", "student"],
    group: "academics",
  },
  {
    label: "Timetable",
    path: "/timetable",
    icon: Clock,
    roles: ["owner", "admin", "teacher", "student"],
    group: "academics",
  },
  {
    label: "Study Materials",
    path: "/materials",
    icon: FolderDown,
    roles: ["owner", "admin", "teacher", "student"],
    group: "academics",
  },
  {
    label: "Announcements",
    path: "/announcements",
    icon: Bell,
    roles: ["owner", "admin", "teacher", "student"],
    group: "academics",
  },
  {
    label: "Finance Desk",
    path: "/finance",
    icon: TrendingUp,
    roles: ["owner", "admin", "accountant"],
    group: "finance",
  },
  {
    label: "Fee Records",
    path: "/fees",
    icon: IndianRupee,
    roles: ["owner", "admin", "accountant"],
    group: "finance",
  },
  {
    label: "Expense Ledger",
    path: "/finance/expenses",
    icon: Receipt,
    roles: ["owner", "admin", "accountant"],
    group: "finance",
  },
  {
    label: "Payroll",
    path: "/finance/payroll",
    icon: Briefcase,
    roles: ["owner", "admin", "accountant"],
    group: "finance",
  },
  {
    label: "Reports & Export",
    path: "/reports",
    icon: FileSpreadsheet,
    roles: ["owner", "admin", "accountant"],
    group: "finance",
  },
  {
    label: "Settings",
    path: "/settings",
    icon: Settings,
    roles: ["owner", "admin", "accountant", "teacher", "student"],
    group: "system",
  },
];

const GROUP_LABELS: Record<NavItem["group"], string> = {
  workspace: "Workspace",
  academics: "Academics",
  finance: "Finance & Exports",
  system: "System",
};

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  isCollapsed = false,
  onToggleCollapse,
  userRole,
  userName = "Administrator",
  onSignOut,
}) => {
  const location = useLocation();
  const allowedNav = NAV_ITEMS.filter((item) => item.roles.includes(userRole));
  const homePath =
    userRole === "student"
      ? "/portal"
      : userRole === "accountant"
        ? "/finance"
        : "/dashboard";

  const groups: NavItem["group"][] = ["workspace", "academics", "finance", "system"];

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-[1px] md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary Sidebar Navigation"
        className={`sidebar ${isOpen ? "sidebar-open" : ""} ${
          isCollapsed ? "sidebar-collapsed" : ""
        } flex flex-col justify-between overflow-y-auto overflow-x-hidden select-none`}
      >
        <div>
          {/* Brand Header */}
          <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[var(--sidebar-border)]">
            <Link
              to={homePath}
              onClick={onClose}
              className={`brand hover:opacity-95 transition cursor-pointer min-w-0 ${
                isCollapsed ? "md:justify-center md:w-full" : "flex-1"
              }`}
              title="Pradeep Classes"
            >
              <img
                src="/logo.webp"
                alt="Pradeep Classes"
                width={34}
                height={34}
                className="w-8 h-8 object-contain rounded-lg bg-white p-0.5 shadow-sm border border-slate-200/70 shrink-0"
              />
              <div className={`overflow-hidden ${isCollapsed ? "md:hidden" : ""}`}>
                <strong className="truncate">Pradeep Classes</strong>
                <span>COACHING ERP</span>
              </div>
            </Link>

            <button
              type="button"
              className="sidebar-close-btn p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-[var(--sidebar-hover)] transition shrink-0"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (onToggleCollapse && typeof window !== "undefined" && window.innerWidth >= 768) {
                  onToggleCollapse();
                } else {
                  onClose();
                }
              }}
              title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
              aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              <span className="md:hidden">
                <X size={17} />
              </span>
              <span className="hidden md:inline-flex">
                {isCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
              </span>
            </button>
          </div>

          {/* Grouped Navigation */}
          <div className="space-y-4">
            {groups.map((groupKey) => {
              const items = allowedNav.filter((i) => i.group === groupKey);
              if (items.length === 0) return null;
              return (
                <div key={groupKey}>
                  <div
                    className={`nav-caption uppercase ${
                      isCollapsed ? "md:hidden" : ""
                    }`}
                  >
                    {GROUP_LABELS[groupKey]}
                  </div>
                  <nav className="space-y-0.5">
                    {items.map((item) => {
                      const isExact = location.pathname === item.path;
                      const hasMoreSpecificMatch = allowedNav.some(
                        (other) =>
                          other.path !== item.path &&
                          other.path.startsWith(item.path) &&
                          location.pathname.startsWith(other.path)
                      );
                      const isActive =
                        isExact ||
                        (!hasMoreSpecificMatch &&
                          item.path !== "/dashboard" &&
                          item.path !== "/" &&
                          location.pathname.startsWith(item.path + "/"));
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.path}
                          to={item.path}
                          onClick={onClose}
                          title={isCollapsed ? item.label : undefined}
                          aria-current={isActive ? "page" : undefined}
                          className={`nav-item ${isActive ? "active" : ""} ${
                            isCollapsed ? "md:justify-center md:px-0" : ""
                          }`}
                        >
                          <Icon size={17} className="shrink-0" />
                          <span className={`truncate ${isCollapsed ? "md:hidden" : ""}`}>
                            {item.label}
                          </span>
                        </Link>
                      );
                    })}
                  </nav>
                </div>
              );
            })}
          </div>
        </div>

        {/* Sidebar Footer */}
        <div className="sidebar-bottom pt-4">
          <div
            className={`profile mt-2 pt-3 border-t border-[var(--sidebar-border)] ${
              isCollapsed ? "md:flex-col md:gap-2 md:justify-center" : ""
            }`}
          >
            <div className="profile-avatar shrink-0">
              {userName
                .split(" ")
                .map((w) => w[0])
                .slice(0, 2)
                .join("")
                .toUpperCase()}
            </div>
            <div className={`overflow-hidden min-w-0 ${isCollapsed ? "md:hidden" : ""}`}>
              <b className="truncate">{userName}</b>
              <small className="capitalize text-slate-300 font-medium">{userRole}</small>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className={`text-slate-300 hover:text-rose-300 p-1.5 rounded-lg hover:bg-[var(--sidebar-hover)] transition shrink-0 ${
                isCollapsed ? "md:ml-0" : "ml-auto"
              }`}
              title="Sign Out"
              aria-label="Sign Out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
