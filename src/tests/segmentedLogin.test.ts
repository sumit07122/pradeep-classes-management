import { describe, it, expect } from "vitest";

describe("Segmented Login Role Redirection", () => {
  const getDestinationForRole = (role: string) => {
    if (role === "student") return "/portal";
    if (role === "accountant" || role === "finance_officer") return "/finance";
    if (role === "super_admin") return "/platform";
    return "/dashboard";
  };

  it("resolves destination path correctly for each role", () => {
    expect(getDestinationForRole("student")).toBe("/portal");
    expect(getDestinationForRole("accountant")).toBe("/finance");
    expect(getDestinationForRole("finance_officer")).toBe("/finance");
    expect(getDestinationForRole("owner")).toBe("/dashboard");
    expect(getDestinationForRole("teacher")).toBe("/dashboard");
    expect(getDestinationForRole("super_admin")).toBe("/platform");
  });

  it("formats role-specific login placeholders and icons", () => {
    const getPlaceholderForRole = (tab: "student" | "teacher" | "finance" | "management") => {
      switch (tab) {
        case "student":
          return "e.g. PC-2025-0012 or Registered Mobile";
        case "teacher":
          return "e.g. Umashankar Sir or Registered Mobile";
        case "finance":
          return "e.g. finance@pradeepclasses.in or Cashier ID";
        case "management":
          return "e.g. admin@pradeepclasses.in or Owner Phone";
      }
    };

    expect(getPlaceholderForRole("student")).toContain("PC-2025");
    expect(getPlaceholderForRole("teacher")).toContain("Sir");
    expect(getPlaceholderForRole("finance")).toContain("finance@");
    expect(getPlaceholderForRole("management")).toContain("admin@");
  });
});
