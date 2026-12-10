import React, { useState, useEffect, useContext } from "react";
import { Link, useInRouterContext, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutGrid,
  CalendarDays,
  Bell,
  LogOut,
  Settings,
  RefreshCw,
  Search,
} from "lucide-react";
import type { UserRole } from "../../types";
import { NotificationDrawer } from "./NotificationDrawer";
import { GlobalQuickSearchModal } from "./GlobalQuickSearchModal";
import { ThemeToggle } from "../common/ThemeToggle";
import { AuthContext } from "../../context/AuthContext";
import { resolveWorkspacePath } from "../../utils/financeHelpers";
import {
  notificationService,
  getReadNotificationIds,
} from "../../services/notificationService";

export interface TopbarProps {
  pageTitle: string;
  userRole: UserRole;
  userName?: string;
  onSignOut: () => void;
}

interface SafeNavLinkProps {
  to: string;
  inRouter: boolean;
  className?: string;
  title?: string;
  "aria-label"?: string;
  children: React.ReactNode;
}

const SafeNavLink: React.FC<SafeNavLinkProps> = ({
  to,
  inRouter,
  className,
  title,
  "aria-label": ariaLabel,
  children,
}) => {
  if (inRouter) {
    return (
      <Link to={to} className={className} title={title} aria-label={ariaLabel}>
        {children}
      </Link>
    );
  }
  return (
    <a href={to} className={className} title={title} aria-label={ariaLabel}>
      {children}
    </a>
  );
};

interface TopbarContentProps extends TopbarProps {
  pathname: string;
  inRouter: boolean;
  onNavigate?: (path: string) => void;
}

