import React, { Suspense, useContext, useEffect, useState } from "react";
import { Outlet, useInRouterContext, useLocation, useNavigate } from "react-router-dom";
import { Eye, RotateCcw } from "lucide-react";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { MobileBottomNav } from "./MobileBottomNav";
import { SeoHead } from "../common/SeoHead";
import { BentoSkeleton } from "../hub/BentoSkeleton";
import { AuthContext } from "../../context/AuthContext";
import type { UserRole } from "../../types";

const SIDEBAR_STORAGE_KEY = "pc_sidebar_collapsed_v1";

export function resolveRouteTitle(pathname: string): string {
  if (pathname.startsWith("/dashboard")) return "Overview";
  if (pathname.startsWith("/students")) return "Students";
  if (pathname.startsWith("/enquiries")) return "Admission Enquiries";
  if (pathname.startsWith("/teachers")) return "Teachers";
  if (pathname.startsWith("/batches")) return "Batches";
  if (pathname.startsWith("/attendance")) return "Attendance";
  if (pathname.startsWith("/fees")) return "Fee Management";
  if (pathname === "/finance/cash-profit") return "Cash & Profit Desk";
  if (pathname === "/finance/sales-leads") return "Sales & Leads CRM";
  if (pathname === "/finance/stock-ops") return "Stock & Campus Operations";
  if (pathname === "/finance/expenses") return "Expense Ledger";
  if (pathname === "/finance/payroll") return "Teacher Payroll";
  if (pathname.startsWith("/finance")) return "Finance Overview & P&L";
  if (pathname.startsWith("/academics")) return "Exams & Marks";
  if (pathname.startsWith("/diary")) return "Class Diary & Syllabus";
  if (pathname.startsWith("/timetable")) return "Timetable";
  if (pathname === "/materials/homework") return "Homework & Assignments";
  if (pathname === "/materials/doubts") return "Student Doubt Desk";
  if (pathname.startsWith("/materials")) return "Study Materials & Notes";
  if (pathname.startsWith("/announcements")) return "Announcements";
  if (pathname.startsWith("/reports")) return "Export & Reports Hub";
  if (pathname.startsWith("/migration")) return "Data Migration Center";
  if (pathname === "/settings/users") return "User Accounts & Logins";
  if (pathname === "/settings/whatsapp") return "WhatsApp Cloud API";
  if (pathname === "/settings/activity") return "Owner Activity & Audit Log";
  if (pathname === "/settings/backup") return "Backup & Crisis Recovery";
  if (pathname.startsWith("/settings")) return "My Profile & Security";
  if (pathname.startsWith("/menu")) return "All Modules";
  if (pathname === "/portal/homework") return "Student Homework";
  if (pathname === "/portal/attendance") return "Student Attendance";
  if (pathname === "/portal/exams") return "Student Exams & Results";
  if (pathname === "/portal/fees") return "Student Fees & Receipts";
  if (pathname === "/portal/materials") return "Student Study Materials";
  if (pathname === "/portal/timetable") return "Student Timetable";
  if (pathname === "/portal/doubts") return "Student Doubt Desk";
  if (pathname === "/portal/badges") return "Streaks & Merit Badges";
  if (pathname === "/portal/certificates") return "Official Certificates";
  if (pathname === "/portal/documents") return "Student Documents Vault";
  if (pathname.startsWith("/portal")) return "Student Portal";
  return "Pradeep Classes";
}

export interface AppShellProps {
  children?: React.ReactNode;
  userRole?: UserRole;
  userName?: string;
  pageTitle?: string;
  onSignOut?: () => void;
}

const AppShellInner: React.FC<
  AppShellProps & { pathname: string; onNavigate?: (path: string) => void }
> = ({
  children,
  userRole: propRole,
  userName: propUserName,
  pageTitle: propPageTitle,
  onSignOut: propSignOut,
  pathname,
  onNavigate,
}) => {
  const auth = useContext(AuthContext);
  const userRole = propRole ?? auth?.role ?? "student";
  const userName = propUserName ?? auth?.user?.full_name ?? "Institute User";
  const onSignOut = propSignOut ?? auth?.signOut ?? (() => {});
  const pageTitle = propPageTitle ?? resolveRouteTitle(pathname);
  const impersonation = auth?.impersonation ?? null;

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isExitingImpersonation, setIsExitingImpersonation] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    setIsMobileSidebarOpen(false);
  }, [pathname]);

  const handleToggleCollapse = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleExitImpersonation = async () => {
    if (!auth?.exitImpersonation || isExitingImpersonation) return;
    setIsExitingImpersonation(true);
    const res = await auth.exitImpersonation();
    setIsExitingImpersonation(false);
    if (res.success && onNavigate) {
      onNavigate("/settings/users");
    } else if (!res.success && onNavigate) {
      onNavigate("/login");
    }
  };

  return (
    <div className="app-shell w-full max-w-full [overflow-x:clip] min-h-screen relative bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <SeoHead
        title={`${pageTitle} | Pradeep Classes`}
        description="Pradeep Classes Private Management Workspace"
        robots="noindex, nofollow"
      />

      <Sidebar
        isOpen={isMobileSidebarOpen}
        onClose={() => setIsMobileSidebarOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleCollapse}
        userRole={userRole}
        userName={userName}
        onSignOut={onSignOut}
      />

      <main
        className={`main-area ${
          isSidebarCollapsed ? "sidebar-collapsed" : ""
        } min-w-0 max-w-full [overflow-x:clip] flex flex-col min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]`}
      >
        <Topbar
          onOpenMobileNav={() => setIsMobileSidebarOpen(true)}
          onToggleSidebar={handleToggleCollapse}
          isSidebarCollapsed={isSidebarCollapsed}
          pageTitle={pageTitle}
          userRole={userRole}
          userName={userName}
          onSignOut={onSignOut}
        />

        {impersonation && (
          <div
            role="status"
            className="mx-3 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700/80 text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-2 shadow-sm"
          >
            <div className="flex items-center gap-2 text-xs font-semibold min-w-0">
              <Eye size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="truncate">
                Viewing as <strong>{impersonation.targetName}</strong> ({impersonation.targetRole}) · Admin session: {impersonation.adminName}
              </span>
            </div>
            <button
              type="button"
              onClick={handleExitImpersonation}
              disabled={isExitingImpersonation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition shrink-0 disabled:opacity-60"
            >
              <RotateCcw size={13} className={isExitingImpersonation ? "animate-spin" : ""} />
              <span>{isExitingImpersonation ? "Returning..." : "Exit & Return to Admin"}</span>
            </button>
          </div>
        )}

        <div className="page-content flex-1 w-full max-w-full min-w-0 [overflow-x:clip] pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-8">
          <Suspense fallback={<BentoSkeleton />}>
            {children ?? <Outlet />}
          </Suspense>
        </div>

        <MobileBottomNav userRole={userRole} />

        <footer className="footer hidden md:flex items-center justify-between">
          <span>© {new Date().getFullYear()} Pradeep Classes, Mathura</span>
          <span>
            Academic &amp; Finance Portal <b>·</b> Sonkh Road Campus
          </span>
        </footer>
      </main>
    </div>
  );
};

const AppShellWithLocation: React.FC<AppShellProps> = (props) => {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <AppShellInner
      {...props}
      pathname={location.pathname}
      onNavigate={(path) => navigate(path, { replace: true })}
    />
  );
};

export const AppShell: React.FC<AppShellProps> = (props) => {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return <AppShellWithLocation {...props} />;
  }
  return <AppShellInner {...props} pathname="" />;
};
