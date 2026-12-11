import test from "node:test";
import assert from "node:assert/strict";
import {
  summarizeStudentAttendanceFromLogs,
  summarizeStudentExams,
  summarizeStudentFees,
} from "../utils/studentHistoryHelpers";
import {
  buildMergedStudentFieldPatch,
  describeMergedFieldPatch,
  findDuplicateStudentGroups,
  findPotentialDuplicateStudents,
} from "../utils/studentDeduplication";
import {
  buildStudentImportPreview,
  parseCsvStudentRows,
} from "../utils/studentImportParser";
import type { FeeRecord, School, Student, StudentExamResult } from "../types";

function makeStudent(overrides: Partial<Student>): Student {
  return {
    id: overrides.id || "st-1",
    admission_no: overrides.admission_no || "PC-2026-001",
    full_name: overrides.full_name || "Aarav Sharma",
    class_name: overrides.class_name || "10th",
    batch_name: overrides.batch_name || "10th Foundation",
    batch_id: overrides.batch_id || "batch-10a",
    phone: overrides.phone ?? "9876543210",
    status: overrides.status || "active",
    created_at: overrides.created_at || "2026-04-02T10:00:00Z",
    is_demo: false,
    ...overrides,
  };
}

test("summarizeStudentFees computes billed, collected, pending, and overdue accurately", () => {
  const records: FeeRecord[] = [
    {
      id: "f1",
      student_id: "st-1",
      title: "Term 1 Tuition",
      amount: 12000,
      paid_amount: 12000,
      discount_amount: 0,
      due_date: "2026-04-10",
      status: "paid",
    },
    {
      id: "f2",
      student_id: "st-1",
      title: "Term 2 Tuition",
      amount: 12000,
      paid_amount: 5000,
      discount_amount: 1000,
      due_date: "2026-05-10",
      status: "partial",
    },
    {
      id: "f3",
      student_id: "st-1",
      title: "Term 3 Tuition",
      amount: 10000,
      paid_amount: 0,
      discount_amount: 0,
      due_date: "2026-12-20",
      status: "pending",
    },
  ];

  const summary = summarizeStudentFees(records, "2026-06-01");
  assert.equal(summary.totalGross, 34000);
  assert.equal(summary.totalConcession, 1000);
  assert.equal(summary.totalNetBilled, 33000);
  assert.equal(summary.totalPaid, 17000);
  assert.equal(summary.balanceDue, 16000);
  assert.equal(summary.overdueCount, 1); // f2 overdue on 2026-06-01
});

test("summarizeStudentAttendanceFromLogs & summarizeStudentExams compute percentages safely", () => {
  const att = summarizeStudentAttendanceFromLogs([
    { status: "present" },
    { status: "late" },
    { status: "absent" },
    { status: "present" },
    { status: "leave" },
  ]);
  assert.equal(att.totalSessions, 5);
  assert.equal(att.attendedSessions, 3); // present + late
  assert.equal(att.absentCount, 1);
  assert.equal(att.attendanceRate, 60);
  assert.equal(att.isDefaulter, true);

  const exams: StudentExamResult[] = [
    {
      exam_id: "e1",
      exam_title: "Physics Unit Test 1",
      subject: "Physics",
      exam_date: "2026-05-01",
      total_marks: 50,
      marks_obtained: 45,
      is_absent: false,
      grade: "A+",
      percentage: 90,
      is_passed: true,
    },
    {
      exam_id: "e2",
      exam_title: "Chemistry Unit Test 1",
      subject: "Chemistry",
      exam_date: "2026-05-05",
      total_marks: 50,
      marks_obtained: 15,
      is_absent: false,
      grade: "F",
      percentage: 30,
      is_passed: false,
    },
  ];
  const examSum = summarizeStudentExams(exams);
  assert.equal(examSum.totalExams, 2);
  assert.equal(examSum.passedCount, 1);
  assert.equal(examSum.averagePercentage, 60);
  assert.equal(examSum.bestPercentage, 90);
});

