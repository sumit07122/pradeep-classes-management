import React from "react";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import type { AuthContextType } from "../context/AuthContext";
import { ProtectedRoute } from "../routes/ProtectedRoute";
import { Login } from "../pages/Login";
import { Unauthorized } from "../pages/Unauthorized";
import { resolveWorkspacePath } from "../utils/financeHelpers";
import type { UserRole } from "../types";

function createMockAuthContext(overrides: Partial<AuthContextType> = {}): AuthContextType {
  return {
    user: {
      id: "test-user-id",
      email: "student@pradeepclasses.in",
      role: "student",
      full_name: "Test Student",
      is_active: true,
      created_at: new Date().toISOString(),
    },
    role: "student",
    isAuthenticated: true,
    isLoading: false,
    authError: null,
    signIn: async () => ({ success: true }),
    signOut: async () => {},
    clearError: () => {},
    ...overrides,
  };
}

export function getAuthorizedWorkspacePath(role: string): string {
  return resolveWorkspacePath(role);
}

export function formatUnauthorizedMessage(currentRole: string, requiredRoles: string[]): string {
  const rolesText = requiredRoles && requiredRoles.length > 0 ? requiredRoles.join(" or ") : "higher";
  return `Access Restricted: You are currently signed in as '${currentRole}'. That section requires ${rolesText} clearance.`;
}

