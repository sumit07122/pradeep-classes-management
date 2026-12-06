export interface PortalFeeInstruction {
  hasDue: boolean;
  headline: string;
  instructionText: string;
}

export function buildPortalFeeInstructions(params: {
  totalDue: number;
  instituteName: string;
  institutePhone?: string | null;
}): PortalFeeInstruction {
  const safeDue = Math.max(0, Number.isFinite(params.totalDue) ? params.totalDue : 0);
  const contact = params.institutePhone?.trim() || "+91 81261 80408";

  if (safeDue <= 0) {
    return {
      hasDue: false,
      headline: "All dues cleared — no pending balance",
      instructionText: `Your fee account with ${params.instituteName} is up to date. You can download any past receipt below.`,
    };
  }

  return {
    hasDue: true,
    headline: `Pending Balance: ₹${safeDue.toLocaleString("en-IN")}`,
    instructionText: `Pay via Cash, Bank Transfer, or UPI at the ${params.instituteName} front desk, or contact ${contact} with your Admission ID to confirm UPI payment and generate your official receipt.`,
  };
}

export interface PortalScheduleSlot {
  subject: string;
  day_of_week: string;
  start_time: string;
  end_time: string;
  room_number?: string | null;
  teacher_name?: string | null;
}

export interface PortalHomeworkSummaryItem {
  id: string;
  title: string;
  due_date: string;
  submitted?: boolean;
}

export interface PortalExamSummaryItem {
  exam_title: string;
  subject: string;
  marks_obtained: number;
  total_marks: number;
  percentage: number;
  grade: string;
  is_absent?: boolean;
}

export interface PortalFirstScreenSummary {
  nextClassTitle: string;
  nextClassSubtitle: string;
  pendingHomeworkCount: number;
  nextHomeworkDueText: string;
  feeDueFormatted: string;
  hasFeeDue: boolean;
  latestScoreValue: string;
  latestScoreSubtitle: string;
}

export function computePortalFirstScreenSummary(params: {
  todayClasses: PortalScheduleSlot[];
  weeklyTimetable: PortalScheduleSlot[];
  nowMinutes?: number;
  homeworkList: PortalHomeworkSummaryItem[];
  totalFeeDue: number;
  examResults: PortalExamSummaryItem[];
}): PortalFirstScreenSummary {
  const nowMin =
    typeof params.nowMinutes === "number"
      ? params.nowMinutes
      : new Date().getHours() * 60 + new Date().getMinutes();

  const toMinutes = (hhmm: string) => {
    const [h, m] = (hhmm || "00:00").split(":").map((v) => Number(v) || 0);
    return h * 60 + m;
  };

  const upcomingToday = params.todayClasses.find(
    (slot) => toMinutes(slot.end_time) >= nowMin
  );
  const chosenSlot = upcomingToday ?? params.todayClasses[0] ?? params.weeklyTimetable[0];

  const nextClassTitle = chosenSlot ? chosenSlot.subject : "No class scheduled";
  const nextClassSubtitle = chosenSlot
    ? `${upcomingToday ? "Today" : chosenSlot.day_of_week} · ${chosenSlot.start_time.slice(
        0,
        5
      )}–${chosenSlot.end_time.slice(0, 5)}${
        chosenSlot.room_number ? ` · ${chosenSlot.room_number}` : ""
      }`
    : "Check full weekly schedule";

  const unsubmitted = params.homeworkList
    .filter((h) => !h.submitted)
    .slice()
    .sort((a, b) => (a.due_date || "").localeCompare(b.due_date || ""));
  const pendingHomeworkCount = unsubmitted.length;
  const nextHomeworkDueText =
    pendingHomeworkCount > 0
      ? `Next due ${unsubmitted[0].due_date}`
      : "All assignments submitted";

  const safeDue = Math.max(0, Number(params.totalFeeDue) || 0);
  const hasFeeDue = safeDue > 0;
  const feeDueFormatted = hasFeeDue
    ? `₹${safeDue.toLocaleString("en-IN")}`
    : "Settled";

  const latest = params.examResults[0];
  const latestScoreValue = latest
    ? latest.is_absent
      ? "Absent"
      : `${latest.percentage.toFixed(0)}% (${latest.grade})`
    : "No scores yet";
  const latestScoreSubtitle = latest
    ? `${latest.subject} · ${
        latest.is_absent ? latest.exam_title : `${latest.marks_obtained}/${latest.total_marks}`
      }`
    : "Published marks appear here";

  return {
    nextClassTitle,
    nextClassSubtitle,
    pendingHomeworkCount,
    nextHomeworkDueText,
    feeDueFormatted,
    hasFeeDue,
    latestScoreValue,
    latestScoreSubtitle,
  };
}
