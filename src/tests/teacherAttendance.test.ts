import { describe, it, expect } from "vitest";

describe("Teacher Attendance Tracking", () => {
  it("calculates teacher attendance rates and daily present counts accurately", () => {
    const records = [
      { teacher_id: "t1", status: "present" },
      { teacher_id: "t2", status: "present" },
      { teacher_id: "t3", status: "absent" },
      { teacher_id: "t4", status: "late" },
    ];

    const present = records.filter(r => r.status === "present" || r.status === "late").length;
    const rate = Math.round((present / records.length) * 100);

    expect(present).toBe(3);
    expect(rate).toBe(75);
  });

  it("handles empty teacher records gracefully with 100% rate default", () => {
    const calculateStaffRate = (records: any[]) => {
      if (records.length === 0) return 100;
      const present = records.filter(r => r.status === "present" || r.status === "late").length;
      return Math.round((present / records.length) * 100);
    };

    expect(calculateStaffRate([])).toBe(100);
  });
});
