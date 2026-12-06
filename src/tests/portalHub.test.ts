import { describe, it, expect } from "vitest";
import {
  buildPortalFeeInstructions,
  computePortalFirstScreenSummary,
} from "../utils/portalHubHelpers";

describe("Portal Hub Helpers & Mobile First-Screen Summary", () => {
  it("formats fee payment instructions for due balances and settled accounts", () => {
    const dueInfo = buildPortalFeeInstructions({
      totalDue: 18300,
      instituteName: "Pradeep Classes",
      institutePhone: "+91 81261 80408",
    });
    expect(dueInfo.hasDue).toBe(true);
    expect(dueInfo.headline).toContain("18,300");
    expect(dueInfo.instructionText).toContain("+91 81261 80408");

    const settledInfo = buildPortalFeeInstructions({
      totalDue: 0,
      instituteName: "Pradeep Classes",
    });
    expect(settledInfo.hasDue).toBe(false);
    expect(settledInfo.headline.toLowerCase()).toContain("cleared");
  });

  it("computes Next Class, Homework Due, Fee Due, and Latest Score for student mobile first screen", () => {
    const summary = computePortalFirstScreenSummary({
      todayClasses: [
        {
          subject: "Physics",
          day_of_week: "Monday",
          start_time: "15:00",
          end_time: "16:00",
          room_number: "Hall A",
        },
        {
          subject: "Mathematics",
          day_of_week: "Monday",
          start_time: "17:00",
          end_time: "18:00",
          room_number: "Room 202",
        },
      ],
      weeklyTimetable: [],
      nowMinutes: 16 * 60 + 30,
      homeworkList: [
        { id: "hw-1", title: "Trigonometry Sheet", due_date: "2026-12-08", submitted: false },
        { id: "hw-2", title: "Optics Notes", due_date: "2026-12-07", submitted: true },
      ],
      totalFeeDue: 4500,
      examResults: [
        {
          exam_title: "Unit Test 3",
          subject: "Physics",
          marks_obtained: 46,
          total_marks: 50,
          percentage: 92,
          grade: "A+",
        },
      ],
    });

    expect(summary.nextClassTitle).toBe("Mathematics");
    expect(summary.nextClassSubtitle).toContain("17:00–18:00");
    expect(summary.nextClassSubtitle).toContain("Room 202");
    expect(summary.pendingHomeworkCount).toBe(1);
    expect(summary.nextHomeworkDueText).toContain("2026-12-08");
    expect(summary.hasFeeDue).toBe(true);
    expect(summary.feeDueFormatted).toBe("₹4,500");
    expect(summary.latestScoreValue).toBe("92% (A+)");
    expect(summary.latestScoreSubtitle).toContain("46/50");
  });

  it("handles settled fees, completed homework, and missing scores cleanly", () => {
    const summary = computePortalFirstScreenSummary({
      todayClasses: [],
      weeklyTimetable: [
        {
          subject: "Chemistry",
          day_of_week: "Tuesday",
          start_time: "16:00",
          end_time: "17:00",
        },
      ],
      homeworkList: [{ id: "hw-2", title: "Done", due_date: "2026-12-07", submitted: true }],
      totalFeeDue: 0,
      examResults: [],
    });

    expect(summary.nextClassTitle).toBe("Chemistry");
    expect(summary.nextClassSubtitle).toContain("Tuesday");
    expect(summary.pendingHomeworkCount).toBe(0);
    expect(summary.hasFeeDue).toBe(false);
    expect(summary.feeDueFormatted).toBe("Settled");
    expect(summary.latestScoreValue).toBe("No scores yet");
  });
});
