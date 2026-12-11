import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildWhatsAppDirectLink,
  computeFeeReceivablesAgingAndReminders,
  computeFinancialAnalytics,
  computeAttendanceAnalytics,
  computeAcademicPerformanceAnalytics,
  computeEnquiryFunnelAnalytics,
  resolveAcademicGrade,
} from "../utils/phase6Analytics";
import {
  buildStudentProgressReportCardHtml,
  buildStudentFeeStatementHtml,
  buildExecutiveFinancialReportHtml,
  buildExamMeritScorecardHtml,
  buildEnquiryFunnelReportHtml,
} from "../utils/pdfReportGenerator";
import type { FeeRecord } from "../types/fees";
import type { Exam, ExamMark, StudentExamResult } from "../types/academics";
import type { AdmissionEnquiry } from "../services/enquiryService";

describe("Phase 5 Security Completeness & Phase 6 Advanced Features Unit Tests", () => {
  it("verifies Phase 5 migration 0047 enforces server-side input validation and audit triggers on enquiries, exams, and exam_marks", () => {
    const sqlPath = path.resolve(
      process.cwd(),
      "supabase/migrations/0047_phase5_security_rls_audit_and_backup_hardening.sql"
    );
    const sql = fs.readFileSync(sqlPath, "utf-8");

    assert.ok(sql.includes("trg_validate_admission_enquiries"), "Should validate admission_enquiries server-side");
    assert.ok(sql.includes("trg_validate_exams"), "Should validate exams server-side");
    assert.ok(sql.includes("trg_validate_exam_marks"), "Should validate exam_marks server-side");
    assert.ok(sql.includes("CREATE TRIGGER trg_auto_audit_%I"), "Should dynamically create trg_auto_audit triggers");
    assert.ok(sql.includes("'admission_enquiries'"), "Should include admission_enquiries in auto-audit array");
    assert.ok(sql.includes("'exams'"), "Should include exams in auto-audit array");
    assert.ok(sql.includes("'exam_marks'"), "Should include exam_marks in auto-audit array");
    assert.ok(sql.includes("'whatsapp_settings'"), "Should include whatsapp_settings in auto-audit array");
  });

  it("buildWhatsAppDirectLink normalizes 10-digit Indian numbers and encodes messages safely", () => {
    const url = buildWhatsAppDirectLink("98765 43210", "Namaste from Pradeep Classes");
    assert.equal(
      url,
      "https://wa.me/919876543210?text=Namaste%20from%20Pradeep%20Classes"
    );
    assert.equal(buildWhatsAppDirectLink("12345", "invalid"), null);
  });

  it("computeFeeReceivablesAgingAndReminders classifies upcoming, current, overdue 8-30d, and critical 31+d invoices accurately", () => {
    const refDate = "2026-05-15";
    const sampleRecords: FeeRecord[] = [
      {
        id: "fee-upcoming",
        student_id: "s-1",
        student_name: "Aarav Sharma",
        admission_no: "PC-001",
        batch_name: "Class 10th",
        parent_name: "Rajesh Sharma",
        parent_phone: "9876543210",
        title: "May Installment",
        fee_type: "installment",
        amount: 5000,
        discount_amount: 0,
        paid_amount: 1000,
        balance_due: 4000,
        due_date: "2026-05-18", // 3 days in future -> upcoming_due
        status: "partial",
        created_at: "2026-05-01T00:00:00Z",
      },
      {
        id: "fee-current",
        student_id: "s-2",
        student_name: "Diya Verma",
        admission_no: "PC-002",
        batch_name: "Class 9th",
        parent_name: "Sunil Verma",
        parent_phone: "9876543211",
        title: "May Tuition",
        fee_type: "monthly",
        amount: 3000,
        discount_amount: 0,
        paid_amount: 0,
        balance_due: 3000,
        due_date: "2026-05-12", // 3 days overdue -> current_due
        status: "overdue",
        created_at: "2026-05-01T00:00:00Z",
      },
      {
        id: "fee-overdue",
        student_id: "s-3",
        student_name: "Rohan Gupta",
        admission_no: "PC-003",
        batch_name: "Class 10th",
        parent_name: "Anil Gupta",
        parent_phone: "9876543212",
        title: "April Tuition",
        fee_type: "monthly",
        amount: 4500,
        discount_amount: 0,
        paid_amount: 0,
        balance_due: 4500,
        due_date: "2026-04-30", // 15 days overdue -> overdue_8_to_30
        status: "overdue",
        created_at: "2026-04-01T00:00:00Z",
      },
      {
        id: "fee-critical",
        student_id: "s-4",
        student_name: "Sneha Singh",
        admission_no: "PC-004",
        batch_name: "Class 8th",
        parent_name: "Vikram Singh",
        parent_phone: "9876543213",
        title: "March Tuition",
        fee_type: "monthly",
        amount: 6000,
        discount_amount: 0,
        paid_amount: 0,
        balance_due: 6000,
        due_date: "2026-03-25", // 51 days overdue -> critical_31_plus
        status: "overdue",
        created_at: "2026-03-01T00:00:00Z",
      },
    ];

    const report = computeFeeReceivablesAgingAndReminders(sampleRecords, refDate);

    assert.equal(report.candidates.length, 4);
    assert.equal(report.totalOutstanding, 17500);
    assert.equal(report.distinctStudentsWithDues, 4);

    const bucketMap = Object.fromEntries(report.buckets.map((b) => [b.bucket, b]));
    assert.equal(bucketMap.upcoming_due.count, 1);
    assert.equal(bucketMap.upcoming_due.totalAmount, 4000);
    assert.equal(bucketMap.current_due.count, 1);
    assert.equal(bucketMap.current_due.totalAmount, 3000);
    assert.equal(bucketMap.overdue_8_to_30.count, 1);
    assert.equal(bucketMap.overdue_8_to_30.totalAmount, 4500);
    assert.equal(bucketMap.critical_31_plus.count, 1);
    assert.equal(bucketMap.critical_31_plus.totalAmount, 6000);

    // Candidates should be sorted most overdue first
    assert.equal(report.candidates[0].record_id, "fee-critical");
    assert.equal(report.candidates[0].bucket, "critical_31_plus");
    assert.ok(report.candidates[0].whatsapp_web_url?.startsWith("https://wa.me/919876543213"));
  });

  it("computeFinancialAnalytics calculates batch realization, collection efficiency, and operating margin", () => {
    const feeRecords: FeeRecord[] = [
      {
        id: "f1",
        student_id: "s1",
        batch_name: "Batch 10th",
        title: "Term 1",
        fee_type: "lump_sum",
        amount: 10000,
        discount_amount: 1000,
        paid_amount: 6000,
        balance_due: 3000,
        due_date: "2026-05-01",
        status: "partial",
        created_at: "2026-04-01",
      },
    ];

    const result = computeFinancialAnalytics({
      feeRecords,
      incomes: [],
      expenses: [
        {
          id: "e1",
          title: "Campus Rent",
          category: "rent",
          amount: 2000,
          payment_method: "bank_transfer",
          expense_date: "2026-05-02",
          status: "approved",
          created_at: "2026-05-02",
        },
      ],
      feePayments: [
        {
          id: "p1",
          fee_record_id: "f1",
          student_id: "s1",
          receipt_no: "REC-01",
          amount: 6000,
          payment_mode: "upi",
          payment_date: "2026-05-03",
          is_reversal: false,
          student_name: "Aarav",
          admission_no: "PC-01",
          batch_name: "Batch 10th",
          fee_title: "Term 1",
        },
      ],
      referenceDateStr: "2026-05-15",
    });

    assert.equal(result.grossRevenue, 6000);
    assert.equal(result.tuitionCollected, 6000);
    assert.equal(result.aging.totalOutstanding, 3000);
    assert.equal(result.netOperatingSurplus, 4000);
    assert.equal(result.batchRealization.length, 1);
    assert.equal(result.batchRealization[0].batch_name, "Batch 10th");
    assert.equal(result.paymentModeVelocity[0].mode, "UPI");
  });

  it("computeAttendanceAnalytics categorizes student compliance tiers", () => {
    const analytics = computeAttendanceAnalytics([
      { attendance_percentage: 95 },
      { attendance_percentage: 80 },
      { attendance_percentage: 65 },
      { attendance_percentage: 50 },
    ]);

    assert.equal(analytics.totalTrackedStudents, 4);
    assert.equal(analytics.compliantCount, 2);
    assert.equal(analytics.defaulterCount, 2);
    assert.equal(analytics.criticalCount, 1);
    assert.equal(analytics.tiers.find((t) => t.tier === "exemplary")?.count, 1);
    assert.equal(analytics.tiers.find((t) => t.tier === "compliant")?.count, 1);
    assert.equal(analytics.tiers.find((t) => t.tier === "watchlist")?.count, 1);
    assert.equal(analytics.tiers.find((t) => t.tier === "critical")?.count, 1);
  });

  it("computeAcademicPerformanceAnalytics & resolveAcademicGrade compute subject mastery and grade distribution", () => {
    assert.equal(resolveAcademicGrade(94), "A+");
    assert.equal(resolveAcademicGrade(82), "A");
    assert.equal(resolveAcademicGrade(32), "F");

    const exam: Exam = {
      id: "ex-1",
      batch_id: "b-1",
      batch_name: "Class 10th",
      title: "Physics Unit Test",
      subject: "Physics",
      exam_date: "2026-05-10",
      total_marks: 100,
      passing_marks: 40,
      is_published: true,
      created_at: "2026-05-01",
    };
    const marks: ExamMark[] = [
      {
        id: "m1",
        exam_id: "ex-1",
        student_id: "s1",
        student_name: "Aarav Sharma",
        admission_no: "PC-001",
        marks_obtained: 92,
        is_absent: false,
        percentage: 92,
        grade: "A+",
        rank: 1,
      },
      {
        id: "m2",
        exam_id: "ex-1",
        student_id: "s2",
        student_name: "Diya Verma",
        admission_no: "PC-002",
        marks_obtained: 76,
        is_absent: false,
        percentage: 76,
        grade: "B",
        rank: 2,
      },
    ];

    const perf = computeAcademicPerformanceAnalytics({ exam, scorecardMarks: marks });
    assert.equal(perf.totalEvaluations, 2);
    assert.equal(perf.overallPassRatePercent, 100);
    assert.equal(perf.overallAveragePercentage, 84);
    assert.equal(perf.topScorePercentage, 92);
  });

  it("computeEnquiryFunnelAnalytics computes conversion rates, source attribution, and class demand", () => {
    const enquiries: AdmissionEnquiry[] = [
      {
        id: "e1",
        student_name: "Student 1",
        parent_name: "Parent 1",
        phone: "9876543210",
        class_level: "10th",
        preferred_batch: "Morning",
        message: "[Walk-in / Campus Visit] Interested in Science",
        source_page: "/enquiries",
        status: "enrolled",
        follow_up_notes: null,
        created_at: new Date().toISOString(),
      },
      {
        id: "e2",
        student_name: "Student 2",
        parent_name: "Parent 2",
        phone: "9876543211",
        class_level: "9th",
        preferred_batch: "Evening",
        message: "Demo request",
        source_page: "/courses",
        status: "demo_scheduled",
        follow_up_notes: null,
        created_at: new Date().toISOString(),
      },
    ];

    const funnel = computeEnquiryFunnelAnalytics(enquiries);
    assert.equal(funnel.totalLeads, 2);
    assert.equal(funnel.enrollmentConversionRatePercent, 50);
    assert.equal(funnel.demoBookingRatePercent, 100);
    assert.equal(funnel.activePipelineCount, 1);
  });

  it("PDF report HTML builders escape untrusted inputs and generate clean printable documents", () => {
    const xssExamResults: StudentExamResult[] = [
      {
        exam_id: "ex1",
        title: "<script>alert(1)</script> Unit Test",
        exam_title: "<script>alert(1)</script> Unit Test",
        subject: "Mathematics",
        exam_date: "2026-05-10",
        total_marks: 100,
        passing_marks: 40,
        marks_obtained: 88,
        is_absent: false,
        percentage: 88,
        grade: "A",
        rank: 1,
      } as any,
    ];

    const reportCardHtml = buildStudentProgressReportCardHtml({
      studentName: "Aarav <img src=x onerror=alert(1)>",
      admissionNo: "PC-2026-001",
      batchName: "Class 10th",
      attendanceRate: 92,
      attendedSessions: 23,
      totalSessions: 25,
      examResults: xssExamResults,
    });

    assert.ok(!reportCardHtml.includes("<script>"), "Report card HTML must escape script tags");
    assert.ok(reportCardHtml.includes("Progress Report Card"));

    const feeHtml = buildStudentFeeStatementHtml({
      studentName: "Aarav Sharma",
      admissionNo: "PC-2026-001",
      batchName: "Class 10th",
      feeRecords: [],
      totalBilled: 12000,
      totalPaid: 10000,
      totalDue: 2000,
    });
    assert.ok(feeHtml.includes("Fee Account Statement"));

    const finHtml = buildExecutiveFinancialReportHtml({
      analytics: computeFinancialAnalytics({
        feeRecords: [],
        incomes: [],
        expenses: [],
        feePayments: [],
      }),
    });
    assert.ok(finHtml.includes("Executive Financial Analytics &amp; P&amp;L Report"));

    const meritHtml = buildExamMeritScorecardHtml({
      exam: {
        id: "ex1",
        batch_id: "b1",
        title: "Midterm Exam",
        subject: "Science",
        exam_date: "2026-05-10",
        total_marks: 100,
        passing_marks: 40,
        is_published: true,
        created_at: "2026-05-01",
      },
      marks: [],
    });
    assert.ok(meritHtml.includes("Examination Merit List &amp; Scorecard"));

    const funnelHtml = buildEnquiryFunnelReportHtml({
      enquiries: [],
    });
    assert.ok(funnelHtml.includes("Admission &amp; Enquiry Conversion Report"));
  });
});
