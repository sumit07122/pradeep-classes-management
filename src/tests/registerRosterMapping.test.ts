import { describe, it, expect } from "vitest";

describe("Physical Register Batch Allocation Mapping", () => {
  const getBatchForClass = (className: string) => {
    const c = className.toLowerCase().trim();
    if (["ukg", "kg", "u.k.g", "1st", "ist", "2nd", "iind"].includes(c)) return "Btach K.G-2nd Class";
    if (["3rd", "iiird", "4th", "ivth"].includes(c)) return "Batch 3rd-4th Class";
    if (["5th", "v", "vth", "6th", "vi", "vith"].includes(c)) return "Entrance Batch 4th-6th Class";
    if (["7th", "vii", "viith", "8th", "viii", "viiith"].includes(c)) return "Entrance Batch 7th-8th Class";
    if (["9th", "ix", "ixth"].includes(c)) return "Batch 9th";
    if (["10th", "x", "xth"].includes(c)) return "Batch 10th";
    return "Special Target Batch";
  };

  it("maps each class from register sheet to its exact coaching batch", () => {
    expect(getBatchForClass("ukg")).toBe("Btach K.G-2nd Class");
    expect(getBatchForClass("1st")).toBe("Btach K.G-2nd Class");
    expect(getBatchForClass("2nd")).toBe("Btach K.G-2nd Class");
    expect(getBatchForClass("3rd")).toBe("Batch 3rd-4th Class");
    expect(getBatchForClass("4th")).toBe("Batch 3rd-4th Class");
    expect(getBatchForClass("5th")).toBe("Entrance Batch 4th-6th Class");
    expect(getBatchForClass("6th")).toBe("Entrance Batch 4th-6th Class");
    expect(getBatchForClass("7th")).toBe("Entrance Batch 7th-8th Class");
    expect(getBatchForClass("8th")).toBe("Entrance Batch 7th-8th Class");
    expect(getBatchForClass("9th")).toBe("Batch 9th");
    expect(getBatchForClass("10th")).toBe("Batch 10th");
    expect(getBatchForClass("11th")).toBe("Special Target Batch");
  });
});
