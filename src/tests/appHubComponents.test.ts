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

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

// 1. MiniDonutRing handles zero-value segments safely without NaN
const zeroRingHtml = renderToStaticMarkup(
  React.createElement(MiniDonutRing, {
    segments: [
      { value: 0, color: "#22c55e", label: "P" },
      { value: 0, color: "#f43f5e", label: "Ab" },
    ],
    centerLabel: "Dec",
  })
);
assert(!zeroRingHtml.includes("NaN"), "Zero-value MiniDonutRing must not contain NaN");
assert(zeroRingHtml.includes("Dec"), "MiniDonutRing must render centerLabel");
assert(zeroRingHtml.includes("dark:text-slate-100"), "MiniDonutRing must include dark mode center label class");

// 2. MiniDonutRing handles positive segments cleanly
const activeRingHtml = renderToStaticMarkup(
  React.createElement(MiniDonutRing, {
    segments: [
      { value: 2, color: "#22c55e", label: "P" },
      { value: 3, color: "#f43f5e", label: "Ab" },
    ],
    centerLabel: "Dec",
  })
);
assert(!activeRingHtml.includes("NaN"), "Active MiniDonutRing must not contain NaN");
assert(activeRingHtml.includes("#22c55e") && activeRingHtml.includes("#f43f5e"), "MiniDonutRing must render segment colors");

// 3. WaveHeroCard renders identity, badge, meta lines, legend, and donut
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
assert(heroHtml.includes("UJJWAL GUPTA"), "WaveHeroCard must render title");
assert(heroHtml.includes("IX - A"), "WaveHeroCard must render badgeText");
assert(heroHtml.includes("9034"), "WaveHeroCard must render meta value");

// 4. DualKpiRow renders left progress card and right summary + Pay CTA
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
assert(kpiHtml.includes("90.9%"), "DualKpiRow must render left valueText");
assert(kpiHtml.includes("Pay"), "DualKpiRow must render right CTA label");
assert(kpiHtml.includes("₹18,300"), "DualKpiRow must render dueValue");

// 5. RemarkStrip renders both notice items
const remarkHtml = renderToStaticMarkup(
  React.createElement(RemarkStrip, {
    left: { icon: FileText, label: "Document Remark:", value: "2 verified" },
    right: { icon: MessageSquare, label: "General/Fee Remark:", value: "1 due" },
  })
);
assert(remarkHtml.includes("Document Remark:") && remarkHtml.includes("General/Fee Remark:"), "RemarkStrip must render both labels");

// 6. LauncherSectionCard renders 4-column tile grid and View More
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
assert(launcherHtml.includes("grid-cols-4"), "LauncherSectionCard must use 4-column grid");
assert(launcherHtml.includes("View More"), "LauncherSectionCard must render actionLabel");

// 7. BentoSkeleton includes dedicated dark mode surfaces
const skeletonHtml = renderToStaticMarkup(React.createElement(BentoSkeleton));
assert(skeletonHtml.includes("dark:bg-[#111c2e]"), "BentoSkeleton must include dark mode card surface");
assert(skeletonHtml.includes("dark:bg-slate-800"), "BentoSkeleton must include dark mode skeleton shimmer bars");

// 8. queryCache stores, reads, and invalidates entries synchronously
setQueryCache("dashboard:today", { count: 42 });
const hit = getQueryCache<{ count: number }>("dashboard:today");
assert(Boolean(hit && hit.isFresh && hit.data.count === 42), "queryCache must return fresh cached entry");
invalidateQueryCache("dashboard:");
assert(getQueryCache("dashboard:today") === null, "invalidateQueryCache must remove matching prefix");

// 9. Role specifications cover all 5 campus roles with defined actions and default settings
const allRoles = ["owner", "admin", "accountant", "teacher", "student"] as const;
for (const r of allRoles) {
  const spec = getRoleSpecification(r);
  assert(spec.role === r, `getRoleSpecification(${r}) must return role=${r}`);
  assert(Boolean(spec.displayTitle && spec.shortBadge && spec.primaryDashboardPath), `Role ${r} must define title, badge, and primaryDashboardPath`);
  assert(spec.dashboardActions.length >= 6, `Role ${r} must define at least 6 dashboard actions`);
}
assert(ROLE_SPECIFICATIONS.accountant.primaryDashboardPath === "/finance", "Accountant primaryDashboardPath must be /finance");
assert(ROLE_SPECIFICATIONS.student.primaryDashboardPath === "/portal", "Student primaryDashboardPath must be /portal");

const adminDef = getAdminSettings();
assert(adminDef.attendanceThresholdPct === 75, "Default admin attendance threshold must be 75%");
const finDef = getFinanceSettings();
assert(finDef.receiptPrefix === "PC-REC-2026-", "Default finance receipt prefix must be PC-REC-2026-");
const teacherDef = getTeacherSettings();
assert(teacherDef.defaultRollCallStatus === "present", "Default teacher roll call status must be present");
const studentDef = getStudentSettings();
assert(studentDef.defaultPortalLandingTab === "overview", "Default student start tab must be overview");
assert(typeof saveAdminSettings === "function" && typeof saveFinanceSettings === "function" && typeof saveTeacherSettings === "function" && typeof saveStudentSettings === "function", "All role settings save helpers must be functions");

// 10. Remembered credentials helpers & user role filtering
assert(typeof getRememberedLogin === "function" && typeof saveRememberedLogin === "function" && typeof clearRememberedLogin === "function", "Remembered credentials helpers must be functions");

const sampleUsers = [
  { id: "1", full_name: "Pradeep Owner", email: "owner@pradeepclasses.in", role: "owner" as const, is_active: true, created_at: "" },
  { id: "2", full_name: "Campus Admin", email: "admin@pradeepclasses.in", role: "admin" as const, is_active: true, created_at: "" },
];
const visibleToOwner = filterUsers(sampleUsers, "all", "");
assert(visibleToOwner.length === 2, "filterUsers must return all institute users");

console.log("All App-Hub component, queryCache, roleCapabilities, and rememberedCredentials tests passed");
