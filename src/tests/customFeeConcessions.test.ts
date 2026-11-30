import { describe, it, expect } from "vitest";

describe("Custom Fee & Concession Calculations", () => {
  it("calculates net payable amount after student scholarship concession", () => {
    const baseCourseFee = 15000;
    const concessionDiscount = 3000;
    const paidAmount = 5000;

    const netAmount = baseCourseFee - concessionDiscount;
    const balanceDue = netAmount - paidAmount;

    expect(netAmount).toBe(12000);
    expect(balanceDue).toBe(7000);
  });

  it("calculates custom syllabus package total fees", () => {
    const syllabusPackages = [
      { id: "pkg-1", name: "Complete Science & Math", fee: 18000 },
      { id: "pkg-2", name: "Single Subject Crash (Maths)", fee: 6000 },
      { id: "pkg-3", name: "Navodaya All-in-One Entrance", fee: 12000 },
    ];

    const chosenPkg = syllabusPackages.find(p => p.id === "pkg-2");
    expect(chosenPkg?.fee).toBe(6000);
  });
});
