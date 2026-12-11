import React from "react";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { Topbar } from "../components/layout/Topbar";
import { AppShell } from "../components/layout/AppShell";

describe("Full-Width Topbar & Sidebar-Free AppShell Integration", () => {
  it("renders Topbar with Brand Home link, All Modules Menu launcher, and breadcrumbs without header quick buttons", () => {
    for (const role of ["student", "teacher", "admin", "admin", "accountant"] as const) {
      const topbarMarkup = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(Topbar, {
            pageTitle: "Test Page",
            userRole: role,
            onSignOut: () => {},
          })
        )
      );

      expect(topbarMarkup).toContain("Pradeep Classes");
      expect(topbarMarkup).toContain('href="/menu"');
      expect(topbarMarkup).toContain("All Modules Menu");
      expect(topbarMarkup).toContain('aria-label="Breadcrumb"');
      expect(topbarMarkup).not.toContain('aria-label="Primary Workspace Navigation"');
      expect(topbarMarkup).not.toContain("sidebar-toggle-btn");
      expect(topbarMarkup).not.toContain("institute-switch");
    }
  });

  it("integrates AppShell cleanly around route children without any left sidebar element", () => {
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
    expect(appShellMarkup).not.toContain("<aside");
    expect(appShellMarkup).not.toContain("sidebar-is-collapsed");
    expect(appShellMarkup).not.toContain("institute-switch");
  });
});
