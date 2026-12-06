import { describe, it, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BookOpen, GraduationCap, IndianRupee, FileText, MessageSquare } from "lucide-react";
import {
  MiniDonutRing,
  WaveHeroCard,
  DualKpiRow,
  RemarkStrip,
  LauncherSectionCard,
  BentoSkeleton,
} from "../components/hub";
import { getQueryCache, setQueryCache, invalidateQueryCache } from "../utils/queryCache";
import {
  ROLE_SPECIFICATIONS,
  getRoleSpecification,
  getAdminSettings,
  saveAdminSettings,
  getFinanceSettings,
  saveFinanceSettings,
  getTeacherSettings,
  saveTeacherSettings,
  getStudentSettings,
  saveStudentSettings,
} from "../utils/roleCapabilities";
import {
  getRememberedLogin,
  saveRememberedLogin,
  clearRememberedLogin,
} from "../utils/rememberedCredentials";
import { filterUsers } from "../components/users/UserManagementTab";

describe("App-Hub Components, QueryCache, Role Capabilities & Remembered Login", () => {
  it("MiniDonutRing renders safe percentages with zero-value and active segments", () => {
    const zeroRingHtml = renderToStaticMarkup(
      React.createElement(MiniDonutRing, {
        segments: [
          { value: 0, color: "#22c55e", label: "P" },
          { value: 0, color: "#f43f5e", label: "Ab" },
        ],
        centerLabel: "Dec",
      })
    );
    expect(zeroRingHtml.includes("NaN")).toBe(false);
    expect(zeroRingHtml.includes("Dec")).toBe(true);
    expect(zeroRingHtml.includes("dark:text-slate-100")).toBe(true);

    const activeRingHtml = renderToStaticMarkup(
      React.createElement(MiniDonutRing, {
        segments: [
          { value: 2, color: "#22c55e", label: "P" },
          { value: 3, color: "#f43f5e", label: "Ab" },
        ],
        centerLabel: "Dec",
      })
    );
    expect(activeRingHtml.includes("NaN")).toBe(false);
    expect(activeRingHtml.includes("#22c55e") && activeRingHtml.includes("#f43f5e")).toBe(true);
  });

  it("WaveHeroCard, DualKpiRow, RemarkStrip, LauncherSectionCard & BentoSkeleton render cleanly", () => {
    const heroHtml = renderToStaticMarkup(
      React.createElement(WaveHeroCard, {
        avatarFallback: "UG",
        isOnline: true,
        title: "UJJWAL GUPTA",
        badgeText: "IX - A",
        metaLines: [
          { label: "Roll No", value: "9034", tone: "accent" },
          { label: "Attend", value: "Ab", tone: "danger" },
        ],
        rightLegend: [
          { label: "P", value: 2, dotColor: "#22c55e" },
          { label: "Ab", value: 3, dotColor: "#f43f5e" },
        ],
        donut: React.createElement(MiniDonutRing, {
          segments: [{ value: 2, color: "#22c55e" }],
          centerLabel: "Dec",
        }),
      })
    );
    expect(heroHtml.includes("UJJWAL GUPTA")).toBe(true);
    expect(heroHtml.includes("IX - A")).toBe(true);
    expect(heroHtml.includes("9034")).toBe(true);

    const kpiHtml = renderToStaticMarkup(
      React.createElement(DualKpiRow, {
        left: {
          icon: GraduationCap,
          title: "Attendance",
          valueText: "90.9%",
          progressPercent: 90.9,
          footerLeft: "This Month",
          footerRight: "90.9%",
        },
        right: {
          icon: IndianRupee,
          primaryLabel: "Total Fee",
          primaryValue: "₹37,100",
          secondaryLabel: "T. Paid",
          secondaryValue: "₹18,800",
          dueLabel: "Total due",
          dueValue: "₹18,300",
          ctaLabel: "Pay",
          onCtaClick: () => {},
        },
      })
    );
    expect(kpiHtml.includes("90.9%")).toBe(true);
    expect(kpiHtml.includes("Pay")).toBe(true);
    expect(kpiHtml.includes("₹18,300")).toBe(true);

    const remarkHtml = renderToStaticMarkup(
      React.createElement(RemarkStrip, {
        left: { icon: FileText, label: "Document Remark:", value: "2 verified" },
        right: { icon: MessageSquare, label: "General/Fee Remark:", value: "1 due" },
      })
    );
    expect(remarkHtml.includes("Document Remark:") && remarkHtml.includes("General/Fee Remark:")).toBe(true);

    const launcherHtml = renderToStaticMarkup(
      React.createElement(LauncherSectionCard, {
        title: "Academics",
        icon: BookOpen,
        actionLabel: "View More",
        onActionClick: () => {},
        items: [
          { id: "hw", label: "Homework", icon: BookOpen, onClick: () => {} },
          { id: "syl", label: "Syllabus", icon: BookOpen, onClick: () => {} },
          { id: "mat", label: "Study Material", icon: BookOpen, onClick: () => {} },
          { id: "assign", label: "Assignment", icon: BookOpen, onClick: () => {} },
        ],
      })
    );
    expect(launcherHtml.includes("grid-cols-4")).toBe(true);
    expect(launcherHtml.includes("View More")).toBe(true);

    const skeletonHtml = renderToStaticMarkup(React.createElement(BentoSkeleton));
    expect(skeletonHtml.includes("dark:bg-[#111c2e]")).toBe(true);
    expect(skeletonHtml.includes("dark:bg-slate-800")).toBe(true);
  });

  it("queryCache, roleCapabilities, and rememberedCredentials store identifier only (never password)", () => {
    setQueryCache("dashboard:today", { count: 42 });
    const hit = getQueryCache<{ count: number }>("dashboard:today");
    expect(Boolean(hit && hit.isFresh && hit.data.count === 42)).toBe(true);
    invalidateQueryCache("dashboard:");
    expect(getQueryCache("dashboard:today")).toBeNull();

    const allRoles = ["owner", "admin", "accountant", "teacher", "student"] as const;
    for (const r of allRoles) {
      const spec = getRoleSpecification(r);
      expect(spec.role).toBe(r);
      expect(spec.dashboardActions.length >= 6).toBe(true);
    }
    expect(ROLE_SPECIFICATIONS.accountant.primaryDashboardPath).toBe("/finance");
    expect(ROLE_SPECIFICATIONS.student.primaryDashboardPath).toBe("/portal");
    expect(getAdminSettings().attendanceThresholdPct).toBe(75);
    expect(getFinanceSettings().receiptPrefix).toBe("PC-REC-2026-");
    expect(getTeacherSettings().defaultRollCallStatus).toBe("present");
    expect(getStudentSettings().defaultPortalLandingTab).toBe("overview");
    expect(typeof saveAdminSettings).toBe("function");
    expect(typeof saveFinanceSettings).toBe("function");
    expect(typeof saveTeacherSettings).toBe("function");
    expect(typeof saveStudentSettings).toBe("function");

    const store = new Map<string, string>();
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    };
    saveRememberedLogin("PC-2026-0042");
    const rawSaved = Array.from(store.values()).join(" ");
    expect(rawSaved).toContain("PC-2026-0042");
    expect(rawSaved.toLowerCase()).not.toContain("password");
    expect(getRememberedLogin()).toEqual({ identifier: "PC-2026-0042", rememberMe: true });
    clearRememberedLogin();
    expect(getRememberedLogin()).toEqual({ identifier: "", rememberMe: false });

    const sampleUsers = [
      { id: "1", full_name: "Pradeep Owner", email: "owner@pradeepclasses.in", role: "owner" as const, is_active: true, created_at: "" },
      { id: "2", full_name: "Campus Admin", email: "admin@pradeepclasses.in", role: "admin" as const, is_active: true, created_at: "" },
    ];
    expect(filterUsers(sampleUsers, "all", "").length).toBe(2);
  });
});