const TopbarContent: React.FC<TopbarContentProps> = ({
  pageTitle,
  userRole,
  userName = "Administrator",
  onSignOut,
  pathname,
  inRouter,
  onNavigate,
}) => {
  const authCtx = useContext(AuthContext);
  const user = authCtx?.user ?? null;
  const impersonation = authCtx?.impersonation ?? null;
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSwitchingRole, setIsSwitchingRole] = useState(false);

  const isStaff = userRole !== "student";
  const canSwitchRoles =
    Boolean(authCtx?.switchRole) &&
    (userRole === "owner" || userRole === "admin" || Boolean(impersonation));

  const handleRoleChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nextRole = e.target.value as UserRole;
    if (!authCtx?.switchRole || nextRole === userRole || isSwitchingRole) return;
    setIsSwitchingRole(true);
    try {
      const res = await authCtx.switchRole(nextRole);
      if (res.success) {
        const dest = resolveWorkspacePath(res.role || nextRole);
        if (onNavigate) {
          onNavigate(dest);
        }
      }
    } finally {
      setIsSwitchingRole(false);
    }
  };

  useEffect(() => {
    if (!isStaff) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isStaff]);

  const homePath =
    userRole === "student"
      ? "/portal"
      : userRole === "accountant"
      ? "/finance"
      : "/dashboard";

  const isMenuOpen = pathname === "/menu";

  const handleSoftRefresh = () => {
    setIsRefreshing(true);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("pc:refresh"));
    }
    setTimeout(() => setIsRefreshing(false), 600);
  };

  useEffect(() => {
    let active = true;
    const refreshBadge = async () => {
      const items = await notificationService.fetchForRole(userRole, user?.id);
      if (!active) return;
      const read = getReadNotificationIds(userRole);
      setUnreadCount(items.filter((i) => !read.includes(i.id)).length);
    };
    refreshBadge();
    return () => {
      active = false;
    };
  }, [userRole, user?.id]);

  const todayFormatted = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date());

  const roleBadgeStyles: Record<UserRole, string> = {
    owner:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800",
    admin:
      "bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-800",
    teacher:
      "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800",
    accountant:
      "bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-800",
    student:
      "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800",
  };

  return (
    <header className="topbar sticky top-0 z-20 backdrop-blur-md">
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 pr-2">
        <SafeNavLink
          to={homePath}
          inRouter={inRouter}
          className="flex md:hidden items-center gap-2 shrink-0 group"
          title="Go to Home Hub"
        >
          <img
            src="/logo.webp"
            alt="Pradeep Classes"
            className="w-8 h-8 rounded-lg object-contain border border-slate-200 dark:border-slate-700 bg-white p-0.5 shadow-sm"
          />
        </SafeNavLink>

        {/* All-Modules Directory (/menu) toggle */}
        <SafeNavLink
          to={isMenuOpen ? homePath : "/menu"}
          inRouter={inRouter}
          className={`flex w-9 h-9 rounded-lg border items-center justify-center transition shrink-0 ${
            isMenuOpen
              ? "bg-[#16466f] border-[#16466f] text-white shadow-sm"
              : "bg-slate-50 border-slate-200 text-[#1b436c] hover:bg-blue-50 hover:border-blue-200 dark:bg-slate-800/80 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:border-slate-600"
          }`}
          aria-label={isMenuOpen ? "Back to Home Hub" : "Open All Modules Menu"}
          title={isMenuOpen ? "Back to Home Hub" : "All Modules Menu"}
        >
          <LayoutGrid size={16} />
        </SafeNavLink>

        <div className="md:hidden font-extrabold text-[15px] text-slate-900 dark:text-slate-100 truncate tracking-tight font-['Manrope']">
          {pageTitle === "Student Academic Portal" ? "Student Portal" : pageTitle}
        </div>
        <div className="breadcrumb hidden md:flex items-center truncate">
          <span className="text-slate-400">Workspace</span>
          <span>/</span>
          <b className="truncate font-['Manrope']">{pageTitle}</b>
        </div>
      </div>

      <div className="top-actions flex items-center gap-1.5 sm:gap-2 shrink-0">
        <div className="today hidden xl:flex">
          <CalendarDays size={14} />
          <span>{todayFormatted}</span>
        </div>

        <ThemeToggle className="w-9 h-9" />

        {isStaff && (
          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-[#16466f] dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800 dark:hover:border-slate-600 dark:text-slate-200 flex items-center justify-center active:scale-95 transition shrink-0"
            aria-label="Quick search"
            title="Quick Search Students (Ctrl+K)"
          >
            <Search size={16} />
          </button>
        )}

        <button
          type="button"
          className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-[#16466f] dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800 dark:hover:border-slate-600 dark:text-slate-200 flex items-center justify-center relative active:scale-95 transition shrink-0"
          aria-label="Notifications"
          onClick={() => setIsNotificationsOpen(true)}
          title="Open Notifications & Announcements"
        >
          <Bell size={16} />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold flex items-center justify-center leading-none border-2 border-white dark:border-slate-900 tabular-nums">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>

        <SafeNavLink
          to="/settings"
          inRouter={inRouter}
          className="hidden sm:flex w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-[#16466f] dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800 dark:hover:border-slate-600 dark:text-slate-200 items-center justify-center active:scale-95 transition shrink-0"
          aria-label="Settings"
          title="Settings & Profile"
        >
          <Settings size={16} />
        </SafeNavLink>

        <button
          type="button"
          onClick={handleSoftRefresh}
          className="hidden sm:flex w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-[#16466f] dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800 dark:hover:border-slate-600 dark:text-slate-200 items-center justify-center active:scale-95 transition shrink-0"
          aria-label="Refresh workspace"
          title="Sync & Refresh Data"
        >
          <RefreshCw size={15} className={isRefreshing ? "animate-spin" : ""} />
        </button>

        <NotificationDrawer
          isOpen={isNotificationsOpen}
          onClose={() => setIsNotificationsOpen(false)}
          userRole={userRole}
          onUnreadCountChange={setUnreadCount}
        />

        {isStaff && isSearchOpen && (
          <GlobalQuickSearchModal
            isOpen={isSearchOpen}
            onClose={() => setIsSearchOpen(false)}
            userRole={userRole}
          />
        )}

        <div className="flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-700">
          {canSwitchRoles ? (
            <select
              aria-label="Switch Role View"
              title="Switch Role View (Owner/Admin)"
              value={userRole}
              disabled={isSwitchingRole}
              onChange={handleRoleChange}
              className={`px-2 py-0.5 text-[10px] font-extrabold uppercase rounded-md border cursor-pointer focus:outline-none ${roleBadgeStyles[userRole]}`}
            >
              <option value="owner">OWNER</option>
              <option value="admin">ADMIN</option>
              <option value="accountant">ACCOUNTANT</option>
              <option value="teacher">TEACHER</option>
              <option value="student">STUDENT</option>
            </select>
          ) : (
            <span
              className={`hidden sm:inline-flex px-2 py-0.5 text-[10px] font-extrabold uppercase rounded-md border ${roleBadgeStyles[userRole]}`}
            >
              {userRole}
            </span>
          )}
          <SafeNavLink
            to="/settings"
            inRouter={inRouter}
            className="top-avatar hover:ring-2 hover:ring-[#16466f]/30 dark:hover:ring-blue-400/40 transition shrink-0"
            title={`${userName} · Profile & Settings`}
            aria-label="Open profile and settings"
          >
            {userName
              .split(" ")
              .map((w) => w[0])
              .slice(0, 2)
              .join("")
              .toUpperCase()}
          </SafeNavLink>
          <button
            type="button"
            onClick={onSignOut}
            className="p-1.5 text-slate-400 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 rounded-lg transition hidden sm:inline-flex"
            title="Sign Out"
            aria-label="Sign Out"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </header>
  );
};

const TopbarWithLocation: React.FC<TopbarProps> = (props) => {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <TopbarContent
      {...props}
      pathname={location.pathname}
      inRouter={true}
      onNavigate={(dest) => navigate(dest, { replace: true })}
    />
  );
};

export const Topbar: React.FC<TopbarProps> = (props) => {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return <TopbarWithLocation {...props} />;
  }
  return <TopbarContent {...props} pathname="" inRouter={false} />;
};
