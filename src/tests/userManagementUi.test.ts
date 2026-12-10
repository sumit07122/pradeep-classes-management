import { describe, it, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import type { AuthContextType } from "../context/AuthContext";
import type { InstituteUser } from "../types/user";
import type { UserRole } from "../types/auth";
import {
  generateSecurePassword,
  formatWhatsAppUrl,
  buildCredentialsMessage,
  filterUsers,
  canImpersonateUser,
  getPrimaryLoginId,
  UserManagementTab,
} from "../components/users/UserManagementTab";
import { Settings } from "../pages/Settings";
import { AppShell } from "../components/layout/AppShell";

function createMockAuthContext(role: UserRole, userId = "test-admin-id"): AuthContextType {
  return {
    user: {
      id: userId,
      email: "admin@pradeepclasses.in",
      role,
      full_name: "Test Administrator",
      is_active: true,
      created_at: new Date().toISOString(),
    },
    role,
    isAuthenticated: true,
    isLoading: false,
    authError: null,
    impersonation: null,
    signIn: async () => ({ success: true }),
    signOut: async () => {},
    clearError: () => {},
    switchRole: async (nextRole: UserRole) => ({ success: true, role: nextRole }),
  };
}

describe("User Management UI, Credentials & Admin Impersonation", () => {
  it("generateSecurePassword produces strong mixed-character passwords", () => {
    const pwd1 = generateSecurePassword();
    expect(pwd1.length).toBeGreaterThanOrEqual(10);
    expect(/[a-z]/.test(pwd1)).toBe(true);
    expect(/[A-Z]/.test(pwd1)).toBe(true);
    expect(/[0-9]/.test(pwd1)).toBe(true);
    expect(/[!@#$%&*]/.test(pwd1)).toBe(true);

    const pwdCustom = generateSecurePassword(14);
    expect(pwdCustom.length).toBe(14);
  });

  it("formatWhatsAppUrl and buildCredentialsMessage format links and reset notices", () => {
    const url1 = formatWhatsAppUrl("9876543210", "Hello Test");
    expect(url1).toContain("https://wa.me/919876543210?text=Hello%20Test");

    const url2 = formatWhatsAppUrl("919876543210", "Hello Test");
    expect(url2).toContain("https://wa.me/919876543210?text=Hello%20Test");

    const url3 = formatWhatsAppUrl("+91 98765-43210", "Hello Test");
    expect(url3).toContain("https://wa.me/919876543210?text=Hello%20Test");

    const msgNew = buildCredentialsMessage({
      name: "Aman Gupta",
      username: "aman.g@pradeepclasses.in",
      password: "SecretPassword123!",
      portalUrl: "https://pradeepclasses.in/login",
      isReset: false,
    });
    expect(msgNew).toContain("Aman Gupta");
    expect(msgNew).toContain("aman.g@pradeepclasses.in");
    expect(msgNew).toContain("SecretPassword123!");
    expect(msgNew).toContain("https://pradeepclasses.in/login");

    const msgReset = buildCredentialsMessage({
      name: "Aman Gupta",
      username: "aman.g@pradeepclasses.in",
      password: "NewPassword456!",
      portalUrl: "https://pradeepclasses.in/login",
      isReset: true,
    });
    expect(msgReset).toContain("Reset");
    expect(msgReset).toContain("NewPassword456!");
  });

  it("filterUsers filters accurately by role tabs and search queries", () => {
    const sampleUsers: InstituteUser[] = [
      {
        id: "u1",
        email: "student1@pradeepclasses.in",
        full_name: "Rohan Patil",
        role: "student",
        phone: "9820011111",
        is_active: true,
        linked_student_name: "Rohan Patil",
        linked_admission_no: "PC-2026-001",
      },
      {
        id: "u2",
        email: "teacher1@pradeepclasses.in",
        full_name: "Sunita Deshmukh",
        role: "teacher",
        phone: "9820022222",
        is_active: true,
        linked_teacher_name: "Sunita Deshmukh",
      },
      {
        id: "u3",
        email: "admin1@pradeepclasses.in",
        full_name: "Admin User",
        role: "admin",
        phone: "9820033333",
        is_active: false,
      },
      {
        id: "u4",
        email: "owner1@pradeepclasses.in",
        full_name: "Institute Owner",
        role: "owner",
        phone: "9820044444",
        is_active: true,
      },
    ];

    expect(filterUsers(sampleUsers, "all", "").length).toBe(4);
    expect(filterUsers(sampleUsers, "teachers", "").map((u) => u.full_name)).toEqual(["Sunita Deshmukh"]);
    expect(filterUsers(sampleUsers, "students", "").map((u) => u.full_name)).toEqual(["Rohan Patil"]);
    expect(filterUsers(sampleUsers, "admins", "").length).toBe(2);
    expect(filterUsers(sampleUsers, "all", "Rohan").map((u) => u.id)).toEqual(["u1"]);
    expect(filterUsers(sampleUsers, "all", "teacher1@").map((u) => u.id)).toEqual(["u2"]);
    expect(filterUsers(sampleUsers, "all", "9820033333").map((u) => u.id)).toEqual(["u3"]);
    expect(filterUsers(sampleUsers, "all", "PC-2026-001").map((u) => u.id)).toEqual(["u1"]);
  });

  it("canImpersonateUser enforces strict role hierarchy, active status, and non-self rules", () => {
    const activeStudent = { id: "s1", role: "student" as const, is_active: true };
    const inactiveStudent = { id: "s2", role: "student" as const, is_active: false };
    const activeTeacher = { id: "t1", role: "teacher" as const, is_active: true };
    const activeAccountant = { id: "f1", role: "accountant" as const, is_active: true };
    const activeAdmin = { id: "a1", role: "admin" as const, is_active: true };
    const activeOwner = { id: "o1", role: "owner" as const, is_active: true };

    // Non-management roles cannot impersonate anyone
    expect(canImpersonateUser("student", "s-self", activeStudent)).toBe(false);
    expect(canImpersonateUser("teacher", "t-self", activeStudent)).toBe(false);
    expect(canImpersonateUser("accountant", "f-self", activeStudent)).toBe(false);

    // Self & inactive targets are blocked
    expect(canImpersonateUser("owner", "o1", activeOwner)).toBe(false);
    expect(canImpersonateUser("admin", "a1", activeAdmin)).toBe(false);
    expect(canImpersonateUser("owner", "o1", inactiveStudent)).toBe(false);

    // Owner cannot impersonate another owner, but can impersonate admin/accountant/teacher/student
    expect(canImpersonateUser("owner", "o1", { id: "o2", role: "owner", is_active: true })).toBe(false);
    expect(canImpersonateUser("owner", "o1", activeAdmin)).toBe(true);
    expect(canImpersonateUser("owner", "o1", activeAccountant)).toBe(true);
    expect(canImpersonateUser("owner", "o1", activeTeacher)).toBe(true);
    expect(canImpersonateUser("owner", "o1", activeStudent)).toBe(true);

    // Admin can impersonate accountant/teacher/student, never owner or peer admin
    expect(canImpersonateUser("admin", "a-caller", activeOwner)).toBe(false);
    expect(canImpersonateUser("admin", "a-caller", activeAdmin)).toBe(false);
    expect(canImpersonateUser("admin", "a-caller", activeAccountant)).toBe(true);
    expect(canImpersonateUser("admin", "a-caller", activeTeacher)).toBe(true);
    expect(canImpersonateUser("admin", "a-caller", activeStudent)).toBe(true);
  });

  it("getPrimaryLoginId formats login identifier per role", () => {
    expect(
      getPrimaryLoginId({
        id: "u1",
        email: "pc-2026-0042@student.pradeepclasses.in",
        full_name: "Aarohi Sharma",
        role: "student",
        is_active: true,
        linked_admission_no: "PC-2026-0042",
      })
    ).toBe("PC-2026-0042");

    expect(
      getPrimaryLoginId({
        id: "u2",
        email: "pradeep.faculty@pradeepclasses.in",
        full_name: "Pradeep Sir",
        role: "teacher",
        is_active: true,
        linked_teacher_name: "Pradeep Sharma",
      })
    ).toBe("Pradeep Sharma");

    expect(
      getPrimaryLoginId({
        id: "u3",
        email: "owner@pradeepclasses.in",
        full_name: "Institute Owner",
        role: "owner",
        is_active: true,
      })
    ).toBe("owner@pradeepclasses.in");
  });

  it("UserManagementTab renders table, mobile cards, Creds action, and gated Login As action", () => {
    const initialUsers: InstituteUser[] = [
      {
        id: "u-test-1",
        email: "student.test@pradeepclasses.in",
        full_name: "Test Student Row",
        role: "student",
        phone: "9998887771",
        is_active: true,
        linked_student_name: "Test Student Row",
        linked_admission_no: "PC-TEST-99",
      },
      {
        id: "u-test-2",
        email: "faculty.test@pradeepclasses.in",
        full_name: "Test Faculty Row",
        role: "teacher",
        phone: "9998887772",
        is_active: false,
        linked_teacher_name: "Test Faculty Row",
      },
    ];

    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          AuthContext.Provider,
          { value: createMockAuthContext("owner", "u-owner-caller") },
          React.createElement(UserManagementTab, { initialUsers })
        )
      )
    );

    expect(html).toContain("User Accounts");
    expect(html).toContain("Create New User");
    expect(html).toContain("All");
    expect(html).toContain("Teachers");
    expect(html).toContain("Students");
    expect(html).toContain("Admins");
    expect(html).toContain("Test Student Row");
    expect(html).toContain("PC-TEST-99");
    expect(html).toContain("faculty.test@pradeepclasses.in");
    expect(html).toContain("View Account Credentials");
    expect(html).toContain("Creds");
    expect(html).toContain("Reset Password");
    expect(html).toContain("Login As");
  });

  it("Settings grants User Accounts & Logins tab only to owner and admin", () => {
    for (const allowedRole of ["admin", "owner"] as const) {
      const html = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            AuthContext.Provider,
            { value: createMockAuthContext(allowedRole) },
            React.createElement(Settings, { initialLoading: false })
          )
        )
      );
      expect(
        html.includes("User Accounts &amp; Logins") || html.includes("User Accounts & Logins")
      ).toBe(true);
    }

    for (const restrictedRole of ["student", "teacher", "accountant"] as const) {
      const html = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            AuthContext.Provider,
            { value: createMockAuthContext(restrictedRole) },
            React.createElement(Settings, { initialLoading: false })
          )
        )
      );
      expect(
        !html.includes("User Accounts &amp; Logins") && !html.includes("User Accounts & Logins")
      ).toBe(true);
    }
  });

  it("UserManagementTab renders empty state and active/inactive toggle actions cleanly", () => {
    const emptyHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(UserManagementTab, { initialUsers: [] })
      )
    );
    expect(emptyHtml).toContain("No User Accounts Found");

    const mixedUsers: InstituteUser[] = [
      {
        id: "u-active",
        email: "active@pradeepclasses.in",
        full_name: "Active Student",
        role: "student",
        is_active: true,
      },
      {
        id: "u-inactive",
        email: "inactive@pradeepclasses.in",
        full_name: "Inactive Teacher",
        role: "teacher",
        is_active: false,
      },
    ];

    const statusHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(UserManagementTab, { initialUsers: mixedUsers })
      )
    );

    expect(statusHtml).toContain("Deactivate");
    expect(statusHtml).toContain("Activate");
    expect(statusHtml).toContain("Active");
    expect(statusHtml).toContain("Inactive");
  });

  it("AppShell displays active impersonation banner with Exit & Return to Admin button", () => {
    const authWithImpersonation: AuthContextType = {
      ...createMockAuthContext("student", "u-student-1"),
      user: {
        id: "u-student-1",
        email: "pc-2026-0042@student.pradeepclasses.in",
        role: "student",
        full_name: "Aarohi Sharma",
        is_active: true,
        created_at: new Date().toISOString(),
      },
      impersonation: {
        isActive: true,
        adminUserId: "u-owner-1",
        adminName: "Pradeep Owner",
        adminRole: "owner",
        targetUserId: "u-student-1",
        targetName: "Aarohi Sharma",
        targetRole: "student",
        startedAt: new Date().toISOString(),
      },
      exitImpersonation: async () => ({ success: true }),
    };

    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          AuthContext.Provider,
          { value: authWithImpersonation },
          React.createElement(
            AppShell,
            { pageTitle: "Student Portal" },
            React.createElement("div", null, "Portal Preview")
          )
        )
      )
    );

    expect(html).toContain("Viewing as");
    expect(html).toContain("Aarohi Sharma");
    expect(html).toContain("Pradeep Owner");
    expect(html).toContain("Exit &amp; Return to Admin");
    expect(html).toContain('aria-label="Switch Role View"');
  });

  it("AppShell Topbar renders interactive 1-click Role Switcher for owner and admin roles", () => {
    const ownerHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          AuthContext.Provider,
          { value: createMockAuthContext("owner", "u-owner-1") },
          React.createElement(
            AppShell,
            { pageTitle: "Overview" },
            React.createElement("div", null, "Owner Dashboard")
          )
        )
      )
    );

    expect(ownerHtml).toContain('aria-label="Switch Role View"');
    expect(ownerHtml).toContain("OWNER");
    expect(ownerHtml).toContain("ADMIN");
    expect(ownerHtml).toContain("ACCOUNTANT");
    expect(ownerHtml).toContain("TEACHER");
    expect(ownerHtml).toContain("STUDENT");
  });
});
