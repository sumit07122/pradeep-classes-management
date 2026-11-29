import { describe, it } from "node:test";
import assert from "node:assert";

// Helper replicating Dashboard date range logic
function calculateDateRange(
  period: "today" | "yesterday" | "week" | "month" | "session" | "custom",
  customDate?: string,
  referenceDate: Date = new Date("2026-11-29T10:00:00Z")
) {
  const todayStr = referenceDate.toLocaleDateString("en-CA");

  if (period === "today") {
    return {
      startDate: todayStr,
      endDate: todayStr,
      periodLabel: "Today",
      isHistorical: false,
      isSingleDay: true,
    };
  }

  if (period === "yesterday") {
    const dYest = new Date(referenceDate);
    dYest.setDate(dYest.getDate() - 1);
    const yestStr = dYest.toLocaleDateString("en-CA");
    return {
      startDate: yestStr,
      endDate: yestStr,
      periodLabel: "Yesterday",
      isHistorical: true,
      isSingleDay: true,
    };
  }

  if (period === "week") {
    const dWeek = new Date(referenceDate);
    dWeek.setDate(dWeek.getDate() - 6);
    return {
      startDate: dWeek.toLocaleDateString("en-CA"),
      endDate: todayStr,
      periodLabel: "This Week",
      isHistorical: true,
      isSingleDay: false,
    };
  }

  if (period === "month") {
    const dMonth = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
    return {
      startDate: dMonth.toLocaleDateString("en-CA"),
      endDate: todayStr,
      periodLabel: "This Month",
      isHistorical: true,
      isSingleDay: false,
    };
  }

  if (period === "session") {
    return {
      startDate: "2026-04-01",
      endDate: "2027-03-31",
      periodLabel: "Session 2026-27",
      isHistorical: false,
      isSingleDay: false,
    };
  }

  const target = customDate || todayStr;
  const isPast = target < todayStr;
  const dTarget = new Date(target + "T12:00:00");
  const formatted = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dTarget);

  return {
    startDate: target,
    endDate: target,
    periodLabel: formatted,
    isHistorical: isPast,
    isSingleDay: true,
  };
}

// Helper verifying whether the settings assistance card should be visible
function shouldShowCredentialsAssistance(params: {
  role: string;
  isManagement: boolean;
  isOwner: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  email?: string;
  hasChangedPassword: boolean;
}): boolean {
  const isStudentOrTeacher = params.role === "student" || params.role === "teacher";
  const isExcludedRole =
    params.isManagement ||
    params.isOwner ||
    params.isAdmin ||
    params.isSuperAdmin ||
    Boolean(params.email?.toLowerCase().includes("admin@"));

  return isStudentOrTeacher && !isExcludedRole && !params.hasChangedPassword;
}

describe("Executive Dashboard Historical Date Navigator", () => {
  const refDate = new Date("2026-11-29T10:00:00");

  it("calculates 'today' correctly with non-historical flag", () => {
    const res = calculateDateRange("today", undefined, refDate);
    assert.strictEqual(res.startDate, "2026-11-29");
    assert.strictEqual(res.endDate, "2026-11-29");
    assert.strictEqual(res.isHistorical, false);
    assert.strictEqual(res.isSingleDay, true);
  });

  it("calculates 'yesterday' correctly as historical single day", () => {
    const res = calculateDateRange("yesterday", undefined, refDate);
    assert.strictEqual(res.startDate, "2026-11-28");
    assert.strictEqual(res.endDate, "2026-11-28");
    assert.strictEqual(res.isHistorical, true);
    assert.strictEqual(res.isSingleDay, true);
  });

  it("calculates 'week' as 7-day range ending today", () => {
    const res = calculateDateRange("week", undefined, refDate);
    assert.strictEqual(res.startDate, "2026-11-23");
    assert.strictEqual(res.endDate, "2026-11-29");
    assert.strictEqual(res.isHistorical, true);
    assert.strictEqual(res.isSingleDay, false);
  });

  it("calculates 'month' from 1st of current month to today", () => {
    const res = calculateDateRange("month", undefined, refDate);
    assert.strictEqual(res.startDate, "2026-11-01");
    assert.strictEqual(res.endDate, "2026-11-29");
    assert.strictEqual(res.isHistorical, true);
    assert.strictEqual(res.isSingleDay, false);
  });

  it("calculates 'session' as the standard academic fiscal year", () => {
    const res = calculateDateRange("session", undefined, refDate);
    assert.strictEqual(res.startDate, "2026-04-01");
    assert.strictEqual(res.endDate, "2027-03-31");
    assert.strictEqual(res.isHistorical, false);
    assert.strictEqual(res.isSingleDay, false);
  });

  it("handles custom date selection and flags past dates as historical", () => {
    const res = calculateDateRange("custom", "2026-11-15", refDate);
    assert.strictEqual(res.startDate, "2026-11-15");
    assert.strictEqual(res.endDate, "2026-11-15");
    assert.strictEqual(res.isHistorical, true);
    assert.strictEqual(res.isSingleDay, true);
  });
});

describe("Settings Page Credentials Notice Guard", () => {
  it("never shows credentials notice to Owner", () => {
    const visible = shouldShowCredentialsAssistance({
      role: "owner",
      isManagement: true,
      isOwner: true,
      isAdmin: false,
      isSuperAdmin: false,
      email: "admin@pradeepclasses.in",
      hasChangedPassword: false,
    });
    assert.strictEqual(visible, false);
  });

  it("never shows credentials notice to Admin", () => {
    const visible = shouldShowCredentialsAssistance({
      role: "admin",
      isManagement: true,
      isOwner: false,
      isAdmin: true,
      isSuperAdmin: false,
      email: "admin@pradeepclasses.in",
      hasChangedPassword: false,
    });
    assert.strictEqual(visible, false);
  });

  it("shows credentials notice to new student who hasn't changed default password", () => {
    const visible = shouldShowCredentialsAssistance({
      role: "student",
      isManagement: false,
      isOwner: false,
      isAdmin: false,
      isSuperAdmin: false,
      email: "pc001@student.pradeepclasses.in",
      hasChangedPassword: false,
    });
    assert.strictEqual(visible, true);
  });

  it("hides credentials notice once student changes their password", () => {
    const visible = shouldShowCredentialsAssistance({
      role: "student",
      isManagement: false,
      isOwner: false,
      isAdmin: false,
      isSuperAdmin: false,
      email: "pc001@student.pradeepclasses.in",
      hasChangedPassword: true,
    });
    assert.strictEqual(visible, false);
  });

  it("shows credentials notice to teacher who hasn't changed default password", () => {
    const visible = shouldShowCredentialsAssistance({
      role: "teacher",
      isManagement: false,
      isOwner: false,
      isAdmin: false,
      isSuperAdmin: false,
      email: "avinash.sir@faculty.pradeepclasses.in",
      hasChangedPassword: false,
    });
    assert.strictEqual(visible, true);
  });

  it("hides credentials notice once teacher changes their password", () => {
    const visible = shouldShowCredentialsAssistance({
      role: "teacher",
      isManagement: false,
      isOwner: false,
      isAdmin: false,
      isSuperAdmin: false,
      email: "avinash.sir@faculty.pradeepclasses.in",
      hasChangedPassword: true,
    });
    assert.strictEqual(visible, false);
  });
});