test("shared parent/student phone number NEVER flags siblings with distinct names as duplicates", () => {
  const existing: Student[] = [
    makeStudent({
      id: "sib-1",
      admission_no: "PC-2026-010",
      full_name: "Aarav Sharma",
      class_name: "10th",
      phone: "9876543210",
      parent_phone: "9876543211",
      father_name: "Rajesh Sharma",
      school_name: "Seth M.R. Jaipuria School",
    }),
  ];

  // Live check on sibling Diya Sharma sharing exact same phones and father
  const potential = findPotentialDuplicateStudents(
    {
      full_name: "Diya Sharma",
      phone: "9876543210",
      parent_phone: "9876543211",
      father_name: "Rajesh Sharma",
      school_name: "Seth M.R. Jaipuria School",
      class_name: "8th",
    },
    existing
  );
  assert.equal(potential.length, 0);

  // Directory group scan with both siblings
  const groups = findDuplicateStudentGroups([
    existing[0],
    makeStudent({
      id: "sib-2",
      admission_no: "PC-2026-011",
      full_name: "Diya Sharma",
      class_name: "8th",
      batch_id: "batch-8a",
      phone: "9876543210",
      parent_phone: "9876543211",
      father_name: "Rajesh Sharma",
      school_name: "Seth M.R. Jaipuria School",
    }),
  ]);
  assert.equal(groups.length, 0);
});

test("findDuplicateStudentGroups separates Same Name & Father (Review) as needs_review", () => {
  const groups = findDuplicateStudentGroups([
    makeStudent({
      id: "r1",
      admission_no: "PC-2026-201",
      full_name: "Kunal Verma",
      father_name: "Suresh Verma",
      phone: "",
      parent_phone: "",
      class_name: "9th",
      batch_id: "b1",
    }),
    makeStudent({
      id: "r2",
      admission_no: "PC-2026-202",
      full_name: "kunal verma",
      father_name: "Suresh Verma",
      phone: "",
      parent_phone: "",
      class_name: "10th",
      batch_id: "b2",
    }),
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].reason, "Same Name & Father (Review)");
  assert.equal(groups[0].confidence, "needs_review");
});

test("buildMergedStudentFieldPatch fills missing fields safely and picks earliest admission date", () => {
  const primary = makeStudent({
    id: "p1",
    full_name: "Rohan Singh",
    phone: "9811122233",
    joined_on: "2026-05-10",
    school_name: "Primary Existing School",
    father_name: "",
    date_of_birth: "",
    city: "",
  });
  const dup = makeStudent({
    id: "d1",
    full_name: "Rohan Singh",
    phone: "9999999999",
    joined_on: "2026-04-02",
    school_name: "Other School",
    school_board: "CBSE",
    father_name: "Mahesh Singh",
    date_of_birth: "2010-08-15",
    city: "Mathura",
  });

  const patch = buildMergedStudentFieldPatch(primary, [dup]);
  assert.equal(patch.school_name, undefined); // never overwrites populated field
  assert.equal(patch.phone, undefined);
  assert.equal(patch.father_name, "Mahesh Singh");
  assert.equal(patch.date_of_birth, "2010-08-15");
  assert.equal(patch.school_board, "CBSE");
  assert.equal(patch.joined_on, "2026-04-02"); // picks earlier registration/admission date

  const labels = describeMergedFieldPatch(patch);
  assert.ok(labels.includes("Father Name"));
  assert.ok(labels.includes("DOB"));
  assert.ok(labels.includes("Earlier Admission Date"));
});

test("CSV bulk import maps Registration Date, catches intra-batch duplicates, and keeps shared-phone siblings", () => {
  const csv = [
    "full_name,registration_date,class_name,school_name,father_name,father_phone,mother_name",
    "Aarav Sharma,02/04/2026,10th,Seth M.R. Jaipuria School,Rajesh Sharma,9876543211,Sunita Sharma",
    "Diya Sharma,2026-04-02,8th,Seth M.R. Jaipuria School,Rajesh Sharma,9876543211,Sunita Sharma",
    "Aarav Sharma,03/04/2026,10th,Seth M.R. Jaipuria School,Rajesh Sharma,9876543211,Sunita Sharma",
  ].join("\n");

  const parsed = parseCsvStudentRows(csv);
  assert.equal(parsed.rows.length, 3);
  assert.equal(parsed.rows[0].joined_on, "2026-04-02");
  assert.equal(parsed.rows[0].father_phone, "9876543211");
  assert.equal(parsed.rows[0].parent_phone, "9876543211");

  const schools: School[] = [
    {
      id: "sch-1",
      name: "Seth M.R. Jaipuria School",
      normalized_name: "seth mr jaipuria school",
      board: "CBSE",
      district: "Mathura",
      is_active: true,
    },
  ];
  const preview = buildStudentImportPreview(parsed.rows, [], schools);
  assert.equal(preview.items[0].include, true);
  assert.equal(preview.items[1].include, true); // Sibling Diya sharing father_phone MUST NOT be flagged!
  assert.equal(preview.items[1].duplicateStatus, "none");
  assert.equal(preview.items[2].include, false); // Second Aarav in same file IS caught!
  assert.equal(preview.items[2].duplicateStatus, "possible_duplicate");
  assert.match(preview.items[2].duplicateReason || "", /Row #2/i);
});
