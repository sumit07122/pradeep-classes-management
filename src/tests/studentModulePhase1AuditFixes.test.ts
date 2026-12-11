import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { studentsService } from "../services/studentsService";
import { setActiveInstituteId } from "../utils/tenantContext";
import {
  findDuplicateStudentGroups,
  findPotentialDuplicateStudents,
} from "../utils/studentDeduplication";
import { parseCsvStudentRows } from "../utils/studentImportParser";
import { buildStudentsCsvContent } from "../utils/csvExport";
import type { Student } from "../types";

const makeStudent = (overrides: Partial<Student>): Student => ({
  id: "s-default",
  admission_no: "PC-2026-0001",
  full_name: "Aarav Sharma",
  class_name: "10th",
  phone: "9876543210",
  status: "active",
  ...overrides,
});

describe("Phase 1.1–1.5 Student Module Security, Lifecycle & Data Integrity Fixes", () => {
  beforeEach(() => {
    setActiveInstituteId("11111111-1111-1111-1111-111111111111");
  });

  describe("1. Admission Date Audit Schema Alignment (Migration 0043)", () => {
    it("inserts previous_date, new_date, reason, changed_by and reads changed_at", async () => {
      const insertedRows: any[] = [];
      const selectedQueries: string[] = [];

      const mockClient = {
        auth: {
          getUser: async () => ({ data: { user: { id: "admin-1" } } }),
        },
        from: (table: string) => ({
          insert: async (payload: any) => {
            insertedRows.push({ table, payload });
            return { data: null, error: null };
          },
          select: (cols: string) => {
            selectedQueries.push(`${table}:${cols}`);
            return {
              eq: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [
                      {
                        id: "aud-1",
                        previous_date: "2026-04-01",
                        new_date: "2026-03-15",
                        reason: "Matched physical registration form",
                        changed_at: "2026-05-01T10:00:00.000Z",
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            };
          },
        }),
      };

      studentsService.setSupabaseClient(mockClient);

      const rec = await studentsService.recordAdmissionDateAudit({
        studentId: "stu-1",
        oldDate: "2026-04-01",
        newDate: "2026-03-15",
        reason: "Matched physical registration form",
      });

      expect(rec.recorded).toBe(true);
      expect(insertedRows[0].table).toBe("student_admission_date_audits");
      expect(insertedRows[0].payload.previous_date).toBe("2026-04-01");
      expect(insertedRows[0].payload.new_date).toBe("2026-03-15");
      expect(insertedRows[0].payload.changed_by).toBe("admin-1");
      expect(insertedRows[0].payload.old_admission_date).toBeUndefined();

      const audits = await studentsService.getAdmissionDateAudits("stu-1");
      expect(audits).toHaveLength(1);
      expect(audits[0].previous_date).toBe("2026-04-01");
      expect(audits[0].new_date).toBe("2026-03-15");
      expect(audits[0].old_admission_date).toBe("2026-04-01");
      expect(audits[0].new_admission_date).toBe("2026-03-15");
      expect(selectedQueries[0]).toContain("previous_date, new_date, reason, changed_at");
    });
  });

  describe("2. Atomic Status Updates, Archival & Merge RPCs", () => {
    it("uses atomic admin_update_student_status RPC when deployed", async () => {
      const rpcCalls: Array<{ fn: string; params: any }> = [];
      const mockClient = {
        rpc: async (fn: string, params: any) => {
          rpcCalls.push({ fn, params });
          return { data: { success: true, status: params.p_status }, error: null };
        },
      };
      studentsService.setSupabaseClient(mockClient);

      const res = await studentsService.archiveStudent("stu-2", "Completed session");
      expect(res.success).toBe(true);
      expect(rpcCalls).toHaveLength(1);
      expect(rpcCalls[0].fn).toBe("admin_update_student_status");
      expect(rpcCalls[0].params.p_status).toBe("archived");
      expect(rpcCalls[0].params.p_unassign_batch).toBe(true);
    });

    it("surfaces profile deactivation errors on fallback path instead of silently succeeding", async () => {
      const mockClient = {
        rpc: async () => ({
          data: null,
          error: { code: "PGRST202", message: "Could not find the function" },
        }),
        from: (table: string) => ({
          update: () => ({
            eq: () => {
              if (table === "students") {
                return {
                  select: () => ({
                    maybeSingle: async () => ({
                      data: { profile_id: "prof-99" },
                      error: null,
                    }),
                  }),
                };
              }
              return Promise.resolve({
                data: null,
                error: { message: "RLS denied profile update" },
              });
            },
          }),
        }),
      };
      studentsService.setSupabaseClient(mockClient);

      const res = await studentsService.updateStudentStatus("stu-3", "rusticated", "Policy breach");
      expect(res.success).toBe(false);
      expect(res.error).toContain("portal login deactivation failed");
    });

    it("calls admin_merge_duplicate_students RPC and returns moved counts", async () => {
      const mockClient = {
        rpc: async (fn: string, params: any) => {
          expect(fn).toBe("admin_merge_duplicate_students");
          expect(params.p_primary_student_id).toBe("primary-1");
          expect(params.p_duplicate_student_id).toBe("dup-2");
          return {
            data: {
              success: true,
              moved_fees: 3,
              moved_payments: 2,
              moved_attendance: 18,
              moved_documents: 1,
            },
            error: null,
          };
        },
      };
      studentsService.setSupabaseClient(mockClient);

      const res = await studentsService.mergeDuplicateStudent("primary-1", "dup-2");
      expect(res.success).toBe(true);
      expect(res.moved).toEqual({ fees: 3, payments: 2, attendance: 18, documents: 1 });
    });
  });

  describe("3. Storage & Photo Upload Hardening", () => {
    it("rejects base64 DB fallback when Supabase Storage upload fails", async () => {
      let rpcCalled = false;
      const mockClient = {
        storage: {
          from: () => ({
            upload: async () => ({ error: { message: "Storage bucket quota exceeded" } }),
            getPublicUrl: () => ({ data: { publicUrl: "" } }),
          }),
        },
        rpc: async () => {
          rpcCalled = true;
          return { data: null, error: null };
        },
      };
      studentsService.setSupabaseClient(mockClient);

      const fakeFile = new File(["bytes"], "avatar.jpg", { type: "image/jpeg" });
      const res = await studentsService.uploadStudentPhotoAndLock("stu-10", fakeFile);
      expect(res.success).toBe(false);
      expect(res.error).toContain("Storage bucket quota exceeded");
      expect(rpcCalled).toBe(false);
    });
  });

  describe("4. Pagination & PostgREST Search Sanitization", () => {
    it("fetches beyond 1,000 rows via getAllStudentsPaginated chunks", async () => {
      const ranges: Array<[number, number]> = [];
      const makeChain = () => {
        const qb: any = {
          select: () => qb,
          order: () => qb,
          eq: () => qb,
          or: () => qb,
          range: async (from: number, to: number) => {
            ranges.push([from, to]);
            if (from === 0) {
              return {
                data: Array.from({ length: 500 }, (_, i) => ({
                  id: `s-${i}`,
                  admission_no: `PC-2026-${String(i + 1).padStart(4, "0")}`,
                  full_name: `Student ${i}`,
                  status: "active",
                })),
                count: 620,
                error: null,
              };
            }
            return {
              data: Array.from({ length: 120 }, (_, i) => ({
                id: `s-${500 + i}`,
                admission_no: `PC-2026-${String(501 + i).padStart(4, "0")}`,
                full_name: `Student ${500 + i}`,
                status: "active",
              })),
              count: 620,
              error: null,
            };
          },
        };
        return qb;
      };
      studentsService.setSupabaseClient({ from: () => makeChain() });

      const res = await studentsService.getAllStudentsPaginated({});
      expect(res.error).toBeUndefined();
      expect(res.data).toHaveLength(620);
      expect(ranges).toEqual([
        [0, 499],
        [500, 999],
      ]);
    });

    it("sanitizes commas and parentheses in search terms before PostgREST .or()", async () => {
      let capturedOr = "";
      const chain: any = {
        select: () => chain,
        order: () => chain,
        eq: () => chain,
        or: (expr: string) => {
          capturedOr = expr;
          return chain;
        },
        then: (resolve: any) => resolve({ data: [], count: 0, error: null }),
      };
      studentsService.setSupabaseClient({ from: () => chain });

      await studentsService.getStudents({ query: "Rohan, (Class 10)%*" });
      expect(capturedOr).not.toContain("(Class");
      expect(capturedOr).toContain("full_name.ilike.%Rohan Class 10%");
    });
  });

  describe("5. Active-Only Batch Occupancy", () => {
    it("excludes archived/alumni students when computing live batch occupancy fallback", async () => {
      let statusFilterApplied = false;
      const mockClient = {
        rpc: async () => ({ data: null, error: { code: "PGRST202", message: "missing" } }),
        from: (table: string) => {
          if (table === "batches") {
            return {
              select: () => ({
                eq: () => ({
                  order: async () => ({
                    data: [{ id: "b-1", name: "Morning 10th", max_capacity: 30, status: "active" }],
                    error: null,
                  }),
                }),
              }),
            };
          }
          return {
            select: () => ({
              eq: (col: string, val: string) => {
                if (col === "status" && val === "active") statusFilterApplied = true;
                return {
                  not: async () => ({
                    data: [{ batch_id: "b-1" }, { batch_id: "b-1" }],
                    error: null,
                  }),
                };
              },
            }),
          };
        },
      };
      studentsService.setSupabaseClient(mockClient);

      const batches = await studentsService.getLiveBatches();
      expect(statusFilterApplied).toBe(true);
      expect(batches).toHaveLength(1);
      expect(batches[0].enrolled_count).toBe(2);
    });
  });

  describe("6. Safe Deduplication (Siblings Safe, Multi-Signal Confidence)", () => {
    it("never flags siblings sharing a parent mobile number with different names", () => {
      const sibling1 = makeStudent({
        id: "sib-1",
        admission_no: "PC-2026-0101",
        full_name: "Rohan Verma",
        phone: "",
        parent_phone: "9811122233",
        father_name: "Rajesh Verma",
        class_name: "10th",
      });
      const sibling2 = makeStudent({
        id: "sib-2",
        admission_no: "PC-2026-0102",
        full_name: "Ananya Verma",
        phone: "",
        parent_phone: "9811122233",
        father_name: "Rajesh Verma",
        class_name: "8th",
      });

      expect(findDuplicateStudentGroups([sibling1, sibling2])).toHaveLength(0);
    });

    it("does NOT flag students with blank phones across different classes", () => {
      const existing = [
        makeStudent({
          id: "b-1",
          admission_no: "PC-2026-0201",
          full_name: "Amit Kumar",
          phone: "",
          parent_phone: "",
          class_name: "9th",
          school_name: "School A",
        }),
      ];

      const matches = findPotentialDuplicateStudents(
        {
          full_name: "Amit Kumar",
          phone: "",
          parent_phone: "",
          class_name: "12th",
          school_name: "School B",
        },
        existing
      );

      expect(matches).toHaveLength(0);
    });

    it("separates definite duplicates from uncertain needs_review matches and excludes conflicting father/DOB", () => {
      const definiteA = makeStudent({
        id: "d-1",
        admission_no: "PC-2026-0301",
        full_name: "Priya Singh",
        phone: "9900112233",
        father_name: "Suresh Singh",
      });
      const definiteB = makeStudent({
        id: "d-2",
        admission_no: "PC-2026-0302",
        full_name: "Priya Singh",
        phone: "+91 99001 12233",
        father_name: "Suresh Singh",
      });

      // Same name + school where one record is missing phone -> uncertain, flagged for human review
      const reviewA = makeStudent({
        id: "r-1",
        admission_no: "PC-2026-0401",
        full_name: "Vikas Yadav",
        phone: "9811111111",
        class_name: "10th",
        school_name: "Modern Public School",
      });
      const reviewB = makeStudent({
        id: "r-2",
        admission_no: "PC-2026-0402",
        full_name: "Vikas Yadav",
        phone: "",
        class_name: "10th",
        school_name: "Modern Public School",
      });

      const distinctFatherA = makeStudent({
        id: "f-1",
        admission_no: "PC-2026-0501",
        full_name: "Rahul Gupta",
        phone: "",
        class_name: "10th",
        father_name: "Ramesh Gupta",
      });
      const distinctFatherB = makeStudent({
        id: "f-2",
        admission_no: "PC-2026-0502",
        full_name: "Rahul Gupta",
        phone: "",
        class_name: "10th",
        father_name: "Mahesh Gupta",
      });

      const groups = findDuplicateStudentGroups([
        definiteA,
        definiteB,
        reviewA,
        reviewB,
        distinctFatherA,
        distinctFatherB,
      ]);

      expect(groups).toHaveLength(2);
      const defGroup = groups.find((g) => g.students.some((s) => s.id === "d-1"));
      const revGroup = groups.find((g) => g.students.some((s) => s.id === "r-1"));
      expect(defGroup?.confidence).toBe("definite");
      expect(revGroup?.confidence).toBe("needs_review");
      expect(groups.some((g) => g.students.some((s) => s.id === "f-1"))).toBe(false);
    });
  });

  describe("7. Import Registration Date Mapping & Extended CSV Export", () => {
    it("maps Registration Date header aliases cleanly into joined_on", () => {
      const csv = [
        "Admission No,Student Name,Registration Date,Class,School Name,Phone",
        "PC-2026-0042,Kunal Joshi,15/03/2026,10th,St. Dominic Academy,9876500011",
      ].join("\n");

      const parsed = parseCsvStudentRows(csv);
      expect(parsed.rows).toHaveLength(1);
      expect(parsed.rows[0].admission_no).toBe("PC-2026-0042");
      expect(parsed.rows[0].joined_on).toBe("2026-03-15");
      expect(parsed.rows[0].school_name).toBe("St. Dominic Academy");
    });

    it("exports UTF-8 BOM and all extended admission/school/guardian fields safely", () => {
      const csvContent = buildStudentsCsvContent([
        makeStudent({
          admission_no: "PC-2026-0777",
          full_name: "Neha Verma",
          joined_on: "2026-03-20",
          school_name: "Sacred Heart School",
          school_board: "CBSE",
          father_name: "Vinod Verma",
          academic_session: "2026-2027",
          nationality: "Indian",
        }),
      ]);

      expect(csvContent.startsWith("\uFEFF")).toBe(true);
      expect(csvContent).toContain("School Name");
      expect(csvContent).toContain("Board");
      expect(csvContent).toContain("Father Name");
      expect(csvContent).toContain("Academic Session");
      expect(csvContent).toContain("2026-03-20");
      expect(csvContent).toContain("Sacred Heart School");
    });
  });

  describe("8. Database Migrations 0041 & 0045 Static Security Guarantees", () => {
    it("guards optional tables in 0041 and enforces tenant + financial locks in 0045", () => {
      const m0041 = fs.readFileSync(
        path.resolve("supabase/migrations/0041_tenant_rate_limit_and_token_hardening.sql"),
        "utf8"
      );
      const m0045 = fs.readFileSync(
        path.resolve("supabase/migrations/0045_student_security_lifecycle_and_indexes.sql"),
        "utf8"
      );

      expect(m0041).toContain("table_name = 'courses'");
      expect(m0041).toContain("table_name = 'teacher_attendance_records'");

      const m0045NoComments = m0045.replace(/--.*$/gm, "");
      expect(m0045).toContain("CREATE OR REPLACE FUNCTION public.lock_student_profile");
      expect(m0045).toContain("CREATE OR REPLACE FUNCTION public.admin_update_student_status");
      expect(m0045).toContain("CREATE OR REPLACE FUNCTION public.admin_merge_duplicate_students");
      expect(m0045).toContain("CREATE OR REPLACE FUNCTION public.get_live_batch_occupancy");
      expect(m0045NoComments).toMatch(/'financial_lock',\s*true/i);
      expect(m0045NoComments).not.toMatch(/\bTRUNCATE\b/i);
      expect(m0045NoComments).not.toMatch(/\bDROP\s+TABLE\b/i);
      expect(m0045NoComments).not.toContain("'super_admin'");
    });
  });
});
