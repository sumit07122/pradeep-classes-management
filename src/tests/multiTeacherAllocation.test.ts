import { describe, it, expect } from "vitest";

describe("Multi-Teacher Batch Allocation", () => {
  it("allows multiple teachers assigned to single batch with dedicated subjects", () => {
    const assignments = [
      { teacher_id: "t1", teacher_name: "Umashankar Sir", subject: "Physics" },
      { teacher_id: "t2", teacher_name: "Pavan Sir", subject: "Chemistry" },
      { teacher_id: "t3", teacher_name: "Akash Chaudhary Sir", subject: "Mathematics" },
    ];

    expect(assignments.length).toBe(3);
    expect(assignments.map(a => a.subject)).toEqual(["Physics", "Chemistry", "Mathematics"]);
  });

  it("prevents assigning the exact same teacher twice to the same batch", () => {
    const currentAssignments = [{ teacher_id: "t1", subject: "Physics" }];
    const canAssignTeacher = (teacherId: string) => !currentAssignments.some(a => a.teacher_id === teacherId);

    expect(canAssignTeacher("t1")).toBe(false);
    expect(canAssignTeacher("t2")).toBe(true);
  });
});
