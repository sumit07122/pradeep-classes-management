import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { studentsService } from "../services/studentsService";
import { getQueryCache, setQueryCache, invalidateQueryCache } from "../utils/queryCache";
import { setActiveInstituteId } from "../utils/tenantContext";
import {
  findDuplicateStudentGroups,
  findPotentialDuplicateStudents,
} from "../utils/studentDeduplication";
import type { Student } from "../types";

const rootDir = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), "utf8");
}

function makeStudent(overrides: Partial<Student>): Student {
  return {
    id: overrides.id || "st-1",
    admission_no: overrides.admission_no || "PC-2026-001",
    full_name: overrides.full_name || "Rohan Sharma",
    class_name: overrides.class_name || "9th",
    batch_name: overrides.batch_name || "Batch 9th A",
    batch_id: overrides.batch_id || "batch-9a",
    phone: overrides.phone ?? "9876543210",
    status: overrides.status || "active",
    created_at: overrides.created_at || "2026-04-01T10:00:00Z",
    is_demo: false,
    ...overrides,
  };
}

describe("Student Admission, Deletion & Deduplication + Regression Fixes", () => {
  beforeEach(() => {
    invalidateQueryCache();
    studentsService.setSupabaseClient(null);
  });

  it("identifies duplicate groups, preserves portal-linked primary, and removes only duplicates", async () => {
    const students: Student[] = [
      makeStudent({
        id: "dup-id",
        admission_no: "PC-2026-088",
        full_name: "Ananya Mishra",
        phone: "9898989898",
        created_at: "2026-04-01T09:00:00Z",
      }),
      makeStudent({
        id: "primary-id",
        admission_no: "PC-2026-012",
        full_name: "Ananya  Mishra",
        phone: "+91 9898989898",
        profile_id: "user-prof-1",
        created_at: "2026-04-02T09:00:00Z",
      }),
    ];

    const groups = findDuplicateStudentGroups(students);
    expect(groups).toHaveLength(1);
    expect(groups[0].recommendedKeepId).toBe("primary-id");
    expect(groups[0].duplicateIds).toEqual(["dup-id"]);

    const rpcCalls: Array<{ fn: string; args: any }> = [];
    studentsService.setSupabaseClient({
      rpc: async (fn: string, args: any) => {
        rpcCalls.push({ fn, args });
        return { data: { success: true, message: "Deleted" }, error: null };
      },
      from: () => ({
        update: () => ({
          eq: () => ({
            select: () => ({
              maybeSingle: async () => ({ data: { profile_id: null }, error: null }),
            }),
          }),
        }),
      }),
    });

    setQueryCache("dashboard:test", { cached: true });
    expect(getQueryCache("dashboard:test")?.data).toEqual({ cached: true });

    const res = await studentsService.removeDuplicateStudents(
      groups[0].duplicateIds,
      "force_delete"
    );

    expect(res.removedCount).toBe(1);
    expect(res.failedCount).toBe(0);
    expect(rpcCalls).toEqual([
      {
        fn: "admin_delete_student",
        args: { p_student_id: "dup-id", p_force_cascade: true },
      },
    ]);
    expect(getQueryCache("dashboard:test")).toBeNull();
  });

  it("studentsService.createStudent and transferBatch invalidate query cache", async () => {
    setActiveInstituteId("inst-test-001");
    let insertedPayload: any = null;
    studentsService.setSupabaseClient({
      from: () => ({
        insert: (row: any) => {
          insertedPayload = row;
          return {
            select: () => ({
              single: async () => ({
                data: {
                  id: "st-created",
                  admission_no: "PC-2026-300",
                  full_name: "Kabir Jain",
                  class_name: "10th",
                  batch_name: "Batch 10A",
                  batch_id: "batch-10a",
                  phone: "9812345678",
                  status: "active",
                  created_at: "2026-07-01T10:00:00Z",
                },
                error: null,
              }),
            }),
          };
        },
      }),
      rpc: async () => ({ data: { ok: true }, error: null }),
    });

    setQueryCache("dashboard:stale", { count: 10 });
    expect(getQueryCache("dashboard:stale")?.data).toEqual({ count: 10 });
    const created = await studentsService.createStudent({
      full_name: "Kabir Jain",
      class_name: "10th",
      phone: "9812345678",
    });
    expect(created.data?.id).toBe("st-created");
    expect(insertedPayload?.institute_id).toBe("inst-test-001");
    expect(getQueryCache("dashboard:stale")).toBeNull();

    setQueryCache("dashboard:stale2", { count: 11 });
    expect(getQueryCache("dashboard:stale2")?.data).toEqual({ count: 11 });
    const transferred = await studentsService.transferBatch("st-created", "batch-10b");
    expect(transferred.success).toBe(true);
    expect(getQueryCache("dashboard:stale2")).toBeNull();
  });

  it("findPotentialDuplicateStudents warns before duplicate admission", () => {
    const existing = [
      makeStudent({
        id: "st-a",
        admission_no: "PC-2026-005",
        full_name: "Devansh Tiwari",
        phone: "9012345678",
      }),
    ];
    const matches = findPotentialDuplicateStudents(
      { full_name: "Devansh Tiwari", phone: "+91-90123-45678", class_name: "9th" },
      existing
    );
    expect(matches.map((m) => m.id)).toEqual(["st-a"]);
  });

  it("Students UI exposes Admit New Student, Delete buttons on desktop/mobile/drawer, and Remove Duplicates modal", () => {
    const studentsPage = readSrc("src/pages/Students.tsx");
    const drawer = readSrc("src/components/students/StudentDetailDrawer.tsx");
    const admissionModal = readSrc("src/components/students/AdmissionModal.tsx");

    expect(studentsPage).toContain("Admit New Student");
    expect(studentsPage).toContain("DuplicateStudentsModal");
    expect(studentsPage).toContain("Remove Duplicates");
    expect(studentsPage).toContain("aria-label={`Delete ${s.full_name}`}");
    expect(studentsPage).toContain("onDelete={(st) => setSelectedStudentForDelete(st)}");
    expect(drawer).toContain("Delete Student");
    expect(admissionModal).toContain("findPotentialDuplicateStudents");
    expect(admissionModal).toContain("Possible Duplicate Enrollment Detected");
  });

  it("Modal components declare React hooks unconditionally before early null returns", () => {
    const files = [
      "src/components/students/StudentDeleteModal.tsx",
      "src/components/students/StudentStatusModal.tsx",
      "src/components/teachers/TeacherDeleteModal.tsx",
      "src/components/teachers/TeacherStatusModal.tsx",
      "src/components/batches/BatchDeleteModal.tsx",
    ];

    for (const f of files) {
      const src = readSrc(f);
      const earlyReturnIdx = Math.max(
        src.indexOf("if (!student) return null;"),
        src.indexOf("if (!teacher) return null;"),
        src.indexOf("if (!batch) return null;")
      );
      const lastHookIdx = Math.max(src.lastIndexOf("useState("), src.lastIndexOf("useEffect("));
      expect(earlyReturnIdx).toBeGreaterThan(-1);
      expect(lastHookIdx).toBeGreaterThan(-1);
      expect(lastHookIdx).toBeLessThan(earlyReturnIdx);
    }
  });

  it("SalesAndLeadsPanel uses createManualEnquiry and Enquiries preserves AdmissionModal receipt, retry, and credentials modals until onClose", () => {
    const salesPanel = readSrc("src/components/finance/SalesAndLeadsPanel.tsx");
    const enquiriesPage = readSrc("src/pages/Enquiries.tsx");

    expect(salesPanel).toContain("enquiryService.createManualEnquiry(");
    expect(salesPanel).not.toContain("enquiryService.submitPublicEnquiry(");
    expect(enquiriesPage).toContain("onClose={() => setConvertingLead(null)}");
    expect(enquiriesPage).not.toContain("if (!options?.credentialsProvisioned)");
  });
});
