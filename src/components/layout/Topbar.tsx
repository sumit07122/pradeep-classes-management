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
  ChevronRight,
} from "lucide-react";
import type { UserRole } from "../../types";
import { NotificationDrawer } from "./NotificationDrawer";
import { GlobalQuickSearchModal } from "./GlobalQuickSearchModal";
import { ThemeToggle } from "../common/ThemeToggle";
import { AuthContext } from "../../context/AuthContext";
import {
  getBreadcrumbsForRoute,
  getHomePathForRole,
} from "../../utils/navigationHelpers";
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
}) => {
  const authCtx = useContext(AuthContext);
  const user = authCtx?.user ?? null;
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const displayRoleBadge = userRole === "admin" ? "admin" : userRole;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const homePath = getHomePathForRole(userRole);
  const isMenuOpen = pathname === "/menu";
  const breadcrumbs = getBreadcrumbsForRoute(pathname, userRole, pageTitle);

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
      const read = getReadNotificationIds(userRole, user?.id);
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
    admin:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800",
    teacher:
      "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800",
    manager:
      "bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-800",
    accountant:
      "bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-800",
    student:
      "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800",
  };

  return (
    <header className="topbar sticky top-0 z-20 backdrop-blur-md">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 pr-2">
        {/* Brand Identity Mark */}
        <SafeNavLink
          to={homePath}
          inRouter={inRouter}
          className="flex items-center gap-2.5 shrink-0 group pr-1"
          title="Pradeep Classes Home"
        >
          <img
            src="/logo.webp"
            alt="Pradeep Classes"
            width={34}
            height={34}
            decoding="async"
            className="w-8 h-8 sm:w-8.5 sm:h-8.5 rounded-lg object-contain border border-slate-200 dark:border-slate-700 bg-white p-0.5 shadow-sm shrink-0"
          />
          <div className="hidden sm:flex flex-col leading-tight">
            <span className="font-extrabold text-[13.5px] tracking-tight text-slate-900 dark:text-slate-100 font-['Manrope'] whitespace-nowrap">
              Pradeep Classes
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Academic Portal
            </span>
          </div>
        </SafeNavLink>

        {/* All-Modules Directory (/menu) toggle */}
        <SafeNavLink
          to={isMenuOpen ? homePath : "/menu"}
          inRouter={inRouter}
          className={`flex items-center gap-1.5 h-9 px-2.5 rounded-xl border transition shrink-0 whitespace-nowrap ${
            isMenuOpen
              ? "bg-[#16466f] border-[#16466f] text-white shadow-sm"
              : "bg-slate-50 border-slate-200 text-[#1b436c] hover:bg-blue-50 hover:border-blue-200 dark:bg-slate-800/80 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:border-slate-600"
          }`}
          aria-label={isMenuOpen ? "Back to Home Hub" : "Open All Modules Menu"}
          title={isMenuOpen ? "Back to Home Hub" : "All Modules Menu"}
        >
          <LayoutGrid size={15} className="shrink-0" />
          <span className="hidden xl:inline text-xs font-bold">Modules</span>
        </SafeNavLink>

        <div className="md:hidden font-extrabold text-[15px] text-slate-900 dark:text-slate-100 truncate tracking-tight font-['Manrope']">
          {pageTitle === "Student Academic Portal" ? "Student Portal" : pageTitle}
        </div>

        {/* Hierarchical Clickable Breadcrumbs (Desktop & Tablet) */}
        <nav
          aria-label="Breadcrumb"
          className="breadcrumb hidden md:flex items-center gap-1.5 min-w-0 truncate pl-2 border-l border-slate-200 dark:border-slate-700/80"
        >
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={`${crumb.label}-${idx}`}>
                {idx > 0 && (
                  <ChevronRight
                    size={13}
                    className="text-slate-400 dark:text-slate-500 shrink-0"
                    aria-hidden="true"
                  />
                )}
                {crumb.path && !isLast ? (
                  <SafeNavLink
                    to={crumb.path}
                    inRouter={inRouter}
                    className="text-slate-500 hover:text-[#16466f] dark:text-slate-400 dark:hover:text-sky-300 font-semibold transition truncate"
                  >
                    {crumb.label}
                  </SafeNavLink>
                ) : (
                  <b className="truncate font-['Manrope'] text-slate-900 dark:text-slate-100">
                    {crumb.label}
                  </b>
                )}
              </React.Fragment>
            );
          })}
        </nav>
      </div>

      <div className="top-actions flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Unified Ctrl+K Quick Search Bar (xl+) + Icon Button (<xl) */}
        <button
          type="button"
          onClick={() => setIsSearchOpen(true)}
          className="hidden xl:inline-flex items-center justify-between gap-2.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/70 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 text-xs text-slate-500 dark:text-slate-400 transition shrink-0 whitespace-nowrap"
          aria-label="Quick search"
          title="Quick Search Students & Pages (Ctrl+K)"
        >
          <span className="inline-flex items-center gap-2">
            <Search size={14} className="text-slate-400" />
            <span>Search students or pages...</span>
          </span>
          <kbd className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300">
            Ctrl K
          </kbd>
        </button>

        <button
          type="button"
          onClick={() => setIsSearchOpen(true)}
          className="xl:hidden w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-[#16466f] dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800 dark:hover:border-slate-600 dark:text-slate-200 flex items-center justify-center active:scale-95 transition shrink-0"
          aria-label="Quick search"
          title="Quick Search (Ctrl+K)"
        >
          <Search size={16} />
        </button>

        <div className="today hidden 2xl:flex pl-1 whitespace-nowrap">
          <CalendarDays size={14} />
          <span>{todayFormatted}</span>
        </div>

        <ThemeToggle className="w-9 h-9" />

        <button
          type="button"
          className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-[#16466f] dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800 dark:hover:border-slate-600 dark:text-slate-200 flex items-center justify-center relative active:scale-95 transition shrink-0"
          aria-label="Notifications"
          onClick={() => setIsNotificationsOpen((prev) => !prev)}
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
          className="hidden sm:flex w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-[#16466f] dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800 dark:hover:border-slate-600 dark:text-slate-200 items-center justify-center active:scale-95 transition shrink-0"
          aria-label="Settings"
          title="Settings & Profile"
        >
          <Settings size={16} />
        </SafeNavLink>

        <button
          type="button"
          onClick={handleSoftRefresh}
          className="hidden sm:flex w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-[#16466f] dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800 dark:hover:border-slate-600 dark:text-slate-200 items-center justify-center active:scale-95 transition shrink-0"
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

        {isSearchOpen && (
          <GlobalQuickSearchModal
            isOpen={isSearchOpen}
            onClose={() => setIsSearchOpen(false)}
            userRole={userRole}
          />
        )}

        <div className="flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-700">
          <span
            className={`hidden sm:inline-flex px-2 py-0.5 text-[10px] font-extrabold uppercase rounded-md border ${roleBadgeStyles[displayRoleBadge]}`}
          >
            {displayRoleBadge}
          </span>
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
