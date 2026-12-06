import React from "react";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import {
  getMobileNavItemsForRole,
  getMobileQuickActionsForRole,
  MobileBottomNav,
} from "../components/layout/MobileBottomNav";

describe("Mobile Bottom Nav & Quick Actions RBAC", () => {
  it("builds student bottom nav without admin or finance routes", () => {
    const studentPaths = getMobileNavItemsForRole("student").map((n) => n.path);
    expect(studentPaths).toContain("/portal");
    expect(studentPaths).toContain("/diary");
    expect(studentPaths).toContain("/timetable");
    expect(studentPaths).not.toContain("/fees");
    expect(studentPaths).not.toContain("/finance");
  });

  it("keeps owner/admin bottom nav focused on operations & reports", () => {
    for (const role of ["owner", "admin"] as const) {
      const paths = getMobileNavItemsForRole(role).map((n) => n.path);
      expect(paths).toContain("/dashboard");
      expect(paths).toContain("/attendance");
      expect(paths).toContain("/students");
      expect(paths).not.toContain("/fees");
      expect(paths).not.toContain("/finance");
    }
  });

  it("builds teacher bottom nav without finance routes", () => {
    const teacherPaths = getMobileNavItemsForRole("teacher").map((n) => n.path);
    expect(teacherPaths).toContain("/dashboard");
    expect(teacherPaths).toContain("/attendance");
    expect(teacherPaths).toContain("/diary");
    expect(teacherPaths).not.toContain("/fees");
    expect(teacherPaths).not.toContain("/finance");
  });

  it("builds accountant bottom nav with dedicated finance shortcuts", () => {
    const accPaths = getMobileNavItemsForRole("accountant").map((n) => n.path);
    expect(accPaths).toContain("/finance");
    expect(accPaths).toContain("/fees");
    expect(accPaths).toContain("/finance/expenses");
  });

  it("provides role-scoped mobile quick action buttons", () => {
    expect(getMobileQuickActionsForRole("student").map((a) => a.path)).toContain("/portal/doubts");
    expect(getMobileQuickActionsForRole("teacher").map((a) => a.path)).toContain("/attendance");
    expect(getMobileQuickActionsForRole("accountant").map((a) => a.path)).toContain("/fees");
    expect(getMobileQuickActionsForRole("admin").map((a) => a.path)).toContain("/enquiries");
  });

  it("renders MobileBottomNav with Home, /menu link, and floating quick action button", () => {
    const navHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/portal"] },
        React.createElement(MobileBottomNav, {
          userRole: "student",
        })
      )
    );
    expect(navHtml).toContain("Home");
    expect(navHtml).toContain("Menu");
    expect(navHtml).toContain('href="/menu"');
    expect(navHtml).toContain('aria-label="Open quick actions"');
  });
});
