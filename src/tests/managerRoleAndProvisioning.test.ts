import { describe, it, expect, beforeEach } from "vitest";
import {
  registerManagerUser,
  isManagerAccount,
  getRegisteredManagerIds,
  clearManagerRegistry,
  MANAGER_DOMAIN,
} from "../utils/managerRegistry";
import {
  canManageTargetAccount,
  canImpersonateUser,
  filterUsers,
} from "../utils/userAccountHelpers";
import { resolveWorkspacePath } from "../utils/financeHelpers";
import {
  getMobileNavItemsForRole,
  getMobileQuickActionsForRole,
} from "../components/layout/MobileBottomNav";
import { getQuickJumpModulesForRole } from "../utils/navigationHelpers";
import type { InstituteUser } from "../types/user";

describe("Manager Role Provisioning & Security", () => {
  beforeEach(() => {
    clearManagerRegistry();
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it("registers manager user IDs and detects manager accounts by ID or domain", () => {
    const testId = "mgr-uuid-12345";
    const testEmail = `pragati@${MANAGER_DOMAIN}`;

    // Should detect via domain even before explicit ID registration
    expect(isManagerAccount("other-id", testEmail)).toBe(true);
    expect(isManagerAccount("other-id", "regular@pradeepclasses.in")).toBe(false);

    // Register manager by ID
    registerManagerUser(testId);
    expect(getRegisteredManagerIds()).toContain(testId);
    expect(isManagerAccount(testId, "test@anydomain.com")).toBe(true);
  });

  it("correctly handles manager permissions in canManageTargetAccount", () => {
    const managerCallerId = "manager-user-1";
    const studentTarget: Pick<InstituteUser, "id" | "role"> = {
      id: "student-user-2",
      role: "student",
    };
    const teacherTarget: Pick<InstituteUser, "id" | "role"> = {
      id: "teacher-user-3",
      role: "teacher",
    };
    const adminTarget: Pick<InstituteUser, "id" | "role"> = {
      id: "admin-user-4",
      role: "admin",
    };

    // Manager can manage students
    expect(
      canManageTargetAccount("manager", managerCallerId, studentTarget, "reset_password")
    ).toBe(true);

    // Manager cannot manage teachers or admins
    expect(
      canManageTargetAccount("manager", managerCallerId, teacherTarget, "reset_password")
    ).toBe(false);
    expect(
      canManageTargetAccount("manager", managerCallerId, adminTarget, "delete")
    ).toBe(false);

    // Manager cannot impersonate users (only admin can)
    expect(
      canImpersonateUser("manager", managerCallerId, {
        id: studentTarget.id,
        role: "student",
        is_active: true,
      })
    ).toBe(false);
  });

  it("filters manager accounts appropriately in user list filters", () => {
    const users: InstituteUser[] = [
      {
        id: "m1",
        email: `pragati@${MANAGER_DOMAIN}`,
        role: "manager",
        full_name: "Pragati Sharma",
        phone: "9876543210",
        is_active: true,
        created_at: new Date().toISOString(),
      },
      {
        id: "a1",
        email: "admin@pradeepclasses.in",
        role: "admin",
        full_name: "Head Admin",
        phone: null,
        is_active: true,
        created_at: new Date().toISOString(),
      },
      {
        id: "s1",
        email: "student1@portal.local",
        role: "student",
        full_name: "Aman Gupta",
        phone: null,
        is_active: true,
        created_at: new Date().toISOString(),
      },
    ];

    // Filter by "admins" tab should include both admin and manager accounts
    const adminStaff = filterUsers(users, "admins", "");
    expect(adminStaff.map((u) => u.id)).toContain("m1");
    expect(adminStaff.map((u) => u.id)).toContain("a1");
    expect(adminStaff.map((u) => u.id)).not.toContain("s1");
  });

  it("resolves manager workspace path cleanly to /dashboard without unauthorized bounces", () => {
    expect(resolveWorkspacePath("manager", "/dashboard")).toBe("/dashboard");
    expect(resolveWorkspacePath("manager", "/students")).toBe("/students");
    expect(resolveWorkspacePath("manager", "/enquiries")).toBe("/enquiries");
    expect(resolveWorkspacePath("manager", "/menu")).toBe("/menu");
    expect(resolveWorkspacePath("manager", "/")).toBe("/dashboard");
  });

  it("provides complete mobile navigation and quick action controls for managers", () => {
    const navItems = getMobileNavItemsForRole("manager");
    expect(navItems.length).toBeGreaterThanOrEqual(4);
    expect(navItems.some((n) => n.path === "/dashboard")).toBe(true);

    const quickActions = getMobileQuickActionsForRole("manager");
    expect(quickActions.length).toBeGreaterThanOrEqual(3);
    expect(quickActions.some((a) => a.path === "/attendance")).toBe(true);
    expect(quickActions.some((a) => a.path === "/enquiries")).toBe(true);
  });

  it("gives manager role access to relevant quick jump modules", () => {
    const modules = getQuickJumpModulesForRole("manager");
    const moduleIds = modules.map((m) => m.id);
    expect(moduleIds).toContain("dashboard");
    expect(moduleIds).toContain("students");
    expect(moduleIds).toContain("enquiries");
    expect(moduleIds).toContain("batches");
    expect(moduleIds).toContain("attendance");
    expect(moduleIds).toContain("menu");
  });
});
