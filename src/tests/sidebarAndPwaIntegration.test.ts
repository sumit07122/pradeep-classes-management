import React from "react";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { Sidebar } from "../components/layout/Sidebar";
import { Topbar } from "../components/layout/Topbar";
import { AppShell } from "../components/layout/AppShell";

describe("Persistent SaaS Sidebar, Topbar & AppShell Integration", () => {
  it("renders Sidebar without legacy institute-switch dropdown", () => {
    const sidebarMarkup = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(Sidebar, {
          isOpen: false,
          onClose: () => {},
          userRole: "student",
          onSignOut: () => {},
        })
      )
    );

    expect(sidebarMarkup).not.toContain("institute-switch");
    expect(sidebarMarkup).not.toContain("ChevronDown");
    expect(sidebarMarkup).toContain("Pradeep Classes");
    expect(sidebarMarkup).toContain("sidebar-close-btn");
  });

  it("applies sidebar-collapsed class when isCollapsed is true", () => {
    const collapsedSidebarMarkup = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(Sidebar, {
          isOpen: false,
          onClose: () => {},
          isCollapsed: true,
          userRole: "admin",
          onSignOut: () => {},
        })
      )
    );

    expect(collapsedSidebarMarkup).toContain("sidebar-collapsed");
  });

  it("renders sidebar toggle button on Topbar for all operational roles", () => {
    for (const role of ["student", "teacher", "admin", "owner", "accountant"] as const) {
      const topbarMarkup = renderToStaticMarkup(
        React.createElement(Topbar, {
          onOpenMobileNav: () => {},
          onToggleSidebar: () => {},
          isSidebarCollapsed: false,
          pageTitle: "Test Page",
          userRole: role,
          onSignOut: () => {},
        })
      );

      expect(topbarMarkup).toContain("sidebar-toggle-btn");
      expect(topbarMarkup).toContain("Hide sidebar navigation");
    }
  });

  it("integrates AppShell cleanly around route children", () => {
    const appShellMarkup = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          AppShell,
          {
            userRole: "teacher",
            pageTitle: "Teacher Schedule",
            onSignOut: () => {},
          },
          React.createElement("div", { id: "test-content" }, "Hello Content")
        )
      )
    );

    expect(appShellMarkup).toContain("main-area");
    expect(appShellMarkup).toContain("Hello Content");
    expect(appShellMarkup).not.toContain("institute-switch");
  });
});
