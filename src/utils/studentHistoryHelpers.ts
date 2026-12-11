import type { AttendanceStatus } from "../types/attendance";
import type { StudentExamResult } from "../types/academics";
import type { FeeRecord } from "../types/fees";

export interface StudentFeeHistorySummary {
  totalGross: number;
  totalConcession: number;
  totalNetBilled: number;
  totalPaid: number;
  balanceDue: number;
  overdueCount: number;
  paidInvoicesCount: number;
  pendingInvoicesCount: number;
}

export function summarizeStudentFees(
  records: FeeRecord[],
  todayIso: string
): StudentFeeHistorySummary {
  let totalGross = 0;
  let totalConcession = 0;
  let totalNetBilled = 0;
  let totalPaid = 0;
  let balanceDue = 0;
  let overdueCount = 0;
  let paidInvoicesCount = 0;
  let pendingInvoicesCount = 0;

  for (const r of records) {
    const gross = Math.max(0, Number(r.amount) || 0);
    const concession = Math.min(gross, Math.max(0, Number(r.discount_amount ?? r.concession_amount) || 0));
    const net = Math.max(0, gross - concession);
    const paid = Math.max(0, Number(r.paid_amount) || 0);
    const balance = Math.max(0, Number.isFinite(Number(r.balance_due)) ? Number(r.balance_due) : net - paid);

    totalGross += gross;
    totalConcession += concession;
    totalNetBilled += net;
    totalPaid += paid;
    balanceDue += balance;

    if (r.status === "paid" || balance === 0) {
      paidInvoicesCount += 1;
    } else {
      pendingInvoicesCount += 1;
      if (r.due_date && r.due_date < todayIso) {
        overdueCount += 1;
      }
    }
  }

  return {
    totalGross,
    totalConcession,
    totalNetBilled,
    totalPaid,
    balanceDue,
    overdueCount,
    paidInvoicesCount,
    pendingInvoicesCount,
  };
}

export interface StudentAttendanceHistorySummary {
  totalSessions: number;
  attendedSessions: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  leaveCount: number;
  attendanceRate: number;
  isDefaulter: boolean;
}

export function summarizeStudentAttendanceFromLogs(
  logs: Array<{ status: AttendanceStatus }>
): StudentAttendanceHistorySummary {
  let presentCount = 0;
  let lateCount = 0;
  let absentCount = 0;
  let leaveCount = 0;

  for (const row of logs) {
    if (row.status === "present") presentCount += 1;
    else if (row.status === "late") lateCount += 1;
    else if (row.status === "absent") absentCount += 1;
    else if (row.status === "leave") leaveCount += 1;
  }

  const totalSessions = logs.length;
  const attendedSessions = presentCount + lateCount;
  const attendanceRate = totalSessions > 0 ? Math.round((attendedSessions / totalSessions) * 100) : 100;

  return {
    totalSessions,
    attendedSessions,
    presentCount,
    lateCount,
    absentCount,
    leaveCount,
    attendanceRate,
    isDefaulter: totalSessions > 0 && attendanceRate < 75,
  };
}

export interface StudentExamHistorySummary {
  totalExams: number;
  appearedCount: number;
  absentCount: number;
  passedCount: number;
  averagePercentage: number;
  bestPercentage: number;
}

export function summarizeStudentExams(results: StudentExamResult[]): StudentExamHistorySummary {
  const totalExams = results.length;
  if (totalExams === 0) {
    return {
      totalExams: 0,
      appearedCount: 0,
      absentCount: 0,
      passedCount: 0,
      averagePercentage: 0,
      bestPercentage: 0,
    };
  }

  let appearedCount = 0;
  let absentCount = 0;
  let passedCount = 0;
  let pctSum = 0;
  let bestPercentage = 0;

  for (const r of results) {
    if (r.is_absent) {
      absentCount += 1;
    } else {
      appearedCount += 1;
      const pct = Math.max(0, Number(r.percentage) || 0);
      pctSum += pct;
      if (pct > bestPercentage) bestPercentage = pct;
      if (r.is_passed) passedCount += 1;
    }
  }

  const averagePercentage = appearedCount > 0 ? Math.round(pctSum / appearedCount) : 0;

  return {
    totalExams,
    appearedCount,
    absentCount,
    passedCount,
    averagePercentage,
    bestPercentage: Math.round(bestPercentage),
  };
}
