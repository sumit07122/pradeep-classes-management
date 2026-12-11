import React, { useState, useEffect, useRef, useContext } from "react";
import { Link } from "react-router-dom";
import { Bell, X, CheckCircle2, ExternalLink, Info, RefreshCw } from "lucide-react";
import { AuthContext } from "../../context/AuthContext";
import {
  notificationService,
  getReadNotificationIds,
  saveReadNotificationIds,
  ROLE_NOTIFICATION_GUIDE,
  type AppNotificationItem,
} from "../../services/notificationService";
import type { UserRole } from "../../types";

interface NotificationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  userRole: UserRole;
  onUnreadCountChange?: (count: number) => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  isOpen,
  onClose,
  userRole,
  onUnreadCountChange,
}) => {
  const authCtx = useContext(AuthContext);
  const user = authCtx?.user ?? null;
  const [notifications, setNotifications] = useState<AppNotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterTab, setFilterTab] = useState<"all" | "unread">("all");
  const [showGuide, setShowGuide] = useState(false);
  const [readIds, setReadIds] = useState<string[]>(() =>
    getReadNotificationIds(userRole, user?.id)
  );

  const drawerRef = useRef<HTMLDivElement>(null);

  const loadNotifications = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const items = await notificationService.fetchForRole(userRole, user?.id, forceRefresh);
      setNotifications(items);
      const currentReads = getReadNotificationIds(userRole, user?.id);
      setReadIds(currentReads);
      onUnreadCountChange?.(items.filter((n) => !currentReads.includes(n.id)).length);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadNotifications(true);
    }
  }, [isOpen, userRole, user?.id]);

  // Click outside to close
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (drawerRef.current && !drawerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, onClose]);

  const markOneAsRead = (id: string) => {
    if (readIds.includes(id)) return;
    const next = [...readIds, id];
    setReadIds(next);
    saveReadNotificationIds(userRole, next, user?.id);
    onUnreadCountChange?.(notifications.filter((n) => !next.includes(n.id)).length);
  };

  const markAllAsRead = () => {
    const allIds = Array.from(new Set([...readIds, ...notifications.map((n) => n.id)]));
    setReadIds(allIds);
    saveReadNotificationIds(userRole, allIds, user?.id);
    onUnreadCountChange?.(0);
  };

  if (!isOpen) return null;

  const unreadCount = notifications.filter((n) => !readIds.includes(n.id)).length;
  const displayed =
    filterTab === "unread"
      ? notifications.filter((n) => !readIds.includes(n.id))
      : notifications;

  const roleAlerts = ROLE_NOTIFICATION_GUIDE[userRole] || ROLE_NOTIFICATION_GUIDE.student;
  const displayRoleLabel = (userRole === "admin" ? "admin" : userRole).replace("_", " ");

  return (
    <div className="absolute right-3 sm:right-6 top-16 w-[92vw] max-w-[380px] bg-white dark:bg-[#111c2e] rounded-2xl shadow-2xl border border-slate-200/90 dark:border-slate-800 z-[120] flex flex-col overflow-hidden animate-fadeIn" ref={drawerRef}>
      <div className="w-full max-h-[520px] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0f1a2d] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#16466f]/10 dark:bg-sky-500/15 text-[#16466f] dark:text-sky-300 flex items-center justify-center font-bold">
              <Bell size={16} />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm">Notifications &amp; Alerts</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {unreadCount > 0 ? `${unreadCount} unread alert(s)` : "All caught up"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllAsRead}
                className="text-[11px] font-bold text-[#16466f] dark:text-sky-300 hover:underline px-2 py-1 cursor-pointer"
              >
                Mark All Read
              </button>
            )}
            <button
              type="button"
              onClick={() => loadNotifications(true)}
              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 transition cursor-pointer"
              title="Refresh notifications"
              aria-label="Refresh notifications"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 transition cursor-pointer"
              aria-label="Close notifications"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Filter Bar + Role Guide Toggle */}
        <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-[#111c2e] text-xs">
          <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800/80 p-0.5 font-semibold">
            <button
              type="button"
              onClick={() => setFilterTab("all")}
              className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                filterTab === "all"
                  ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab("unread")}
              className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                filterTab === "unread"
                  ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowGuide((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#16466f] dark:text-sky-300 hover:underline cursor-pointer"
          >
            <Info size={12} />
            What I receive
          </button>
        </div>

        {showGuide && (
          <div className="mx-3 mt-3 p-3 rounded-xl bg-blue-50 dark:bg-sky-950/50 border border-blue-200 dark:border-sky-800/70 text-[11px] text-blue-950 dark:text-sky-100 space-y-1">
            <div className="font-bold uppercase tracking-wider text-[10px] text-blue-800 dark:text-sky-300">
              Alerts enabled for {displayRoleLabel}:
            </div>
            <ul className="list-disc pl-4 space-y-0.5">
              {roleAlerts.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}

        {/* List Content */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">Loading notifications...</div>
          ) : displayed.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-400">
              <CheckCircle2 size={32} className="mx-auto text-emerald-400 mb-2 opacity-80" />
              <p className="font-semibold text-slate-700 dark:text-slate-200">No notifications right now</p>
              <p className="text-[11px] text-slate-400 mt-1 px-4">
                Broadcasts, fee alerts, class diaries, study materials, and exam updates from Dec 1 onward appear here.
              </p>
            </div>
          ) : (
            displayed.map((item) => {
              const isRead = readIds.includes(item.id);
              return (
                <div
                  key={item.id}
                  onClick={() => markOneAsRead(item.id)}
                  className={`p-3 rounded-xl border text-xs transition relative cursor-pointer ${
                    isRead
                      ? "bg-slate-50/50 dark:bg-slate-900/40 border-slate-200/70 dark:border-slate-800/70 opacity-75"
                      : "bg-white dark:bg-[#0f1a2d] border-[#16466f]/30 dark:border-sky-500/35 shadow-sm"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <span
                      className={`text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                        item.priority === "urgent"
                          ? "bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300"
                          : item.type === "fee_alert" || item.type === "payroll"
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                          : item.type === "diary"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                          : "bg-blue-100 text-[#16466f] dark:bg-sky-950/70 dark:text-sky-300"
                      }`}
                    >
                      {item.type.replace("_", " ")}
                    </span>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {new Date(item.created_at).toLocaleDateString("en-IN")}
                    </span>
                  </div>

                  <h4 className="font-bold text-slate-900 dark:text-slate-100 text-xs mt-1">{item.title}</h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{item.message}</p>

                  {item.link && (
                    <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                      <Link
                        to={item.link}
                        onClick={() => {
                          markOneAsRead(item.id);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#16466f] dark:text-sky-300 hover:underline"
                      >
                        Open <ExternalLink size={11} />
                      </Link>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#0f1a2d] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>Notification Center</span>
          {userRole !== "accountant" && (
            <Link
              to={userRole === "student" ? "/portal" : "/announcements"}
              onClick={onClose}
              className="font-bold text-[#16466f] dark:text-sky-300 hover:underline"
            >
              All Broadcasts →
            </Link>
          )}
        </div>
      </div>
    </div>
  );
};
