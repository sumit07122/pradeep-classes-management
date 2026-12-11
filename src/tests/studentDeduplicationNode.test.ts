import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeStudentName,
  normalizePhoneDigits,
  scorePrimaryStudent,
  findDuplicateStudentGroups,
  findPotentialDuplicateStudents,
} from "../utils/studentDeduplication";
import type { Student } from "../types";

function makeStudent(overrides: Partial<Student>): Student {
  return {
    id: overrides.id || "st-1",
    admission_no: overrides.admission_no || "PC-2026-001",
    full_name: overrides.full_name || "Rohan Sharma",
    class_name: overrides.class_name || "9th",
    batch_name: overrides.batch_name || "Batch 9th A",
    batch_id: overrides.batch_id || "batch-9a",
    phone: overrides.phone ?? "+91 9876543210",
    status: overrides.status || "active",
    created_at: overrides.created_at || "2026-04-01T10:00:00Z",
    is_demo: false,
    ...overrides,
  };
}

test("normalizeStudentName & normalizePhoneDigits handle formatting variants", () => {
  assert.equal(normalizeStudentName("  Rohan   K. Sharma "), "rohan k sharma");
  assert.equal(normalizePhoneDigits("+91 98765-43210"), "9876543210");
  assert.equal(normalizePhoneDigits("09876543210"), "9876543210");
  assert.equal(normalizePhoneDigits("N/A"), "");
});

test("findDuplicateStudentGroups groups same name + phone and keeps portal-linked record first", () => {
  const roster: Student[] = [
    makeStudent({
      id: "dup-new",
      admission_no: "PC-2026-099",
      full_name: "Aarav Gupta",
      phone: "9811122233",
      created_at: "2026-05-01T10:00:00Z",
    }),
    makeStudent({
      id: "primary-linked",
      admission_no: "PC-2026-014",
      full_name: "  aarav  gupta ",
      phone: "+91 98111-22233",
      profile_id: "profile-uuid-1",
      created_at: "2026-05-05T10:00:00Z",
    }),
    makeStudent({
      id: "distinct-student",
      admission_no: "PC-2026-015",
      full_name: "Priya Verma",
      phone: "9999988888",
    }),
  ];

  const groups = findDuplicateStudentGroups(roster);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].reason, "Same Name & Mobile");
  assert.equal(groups[0].recommendedKeepId, "primary-linked");
  assert.deepEqual(groups[0].duplicateIds, ["dup-new"]);
  assert.ok(scorePrimaryStudent(roster[1]) > scorePrimaryStudent(roster[0]));
});

test("findDuplicateStudentGroups avoids false positives when same-name students have different phones", () => {
  const roster: Student[] = [
    makeStudent({
      id: "s1",
      admission_no: "PC-2026-001",
      full_name: "Aditya Singh",
      class_name: "10th",
      batch_id: "batch-10a",
      phone: "9811111111",
    }),
    makeStudent({
      id: "s2",
      admission_no: "PC-2026-002",
      full_name: "Aditya Singh",
      class_name: "10th",
      batch_id: "batch-10a",
      phone: "9822222222",
    }),
  ];

  const groups = findDuplicateStudentGroups(roster);
  assert.equal(groups.length, 0);
});

test("findDuplicateStudentGroups catches duplicate admission IDs and missing-phone same-batch duplicates", () => {
  const roster: Student[] = [
    makeStudent({
      id: "adm-1",
      admission_no: "PC-2026-500",
      full_name: "Karan Mehta",
      phone: "9700011122",
    }),
    makeStudent({
      id: "adm-2",
      admission_no: "pc-2026-500",
      full_name: "Karan M.",
      phone: "9700011122",
      created_at: "2026-06-01T10:00:00Z",
    }),
    makeStudent({
      id: "nophone-1",
      admission_no: "PC-2026-501",
      full_name: "Sneha Yadav",
      class_name: "8th",
      batch_id: "batch-8a",
      phone: "",
      parent_phone: "",
      created_at: "2026-04-01T10:00:00Z",
    }),
    makeStudent({
      id: "nophone-2",
      admission_no: "PC-2026-502",
      full_name: "Sneha Yadav",
      class_name: "8th",
      batch_id: "batch-8a",
      phone: "",
      parent_phone: "",
      created_at: "2026-04-10T10:00:00Z",
    }),
  ];

  const groups = findDuplicateStudentGroups(roster);
  assert.equal(groups.length, 2);
  const admGroup = groups.find((g) => g.reason === "Same Admission ID");
  const batchGroup = groups.find((g) => g.reason === "Same Name, Class & Batch");
  assert.ok(admGroup);
  assert.ok(batchGroup);
  assert.equal(batchGroup?.recommendedKeepId, "nophone-1");
});

test("findPotentialDuplicateStudents detects live collision on new admission", () => {
  const existing: Student[] = [
    makeStudent({
      id: "ex-1",
      admission_no: "PC-2026-021",
      full_name: "Rohan Sharma",
      phone: "9876543210",
      status: "active",
    }),
    makeStudent({
      id: "ex-archived",
      admission_no: "PC-2025-099",
      full_name: "Old Student",
      phone: "9111122222",
      status: "archived",
    }),
  ];

  const hits = findPotentialDuplicateStudents(
    { full_name: "rohan sharma", phone: "+91 98765 43210", class_name: "9th" },
    existing
  );
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, "ex-1");

  const archivedHits = findPotentialDuplicateStudents(
    { full_name: "Old Student", phone: "9111122222" },
    existing
  );
  assert.equal(archivedHits.length, 0);
});
