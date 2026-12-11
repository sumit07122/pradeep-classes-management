import { describe, it, expect } from "vitest";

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

function shouldShowCredentialsAssistance(params: {
  role: string;
  isManagement: boolean;
  isOwner: boolean;
  isAdmin: boolean;
  email?: string;
  hasChangedPassword: boolean;
}): boolean {
  const isStudentOrTeacher = params.role === "student" || params.role === "teacher";
  const isExcludedRole =
    params.isManagement ||
    params.isOwner ||
    params.isAdmin ||
    Boolean(params.email?.toLowerCase().includes("admin@"));

  return isStudentOrTeacher && !isExcludedRole && !params.hasChangedPassword;
}

describe("Executive Dashboard Historical Date Navigator", () => {
  const refDate = new Date("2026-11-29T10:00:00");

  it("calculates 'today' correctly with non-historical flag", () => {
    const res = calculateDateRange("today", undefined, refDate);
    expect(res.startDate).toBe("2026-11-29");
    expect(res.endDate).toBe("2026-11-29");
    expect(res.isHistorical).toBe(false);
    expect(res.isSingleDay).toBe(true);
  });

  it("calculates 'yesterday' correctly as historical single day", () => {
    const res = calculateDateRange("yesterday", undefined, refDate);
    expect(res.startDate).toBe("2026-11-28");
    expect(res.endDate).toBe("2026-11-28");
    expect(res.isHistorical).toBe(true);
    expect(res.isSingleDay).toBe(true);
  });

  it("calculates 'week' as 7-day range ending today", () => {
    const res = calculateDateRange("week", undefined, refDate);
    expect(res.startDate).toBe("2026-11-23");
    expect(res.endDate).toBe("2026-11-29");
    expect(res.isHistorical).toBe(true);
    expect(res.isSingleDay).toBe(false);
  });

  it("calculates 'month' from 1st of current month to today", () => {
    const res = calculateDateRange("month", undefined, refDate);
    expect(res.startDate).toBe("2026-11-01");
    expect(res.endDate).toBe("2026-11-29");
    expect(res.isHistorical).toBe(true);
    expect(res.isSingleDay).toBe(false);
  });

  it("calculates 'session' as the standard academic fiscal year", () => {
    const res = calculateDateRange("session", undefined, refDate);
    expect(res.startDate).toBe("2026-04-01");
    expect(res.endDate).toBe("2027-03-31");
    expect(res.isHistorical).toBe(false);
    expect(res.isSingleDay).toBe(false);
  });

  it("handles custom date selection and flags past dates as historical", () => {
    const res = calculateDateRange("custom", "2026-11-15", refDate);
    expect(res.startDate).toBe("2026-11-15");
    expect(res.endDate).toBe("2026-11-15");
    expect(res.isHistorical).toBe(true);
    expect(res.isSingleDay).toBe(true);
  });
});

describe("Settings Page Credentials Notice Guard", () => {
  it("never shows credentials notice to Owner", () => {
    expect(
      shouldShowCredentialsAssistance({
        role: "admin",
        isManagement: true,
        isOwner: true,
        isAdmin: false,
        email: "admin@pradeepclasses.in",
        hasChangedPassword: false,
      })
    ).toBe(false);
  });

  it("never shows credentials notice to Admin", () => {
    expect(
      shouldShowCredentialsAssistance({
        role: "admin",
        isManagement: true,
        isOwner: false,
        isAdmin: true,
        email: "admin@pradeepclasses.in",
        hasChangedPassword: false,
      })
    ).toBe(false);
  });

  it("shows credentials notice to new student who hasn't changed default password", () => {
    expect(
      shouldShowCredentialsAssistance({
        role: "student",
        isManagement: false,
        isOwner: false,
        isAdmin: false,
        email: "pc001@student.pradeepclasses.in",
        hasChangedPassword: false,
      })
    ).toBe(true);
  });

  it("hides credentials notice once student changes their password", () => {
    expect(
      shouldShowCredentialsAssistance({
        role: "student",
        isManagement: false,
        isOwner: false,
        isAdmin: false,
        email: "pc001@student.pradeepclasses.in",
        hasChangedPassword: true,
      })
    ).toBe(false);
  });

  it("shows credentials notice to teacher who hasn't changed default password", () => {
    expect(
      shouldShowCredentialsAssistance({
        role: "teacher",
        isManagement: false,
        isOwner: false,
        isAdmin: false,
        email: "avinash.sir@faculty.pradeepclasses.in",
        hasChangedPassword: false,
      })
    ).toBe(true);
  });

  it("hides credentials notice once teacher changes their password", () => {
    expect(
      shouldShowCredentialsAssistance({
        role: "teacher",
        isManagement: false,
        isOwner: false,
        isAdmin: false,
        email: "avinash.sir@faculty.pradeepclasses.in",
        hasChangedPassword: true,
      })
    ).toBe(false);
  });
});
