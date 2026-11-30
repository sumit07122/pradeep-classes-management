import { describe, it, expect } from "vitest";

describe("Timetable Weekly Replication & Room Clash Check", () => {
  it("detects timing conflict in same physical classroom", () => {
    const isRoomClash = (
      slot1: { room: string; day: string; start: string; end: string },
      slot2: { room: string; day: string; start: string; end: string }
    ) => {
      if (slot1.room !== slot2.room || slot1.day !== slot2.day) return false;
      return slot1.start < slot2.end && slot2.start < slot1.end;
    };

    const clash = isRoomClash(
      { room: "Junior wing", day: "Monday", start: "16:00", end: "18:00" },
      { room: "Junior wing", day: "Monday", start: "17:00", end: "19:00" }
    );
    expect(clash).toBe(true);

    const noClashDifferentRoom = isRoomClash(
      { room: "Junior wing", day: "Monday", start: "16:00", end: "18:00" },
      { room: "Senior wing", day: "Monday", start: "16:00", end: "18:00" }
    );
    expect(noClashDifferentRoom).toBe(false);

    const noClashSequential = isRoomClash(
      { room: "Office-IN", day: "Monday", start: "16:00", end: "17:00" },
      { room: "Office-IN", day: "Monday", start: "17:00", end: "18:00" }
    );
    expect(noClashSequential).toBe(false);
  });
});
