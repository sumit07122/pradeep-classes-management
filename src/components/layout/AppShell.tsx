import React from "react";
import { Topbar } from "./Topbar";
import { MobileBottomNav } from "./MobileBottomNav";
import { SeoHead } from "../common/SeoHead";
import type { UserRole } from "../../types";

export interface AppShellProps {
  children: React.ReactNode;
  userRole: UserRole;
  userName?: string;
  pageTitle: string;
  isDemoMode?: boolean;
  onSignOut: () => void;
  onDevRoleChange?: (role: UserRole) => void;
}

export const AppShell: React.FC<AppShellProps> = ({
  children,
  userRole,
  userName = "Administrator",
  pageTitle,
  onSignOut,
}) => {
  return (
    <div className="app-shell w-full max-w-full overflow-x-hidden min-h-screen relative">
      <SeoHead
        title={`${pageTitle} | Pradeep Classes`}
        description="Pradeep Classes Private Management Workspace"
        robots="noindex, nofollow"
      />

      {/* Full-Width Bento Main Area (No Sidebar) */}
      <main className="main-area min-w-0 max-w-full overflow-x-hidden flex flex-col min-h-screen">
        <Topbar
          pageTitle={pageTitle}
          userRole={userRole}
          userName={userName}
          onSignOut={onSignOut}
        />

        <div className="page-content flex-1 w-full max-w-full min-w-0 overflow-x-hidden pb-24 md:pb-8">
          {children}
        </div>

        <MobileBottomNav userRole={userRole} />

        <footer className="footer hidden md:flex">
          <span>© 2026 Pradeep Classes</span>
          <span>
            Management Workspace <b>•</b> Production Milestone 1
          </span>
        </footer>
      </main>
    </div>
  );
};
