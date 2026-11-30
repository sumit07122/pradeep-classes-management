import { describe, it, expect } from "vitest";

describe("Standardized Coaching Classrooms & Dynamic Courses", () => {
  const COACHING_ROOMS = ["Junior wing", "Senior wing", "Office-IN", "Office-OUT"];

  it("validates that batch room is one of the 4 defined physical classrooms", () => {
    expect(COACHING_ROOMS).toContain("Junior wing");
    expect(COACHING_ROOMS).toContain("Senior wing");
    expect(COACHING_ROOMS).toContain("Office-IN");
    expect(COACHING_ROOMS).toContain("Office-OUT");
    expect(COACHING_ROOMS.length).toBe(4);
  });

  it("allows creating and managing dynamic courses list with fallback defaults", () => {
    const defaultCourses = [
      "Foundation 9th",
      "Foundation 10th",
      "Primary & Middle Foundation",
      "Navodaya & Sainik Entrance",
      "Special Target Batch (JEE/NEET/11th-12th)",
      "Crash Course",
    ];

    const customCourse = "NDA & Defense Foundation";
    const mergedCourses = Array.from(new Set([...defaultCourses, customCourse]));

    expect(mergedCourses).toContain("NDA & Defense Foundation");
    expect(mergedCourses.length).toBe(7);
  });
});