describe("ProtectedRoute RBAC Redirects & Auth Views", () => {
  it("redirects authenticated role mismatch to /unauthorized with required state", () => {
    let capturedElement: any = null;

    function TestHarness() {
      capturedElement = ProtectedRoute({
        children: React.createElement("div", null, "Secret Admin Section"),
        allowedRoles: ["admin", "owner"] as UserRole[],
      });
      return React.createElement("div", null, "rendered");
    }

    const mockAuth = createMockAuthContext({
      isAuthenticated: true,
      role: "student" as UserRole,
    });

    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/admin/settings"] },
        React.createElement(
          AuthContext.Provider,
          { value: mockAuth },
          React.createElement(TestHarness)
        )
      )
    );

    expect(capturedElement).not.toBeNull();
    expect(capturedElement.props.to).toBe("/unauthorized");
    expect(capturedElement.props.replace).toBe(true);
    expect(capturedElement.props.state?.unauthorized).toBe(true);
    expect(capturedElement.props.state?.requiredRoles).toEqual(["admin", "owner"]);
    expect(capturedElement.props.state?.currentRole).toBe("student");
    expect(capturedElement.props.state?.from?.pathname).toBe("/admin/settings");
  });

  it("redirects unauthenticated visitors to /login preserving attempted path", () => {
    let capturedElement: any = null;

    function TestHarness() {
      capturedElement = ProtectedRoute({
        children: React.createElement("div", null, "Members Area"),
        allowedRoles: ["student"] as UserRole[],
      });
      return React.createElement("div", null, "rendered");
    }

    const mockAuth = createMockAuthContext({
      isAuthenticated: false,
      user: null,
      role: "owner" as UserRole,
    });

    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/portal"] },
        React.createElement(
          AuthContext.Provider,
          { value: mockAuth },
          React.createElement(TestHarness)
        )
      )
    );

    expect(capturedElement.props.to).toBe("/login");
    expect(capturedElement.props.replace).toBe(true);
    expect(capturedElement.props.state?.unauthorized).toBeUndefined();
    expect(capturedElement.props.state?.from?.pathname).toBe("/portal");
  });

  it("allows authorized users through without redirect", () => {
    let capturedElement: any = null;

    function TestHarness() {
      capturedElement = ProtectedRoute({
        children: React.createElement("div", { id: "allowed" }, "Welcome Admin"),
        allowedRoles: ["admin", "owner"] as UserRole[],
      });
      return React.createElement("div", null, "rendered");
    }

    const mockAuth = createMockAuthContext({
      isAuthenticated: true,
      role: "admin" as UserRole,
    });

    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/dashboard"] },
        React.createElement(
          AuthContext.Provider,
          { value: mockAuth },
          React.createElement(TestHarness)
        )
      )
    );

    expect(capturedElement).not.toBeNull();
    expect(capturedElement.props.to).toBeUndefined();
  });

  it("maps workspace return paths safely across roles", () => {
    expect(getAuthorizedWorkspacePath("student")).toBe("/portal");
    expect(getAuthorizedWorkspacePath("accountant")).toBe("/finance");
    expect(getAuthorizedWorkspacePath("owner")).toBe("/dashboard");
    expect(getAuthorizedWorkspacePath("admin")).toBe("/dashboard");
    expect(getAuthorizedWorkspacePath("teacher")).toBe("/dashboard");
    expect(getAuthorizedWorkspacePath("unknown")).toBe("/unauthorized");
  });

  it("formats unauthorized alert banner messages consistently", () => {
    expect(formatUnauthorizedMessage("student", ["admin", "owner"])).toBe(
      "Access Restricted: You are currently signed in as 'student'. That section requires admin or owner clearance."
    );
    expect(formatUnauthorizedMessage("teacher", ["owner"])).toBe(
      "Access Restricted: You are currently signed in as 'teacher'. That section requires owner clearance."
    );
  });

  it("renders alert banner and return action on Login when navigated with unauthorized state", () => {
    const mockAuth = createMockAuthContext({
      isAuthenticated: true,
      role: "student" as UserRole,
    });

    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        {
          initialEntries: [
            {
              pathname: "/login",
              state: {
                unauthorized: true,
                currentRole: "student",
                requiredRoles: ["admin", "owner"],
              },
            },
          ],
        },
        React.createElement(
          AuthContext.Provider,
          { value: mockAuth },
          React.createElement(Login)
        )
      )
    );

    expect(
      html.includes(
        "Access Restricted: You are currently signed in as &#x27;student&#x27;. That section requires admin or owner clearance."
      ) ||
        html.includes(
          "Access Restricted: You are currently signed in as 'student'. That section requires admin or owner clearance."
        )
    ).toBe(true);
    expect(html).toContain("← Return to Authorized Workspace");
    expect(html.includes('type="text"') || html.includes('type="email"')).toBe(true);
    expect(html).toContain('type="password"');
  });

  it("renders clean split-screen Login without mascot or parent copy on normal visit", () => {
    const mockAuth = createMockAuthContext({
      isAuthenticated: false,
    });

    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/login"] },
        React.createElement(
          AuthContext.Provider,
          { value: mockAuth },
          React.createElement(Login)
        )
      )
    );

    expect(html).not.toContain("Access Restricted: You are currently signed in as");
    expect(html).not.toContain("← Return to Authorized Workspace");
    expect(html.toLowerCase()).not.toContain("parents");
    expect(html).toContain("Remember login ID");
    expect(html.includes('type="text"') || html.includes('type="email"')).toBe(true);
    expect(html).toContain('type="password"');
  });

  it("provides role-appropriate return links on Unauthorized fallback page", () => {
    const studentAuth = createMockAuthContext({
      isAuthenticated: true,
      role: "student" as UserRole,
    });

    const studentHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/unauthorized"] },
        React.createElement(
          AuthContext.Provider,
          { value: studentAuth },
          React.createElement(Unauthorized)
        )
      )
    );

    expect(studentHtml).toContain("Return to Student Portal");
    expect(studentHtml).toContain("Student Authorized Links:");

    const staffAuth = createMockAuthContext({
      isAuthenticated: true,
      role: "teacher" as UserRole,
    });

    const staffHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/unauthorized"] },
        React.createElement(
          AuthContext.Provider,
          { value: staffAuth },
          React.createElement(Unauthorized)
        )
      )
    );

    expect(staffHtml).toContain("Return to Authorized Workspace");
    expect(staffHtml).not.toContain("Student Authorized Links:");

    const unauthAuth = createMockAuthContext({
      isAuthenticated: false,
    });

    const unauthHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/unauthorized"] },
        React.createElement(
          AuthContext.Provider,
          { value: unauthAuth },
          React.createElement(Unauthorized)
        )
      )
    );

    expect(unauthHtml).toContain("Return to Sign In");
    expect(unauthHtml).toContain("Sign In to Account");
  });
});
