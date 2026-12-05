import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BookOpen, GraduationCap, IndianRupee, FileText, MessageSquare } from "lucide-react";
import {
  MiniDonutRing,
  WaveHeroCard,
  DualKpiRow,
  RemarkStrip,
  LauncherSectionCard,
} from "../components/hub";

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

console.log("All App-Hub component tests passed");
