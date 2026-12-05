import React, { useState, useEffect, useContext } from "react";
import { Link, useLocation } from "react-router-dom";
import { LayoutGrid, CalendarDays, Bell, LogOut, Settings, RefreshCw, Search } from "lucide-react";
import type { UserRole } from "../../types";
import { NotificationDrawer } from "./NotificationDrawer";
import { GlobalQuickSearchModal } from "./GlobalQuickSearchModal";
import { AuthContext } from "../../context/AuthContext";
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

export const Topbar: React.FC<TopbarProps> = ({
  pageTitle,
  userRole,
  userName = "Administrator",
  onSignOut,
}) => {
  const authCtx = useContext(AuthContext);
  const user = authCtx?.user ?? null;
  const location = useLocation();
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const isStaff = userRole !== "student";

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
      : userRole === "super_admin"
      ? "/platform"
      : "/dashboard";

  const isMenuOpen = location.pathname === "/menu";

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
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  const roleBadgeStyles: Record<UserRole, string> = {
    super_admin: "bg-purple-100 text-purple-900 border-purple-300 font-extrabold",
    owner: "bg-amber-100 text-amber-800 border-amber-300",
    admin: "bg-blue-100 text-blue-800 border-blue-300",
    teacher: "bg-emerald-100 text-emerald-800 border-emerald-300",
    accountant: "bg-teal-100 text-teal-800 border-teal-300",
    student: "bg-purple-100 text-purple-800 border-purple-300",
  };

  return (
    <header className="topbar sticky top-0 z-30 bg-white/95 backdrop-blur-md">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <Link
          to={homePath}
          className="flex items-center gap-2 shrink-0 group"
          title="Go to Home Hub"
        >
          <img
            src="/logo.webp"
            alt="Pradeep Classes"
            className="w-8 h-8 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shadow-xs"
          />
          <span className="hidden sm:inline font-extrabold text-sm text-[#102f50] tracking-tight group-hover:text-blue-700 transition">
            Pradeep Classes
          </span>
        </Link>

        <Link
          to={isMenuOpen ? homePath : "/menu"}
          className={`w-9 h-9 rounded-xl border flex items-center justify-center transition shrink-0 ${
            isMenuOpen
              ? "bg-blue-600 border-blue-600 text-white shadow-xs"
              : "bg-slate-50 border-slate-200 text-[#1b436c] hover:bg-blue-50 hover:border-blue-200"
          }`}
          aria-label={isMenuOpen ? "Back to Home Hub" : "Open All Modules Menu"}
          title={isMenuOpen ? "Back to Home Hub" : "All Modules Menu"}
        >
          <LayoutGrid size={17} />
        </Link>

        <div className="md:hidden font-extrabold text-sm text-slate-900 truncate">
          {pageTitle === "Student Academic Portal" ? "PRADEEP CLASSES" : pageTitle}
        </div>
        <div className="breadcrumb hidden md:flex items-center">
          <span>/</span> <b>{pageTitle}</b>
        </div>
      </div>

      <div className="top-actions flex items-center gap-2 sm:gap-2.5">
        <div className="today hidden lg:flex">
          <CalendarDays size={15} />
          <span>{todayFormatted}</span>
        </div>

        {isStaff && (
          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            className="w-9 h-9 rounded-full border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 flex items-center justify-center transition shrink-0"
            aria-label="Quick search"
            title="Quick Search Students (Ctrl+K)"
          >
            <Search size={16} />
          </button>
        )}

        <button
          className="w-9 h-9 rounded-full border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 flex items-center justify-center relative transition shrink-0"
          aria-label="Notifications"
          onClick={() => setIsNotificationsOpen(true)}
          title="Open Notifications & Announcements"
        >
          <Bell size={17} />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-500 text-white text-[9px] font-extrabold flex items-center justify-center leading-none border border-white tabular-nums">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>

        <Link
          to="/settings"
          className="w-9 h-9 rounded-full border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 flex items-center justify-center transition shrink-0"
          aria-label="Settings"
          title="Settings & Profile"
        >
          <Settings size={17} />
        </Link>

        <button
          type="button"
          onClick={handleSoftRefresh}
          className="w-9 h-9 rounded-full border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 flex items-center justify-center transition shrink-0"
          aria-label="Refresh workspace"
          title="Sync & Refresh Data"
        >
          <RefreshCw size={16} className={isRefreshing ? "animate-spin" : ""} />
        </button>

        <NotificationDrawer
          isOpen={isNotificationsOpen}
          onClose={() => setIsNotificationsOpen(false)}
          userRole={userRole}
          onUnreadCountChange={setUnreadCount}
        />

        {isStaff && (
          <GlobalQuickSearchModal
            isOpen={isSearchOpen}
            onClose={() => setIsSearchOpen(false)}
            userRole={userRole}
          />
        )}

        <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
          <span
            className={`hidden sm:inline-flex px-2 py-0.5 text-[10px] font-extrabold uppercase rounded-full border ${roleBadgeStyles[userRole]}`}
          >
            {userRole}
          </span>
          <div className="top-avatar" title={userName}>
            {userName
              .split(" ")
              .map((w) => w[0])
              .slice(0, 2)
              .join("")
              .toUpperCase()}
          </div>
          <button
            onClick={onSignOut}
            className="p-1.5 text-slate-400 hover:text-rose-600 rounded transition hidden sm:inline-flex"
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
