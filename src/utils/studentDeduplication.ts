import type { Student } from "../types";

export type DuplicateMatchReason =
  | "Same Admission ID"
  | "Same Name & Mobile"
  | "Same Name, Father & DOB"
  | "Same Name, Class & Batch"
  | "Same Name & School (Review)"
  | "Same Name & Father (Review)";

export type DuplicateConfidence = "definite" | "needs_review";

export interface DuplicateStudentGroup {
  key: string;
  reason: DuplicateMatchReason;
  confidence: DuplicateConfidence;
  matchedSignals: string[];
  students: Student[];
  recommendedKeepId: string;
  duplicateIds: string[];
}

export function normalizeStudentName(name?: string | null): string {
  return (name || "")
    .toLowerCase()
    .replace(/[.,_'-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizePhoneDigits(phone?: string | null): string {
  const digits = (phone || "").replace(/\D/g, "");
  if (digits.length < 7) return "";
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function getStudentPhones(
  student: Partial<
    Pick<Student, "phone" | "parent_phone" | "alternate_phone" | "father_phone" | "mother_phone">
  >
): string[] {
  const set = new Set<string>();
  const candidates = [
    student.phone,
    student.parent_phone,
    student.alternate_phone,
    student.father_phone,
    student.mother_phone,
  ];
  for (const raw of candidates) {
    const p = normalizePhoneDigits(raw);
    if (p) set.add(p);
  }
  return Array.from(set);
}

function normalizeStatusValue(status?: string | null): string {
  const s = (status || "active").trim().toLowerCase().replace(/\s+/g, "_");
  return s === "inactive" ? "archived" : s;
}

function normalizeDate(d?: string | null): string {
  return (d || "").trim().slice(0, 10);
}

function getNormalizedFather(s: Partial<Student>): string {
  return normalizeStudentName(s.father_name || (s.parent_relation?.toLowerCase() === "father" ? s.parent_name : ""));
}

function getNormalizedSchool(s: Partial<Student>): string {
  return normalizeStudentName(s.school_name);
}

/**
 * Scores a student record so the best canonical record is kept when deduplicating.
 * Higher score = stronger primary candidate.
 */
export function scorePrimaryStudent(student: Student): number {
  let score = 0;
  if (student.profile_id) score += 1000;

  const status = normalizeStatusValue(student.status);
  if (status === "active") score += 200;
  else if (status === "on_hold") score += 100;

  if (normalizePhoneDigits(student.phone)) score += 40;
  if (normalizePhoneDigits(student.parent_phone)) score += 20;
  if (student.email?.trim()) score += 15;
  if (student.batch_id) score += 10;
  if (student.school_name?.trim()) score += 8;
  if (student.father_name?.trim() || student.parent_name?.trim()) score += 5;
  if (student.date_of_birth?.trim()) score += 5;

  return score;
}

function compareKeepPriority(a: Student, b: Student): number {
  const scoreDiff = scorePrimaryStudent(b) - scorePrimaryStudent(a);
  if (scoreDiff !== 0) return scoreDiff;

  const dateA = a.created_at || a.joined_on || "9999-12-31";
  const dateB = b.created_at || b.joined_on || "9999-12-31";
  const dateCmp = dateA.localeCompare(dateB);
  if (dateCmp !== 0) return dateCmp;

  return (a.admission_no || "").localeCompare(b.admission_no || "");
}

function phonesConflict(a: Partial<Student>, b: Partial<Student>): boolean {
  const phonesA = getStudentPhones(a);
  const phonesB = getStudentPhones(b);
  if (phonesA.length === 0 || phonesB.length === 0) return false;
  return !phonesA.some((p) => phonesB.includes(p));
}

function dobConflicts(a: Partial<Student>, b: Partial<Student>): boolean {
  const dobA = normalizeDate(a.date_of_birth);
  const dobB = normalizeDate(b.date_of_birth);
  if (!dobA || !dobB) return false;
  return dobA !== dobB;
}

function fatherConflicts(a: Partial<Student>, b: Partial<Student>): boolean {
  const fa = getNormalizedFather(a);
  const fb = getNormalizedFather(b);
  if (!fa || !fb) return false;
  return fa !== fb;
}

function schoolConflicts(a: Partial<Student>, b: Partial<Student>): boolean {
  const sa = getNormalizedSchool(a);
  const sb = getNormalizedSchool(b);
  if (!sa || !sb) return false;
  return sa !== sb;
}

/**
 * Safely finds duplicate student groups while respecting shared-phone siblings.
 * - Shared phone number alone NEVER marks two differently-named students as duplicates.
 * - Separates high-confidence ("definite") matches from uncertain ("needs_review") matches.
 * - Compares normalized full name, admission_no, phones, father_name, date_of_birth, school_name, class, and batch.
 */
export function findDuplicateStudentGroups(students: Student[]): DuplicateStudentGroup[] {
  if (!students || students.length < 2) return [];

  const n = students.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const edgeReasons: Map<number, Set<DuplicateMatchReason>> = new Map();
  const edgeSignals: Map<number, Set<string>> = new Map();

  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };

  const link = (i: number, j: number, reason: DuplicateMatchReason, signal: string) => {
    const ri = find(i);
    const rj = find(j);
    if (ri !== rj) {
      parent[rj] = ri;
    }
    const root = find(i);
    if (!edgeReasons.has(root)) edgeReasons.set(root, new Set());
    edgeReasons.get(root)!.add(reason);
    if (!edgeSignals.has(root)) edgeSignals.set(root, new Set());
    edgeSignals.get(root)!.add(signal);
  };

  const byAdmission = new Map<string, number[]>();
  const byNamePhone = new Map<string, number[]>();
  const byNameFatherDob = new Map<string, number[]>();
  const byNameFather = new Map<string, number[]>();
  const byNameClassBatch = new Map<string, number[]>();
  const byNameSchool = new Map<string, number[]>();

  students.forEach((s, idx) => {
    const adm = (s.admission_no || "").trim().toLowerCase();
    if (adm && !["pending", "na", "n/a", "-", "none"].includes(adm)) {
      const arr = byAdmission.get(adm) || [];
      arr.push(idx);
      byAdmission.set(adm, arr);
    }

    const normName = normalizeStudentName(s.full_name);
    if (!normName) return;

    const phones = getStudentPhones(s);
    phones.forEach((ph) => {
      const key = `${normName}::${ph}`;
      const arr = byNamePhone.get(key) || [];
      arr.push(idx);
      byNamePhone.set(key, arr);
    });

    const father = getNormalizedFather(s);
    const dob = normalizeDate(s.date_of_birth);
    if (father && dob) {
      const key = `${normName}::${father}::${dob}`;
      const arr = byNameFatherDob.get(key) || [];
      arr.push(idx);
      byNameFatherDob.set(key, arr);
    } else if (father) {
      const key = `${normName}::${father}`;
      const arr = byNameFather.get(key) || [];
      arr.push(idx);
      byNameFather.set(key, arr);
    }

    const normClass = (s.class_name || "").trim().toLowerCase();
    const batchKey = s.batch_id || (s.batch_name || "").trim().toLowerCase();
    if (normClass && batchKey && batchKey !== "unassigned") {
      const key = `${normName}::${normClass}::${batchKey}`;
      const arr = byNameClassBatch.get(key) || [];
      arr.push(idx);
      byNameClassBatch.set(key, arr);
    }

    const school = getNormalizedSchool(s);
    if (school) {
      const key = `${normName}::${school}`;
      const arr = byNameSchool.get(key) || [];
      arr.push(idx);
      byNameSchool.set(key, arr);
    }
  });

  // 1. Definite: identical Admission ID
  byAdmission.forEach((indices) => {
    for (let k = 1; k < indices.length; k++) {
      link(indices[0], indices[k], "Same Admission ID", "Identical Admission ID");
    }
  });

  // 2. Definite: identical normalized Name + matching Phone (unless DOB explicitly conflicts)
  byNamePhone.forEach((indices) => {
    for (let i = 0; i < indices.length; i++) {
      for (let j = i + 1; j < indices.length; j++) {
        if (!dobConflicts(students[indices[i]], students[indices[j]])) {
          link(indices[i], indices[j], "Same Name & Mobile", "Matching normalized name & mobile");
        }
      }
    }
  });

  // 3. Definite: identical normalized Name + Father Name + Date of Birth
  byNameFatherDob.forEach((indices) => {
    for (let k = 1; k < indices.length; k++) {
      link(
        indices[0],
        indices[k],
        "Same Name, Father & DOB",
        "Matching name, father name & date of birth"
      );
    }
  });

  // 4. Needs human review: same Name + Class + Batch (only if phones, DOB, and father do not conflict)
  byNameClassBatch.forEach((indices) => {
    for (let i = 0; i < indices.length; i++) {
      for (let j = i + 1; j < indices.length; j++) {
        const a = students[indices[i]];
        const b = students[indices[j]];
        if (!phonesConflict(a, b) && !dobConflicts(a, b) && !fatherConflicts(a, b)) {
          link(
            indices[i],
            indices[j],
            "Same Name, Class & Batch",
            "Same name, class & batch (verify phone/guardian)"
          );
        }
      }
    }
  });

  // 5. Needs human review: same Name + School (only if phones, DOB, and father do not conflict)
  byNameSchool.forEach((indices) => {
    for (let i = 0; i < indices.length; i++) {
      for (let j = i + 1; j < indices.length; j++) {
        const a = students[indices[i]];
        const b = students[indices[j]];
        if (!phonesConflict(a, b) && !dobConflicts(a, b) && !fatherConflicts(a, b)) {
          link(
            indices[i],
            indices[j],
            "Same Name & School (Review)",
            "Same name & school (human review required)"
          );
        }
      }
    }
  });

  // 6. Needs human review: same Name + Father Name without conflicting phones, DOB, or school
  byNameFather.forEach((indices) => {
    for (let i = 0; i < indices.length; i++) {
      for (let j = i + 1; j < indices.length; j++) {
        const a = students[indices[i]];
        const b = students[indices[j]];
        if (!phonesConflict(a, b) && !dobConflicts(a, b) && !schoolConflicts(a, b)) {
          link(
            indices[i],
            indices[j],
            "Same Name & Father (Review)",
            "Same name & father name (human review required)"
          );
        }
      }
    }
  });

  const finalReasons = new Map<number, Set<DuplicateMatchReason>>();
  edgeReasons.forEach((reasons, oldRoot) => {
    const r = find(oldRoot);
    if (!finalReasons.has(r)) finalReasons.set(r, new Set());
    reasons.forEach((reason) => finalReasons.get(r)!.add(reason));
  });

  const finalSignals = new Map<number, Set<string>>();
  edgeSignals.forEach((signals, oldRoot) => {
    const r = find(oldRoot);
    if (!finalSignals.has(r)) finalSignals.set(r, new Set());
    signals.forEach((sig) => finalSignals.get(r)!.add(sig));
  });

  const groupsMap = new Map<number, Student[]>();
  students.forEach((s, idx) => {
    const root = find(idx);
    const arr = groupsMap.get(root) || [];
    arr.push(s);
    groupsMap.set(root, arr);
  });

  const result: DuplicateStudentGroup[] = [];
  groupsMap.forEach((members, root) => {
    if (members.length < 2) return;
    const sorted = [...members].sort(compareKeepPriority);
    const reasons = finalReasons.get(root);
    let reason: DuplicateMatchReason = "Same Name, Class & Batch";
    let confidence: DuplicateConfidence = "needs_review";

    if (reasons?.has("Same Admission ID")) {
      reason = "Same Admission ID";
      confidence = "definite";
    } else if (reasons?.has("Same Name & Mobile")) {
      reason = "Same Name & Mobile";
      confidence = "definite";
    } else if (reasons?.has("Same Name, Father & DOB")) {
      reason = "Same Name, Father & DOB";
      confidence = "definite";
    } else if (reasons?.has("Same Name, Class & Batch")) {
      reason = "Same Name, Class & Batch";
      confidence = "needs_review";
    } else if (reasons?.has("Same Name & School (Review)")) {
      reason = "Same Name & School (Review)";
      confidence = "needs_review";
    } else if (reasons?.has("Same Name & Father (Review)")) {
      reason = "Same Name & Father (Review)";
      confidence = "needs_review";
    }

    result.push({
      key: sorted.map((m) => m.id).join("_"),
      reason,
      confidence,
      matchedSignals: Array.from(finalSignals.get(root) || []),
      students: sorted,
      recommendedKeepId: sorted[0].id,
      duplicateIds: sorted.slice(1).map((m) => m.id),
    });
  });

  return result.sort((a, b) => {
    if (a.confidence !== b.confidence) return a.confidence === "definite" ? -1 : 1;
    return (a.students[0]?.full_name || "").localeCompare(b.students[0]?.full_name || "");
  });
}

/**
 * Checks whether a new admission entry matches existing enrolled students.
 * Never flags siblings sharing a phone when their names differ, and never flags
 * blank-phone students across unrelated classes/batches.
 */
export function findPotentialDuplicateStudents(
  candidate: {
    full_name?: string;
    phone?: string;
    parent_phone?: string;
    alternate_phone?: string;
    father_phone?: string;
    mother_phone?: string;
    father_name?: string;
    date_of_birth?: string;
    school_name?: string;
    class_name?: string;
    batch_id?: string;
  },
  existingStudents: Student[]
): Student[] {
  const normName = normalizeStudentName(candidate.full_name);
  if (!normName || normName.length < 2) return [];

  const candidatePhones = getStudentPhones({
    phone: candidate.phone,
    parent_phone: candidate.parent_phone,
    alternate_phone: candidate.alternate_phone,
    father_phone: candidate.father_phone,
    mother_phone: candidate.mother_phone,
  });
  const normClass = (candidate.class_name || "").trim().toLowerCase();
  const candFather = getNormalizedFather(candidate);
  const candDob = normalizeDate(candidate.date_of_birth);
  const candSchool = getNormalizedSchool(candidate);

  return existingStudents.filter((existing) => {
    if (normalizeStatusValue(existing.status) === "archived") return false;
    const existingName = normalizeStudentName(existing.full_name);
    if (!existingName || existingName !== normName) return false;

    // Exclude clear non-duplicates with conflicting DOB or Father Name
    if (dobConflicts(candidate, existing) || fatherConflicts(candidate, existing)) {
      return false;
    }

    const existingPhones = getStudentPhones(existing);
    if (candidatePhones.length > 0 && existingPhones.length > 0) {
      return candidatePhones.some((p) => existingPhones.includes(p));
    }

    // Matching Father Name + DOB is a strong duplicate signal even without phone
    if (candFather && candDob && getNormalizedFather(existing) === candFather && normalizeDate(existing.date_of_birth) === candDob) {
      return true;
    }

    // Same name + same school (without conflicting phones/DOB/father) warrants human review
    if (candSchool && getNormalizedSchool(existing) === candSchool) {
      return true;
    }

    // Same name + same class (and same or unassigned batch) warrants human review
    if (normClass && (existing.class_name || "").trim().toLowerCase() === normClass) {
      if (!candidate.batch_id || !existing.batch_id || candidate.batch_id === existing.batch_id) {
        return true;
      }
    }

    return false;
  });
}

const MERGEABLE_TEXT_FIELDS: Array<keyof Student> = [
  "school_id",
  "school_name",
  "school_board",
  "school_type",
  "medium",
  "school_address",
  "school_district",
  "school_contact",
  "school_transfer_details",
  "previous_school_name",
  "previous_class",
  "previous_percentage",
  "phone",
  "alternate_phone",
  "email",
  "date_of_birth",
  "gender",
  "blood_group",
  "nationality",
  "address",
  "city",
  "district",
  "state",
  "pincode",
  "father_name",
  "father_phone",
  "father_occupation",
  "mother_name",
  "mother_phone",
  "mother_occupation",
  "parent_name",
  "parent_phone",
  "parent_relation",
  "parent_occupation",
  "parent_email",
  "emergency_contact",
  "guardian_address",
  "subjects_enrolled",
  "academic_session",
  "admission_source",
  "previous_institute",
];

const MERGE_FIELD_LABELS: Partial<Record<keyof Student, string>> = {
  school_name: "School",
  school_board: "Board",
  medium: "Medium",
  phone: "Student Mobile",
  alternate_phone: "Alternate Mobile",
  email: "Email",
  date_of_birth: "DOB",
  address: "Address",
  city: "City",
  father_name: "Father Name",
  father_phone: "Father Mobile",
  mother_name: "Mother Name",
  mother_phone: "Mother Mobile",
  parent_name: "Guardian Name",
  parent_phone: "Guardian Mobile",
  joined_on: "Earlier Admission Date",
  previous_school_name: "Previous School",
};

/**
 * Computes a safe field patch that copies missing non-empty metadata fields from duplicate
 * student rows onto the canonical primary record, without ever overwriting existing primary data.
 * Also preserves the earliest valid Admission Date (`joined_on`).
 */
export function buildMergedStudentFieldPatch(
  primary: Student,
  duplicates: Student[]
): Partial<Student> {
  const patch: Record<string, any> = {};
  const workingPrimary: Record<string, any> = { ...primary };

  for (const dup of duplicates) {
    for (const field of MERGEABLE_TEXT_FIELDS) {
      const currentVal = String(workingPrimary[field] ?? "").trim();
      const candidateVal = String((dup as any)[field] ?? "").trim();
      if (!currentVal && candidateVal) {
        patch[field] = candidateVal;
        workingPrimary[field] = candidateVal;
      }
    }

    const dupJoined = normalizeDate(dup.joined_on);
    const currentJoined = normalizeDate(workingPrimary.joined_on);
    if (dupJoined && (!currentJoined || dupJoined < currentJoined)) {
      patch.joined_on = dupJoined;
      workingPrimary.joined_on = dupJoined;
    }
  }

  return patch as Partial<Student>;
}

export function describeMergedFieldPatch(patch: Partial<Student>): string[] {
  const labels = new Set<string>();
  (Object.keys(patch) as Array<keyof Student>).forEach((key) => {
    const label = MERGE_FIELD_LABELS[key];
    if (label) labels.add(label);
  });
  return Array.from(labels);
}
