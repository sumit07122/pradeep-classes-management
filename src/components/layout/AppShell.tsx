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
  onSignOut: () => void;
}

export const AppShell: React.FC<AppShellProps> = ({
  children,
  userRole,
  userName = "Administrator",
  pageTitle,
  onSignOut,
}) => {
  return (
    <div className="app-shell w-full max-w-full [overflow-x:clip] min-h-screen relative bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <SeoHead
        title={`${pageTitle} | Pradeep Classes`}
        description="Pradeep Classes Private Management Workspace"
        robots="noindex, nofollow"
      />
      {/* Full-Width Bento Main Area (No Sidebar) */}
      <main className="main-area min-w-0 max-w-full [overflow-x:clip] flex flex-col min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <Topbar
          pageTitle={pageTitle}
          userRole={userRole}
          userName={userName}
          onSignOut={onSignOut}
        />

        <div className="page-content flex-1 w-full max-w-full min-w-0 [overflow-x:clip] pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-8">
          {children}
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
