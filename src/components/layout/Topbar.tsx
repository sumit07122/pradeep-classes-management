import React, { useState, useEffect, useContext } from "react";
import { Menu, CalendarDays, Bell, LogOut } from "lucide-react";
import type { UserRole } from "../../types";
import { NotificationDrawer } from "./NotificationDrawer";
import { PWAInstallPrompt } from "../common/PWAInstallPrompt";
import { AuthContext } from "../../context/AuthContext";
import {
  notificationService,
  getReadNotificationIds,
} from "../../services/notificationService";

export interface TopbarProps {
  onOpenMobileNav: () => void;
  onToggleSidebar?: () => void;
  isSidebarCollapsed?: boolean;
  pageTitle: string;
  userRole: UserRole;
  userName?: string;
  onSignOut: () => void;
}

export const Topbar: React.FC<TopbarProps> = ({
  onOpenMobileNav,
  onToggleSidebar,
  isSidebarCollapsed = false,
  pageTitle,
  userRole,
  userName = "Administrator",
  onSignOut,
}) => {
  const authCtx = useContext(AuthContext);
  const user = authCtx?.user ?? null;
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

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
    <header className="topbar">
      <div className="flex items-center gap-2 sm:gap-3">
        <button
          className="sidebar-toggle-btn icon-button"
          onClick={onToggleSidebar || onOpenMobileNav}
          aria-label={isSidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
          title={isSidebarCollapsed ? "Show sidebar navigation" : "Hide sidebar navigation"}
        >
          <Menu size={20} />
        </button>
        <div className="breadcrumb">
          Workspace <span>/</span> <b>{pageTitle}</b>
        </div>
      </div>

      <div className="top-actions flex items-center gap-3 sm:gap-4">
        <PWAInstallPrompt />

        <div className="today">
          <CalendarDays size={15} />
          <span>{todayFormatted}</span>
        </div>

        <button
          className="icon-button notification relative"
          aria-label="Notifications"
          onClick={() => setIsNotificationsOpen(true)}
          title="Open Notifications & Announcements"
        >
          <Bell size={18} />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-extrabold flex items-center justify-center leading-none border border-white tabular-nums">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>

        <NotificationDrawer
          isOpen={isNotificationsOpen}
          onClose={() => setIsNotificationsOpen(false)}
          userRole={userRole}
          onUnreadCountChange={setUnreadCount}
        />

        <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
          <span
            className={`px-2 py-0.5 text-[10px] font-extrabold uppercase rounded-full border ${roleBadgeStyles[userRole]}`}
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
