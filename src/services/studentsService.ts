import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { invalidateQueryCache } from "../utils/queryCache";
import { getLocalIsoDate } from "../utils/dateHelpers";
import { requireInstituteId } from "../utils/tenantContext";
import {
  composeStructuredStudentNotes,
  resolveStudentExtendedDetails,
} from "../utils/studentMetadata";
import { buildMergedStudentFieldPatch } from "../utils/studentDeduplication";
import type { Student, StudentFilterParams, StudentBatchHistory, StudentStatus } from "../types";

const VALID_DB_STUDENT_STATUSES = new Set([
  "active",
  "on_hold",
  "alumni",
  "rusticated",
  "dropped_out",
  "archived",
]);

const EXTENDED_STUDENT_COLUMNS = [
  "school_name",
  "school_board",
  "medium",
  "parent_occupation",
  "previous_percentage",
  "alternate_phone",
  "district",
  "state",
  "pincode",
  "blood_group",
  "nationality",
  "admission_type",
  "academic_session",
  "subjects_enrolled",
  "admission_source",
  "previous_institute",
  "school_id",
  "previous_school_name",
  "previous_class",
  "school_type",
  "school_address",
  "school_district",
  "school_contact",
  "school_transfer_details",
  "father_name",
  "father_phone",
  "father_occupation",
  "mother_name",
  "mother_phone",
  "mother_occupation",
  "guardian_address",
] as const;

function isMissingColumnSchemaError(error: any): boolean {
  const code = String(error?.code || "");
  const msg = String(error?.message || "").toLowerCase();
  if (code === "PGRST204" || code === "42703") return true;
  return (
    (msg.includes("could not find") && msg.includes("column")) ||
    (msg.includes("column") && msg.includes("does not exist"))
  );
}

function normalizeDbStudentStatus(status?: string): string {
  const raw = (status || "active").trim().toLowerCase().replace(/\s+/g, "_");
  if (raw === "inactive") return "archived";
  return VALID_DB_STUDENT_STATUSES.has(raw) ? raw : "active";
}

function sanitizePostgrestSearchTerm(raw: string): string {
  return raw
    .trim()
    .replace(/[(),*%"'\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isMissingRpcError(error: any): boolean {
  const code = String(error?.code || "");
  const msg = String(error?.message || "").toLowerCase();
  return (
    code === "42883" ||
    code === "PGRST202" ||
    msg.includes("could not find the function") ||
    (msg.includes("function") && msg.includes("does not exist"))
  );
}

let mockClient: any = null;

export function setSupabaseClient(client: any) {
  mockClient = client;
}

function getClient(): any {
  if (mockClient) return mockClient;
  return isSupabaseConfigured && supabase ? supabase : null;
}

function mapStudentRow(row: any): Student {
  const extended = resolveStudentExtendedDetails({
    school_name: row.school_name,
    school_board: row.school_board,
    medium: row.medium,
    parent_occupation: row.parent_occupation,
    previous_percentage: row.previous_percentage,
    notes: row.notes,
  });

  return {
    id: row.id,
    admission_no: row.admission_no,
    full_name: row.full_name,
    class_name: row.class_name,
    batch_name: row.batch_name || "Unassigned",
    batch_id: row.batch_id,
    profile_id: row.profile_id,
    phone: row.phone || "",
    alternate_phone: row.alternate_phone || undefined,
    email: row.email,
    date_of_birth: row.date_of_birth,
    gender: row.gender,
    address: row.address,
    city: row.city || "",
    district: row.district || undefined,
    state: row.state || undefined,
    pincode: row.pincode || undefined,
    blood_group: row.blood_group || undefined,
    nationality: row.nationality || "Indian",
    emergency_contact: row.emergency_contact,
    admission_type: row.admission_type || "new",
    academic_session: row.academic_session || undefined,
    subjects_enrolled: row.subjects_enrolled || undefined,
    admission_source: row.admission_source || undefined,
    previous_institute: row.previous_institute || undefined,
    school_id: row.school_id || undefined,
    previous_school_name: row.previous_school_name || undefined,
    previous_class: row.previous_class || undefined,
    school_type: row.school_type || undefined,
    school_address: row.school_address || undefined,
    school_district: row.school_district || undefined,
    school_contact: row.school_contact || undefined,
    school_transfer_details: row.school_transfer_details || undefined,
    father_name: row.father_name || undefined,
    father_phone: row.father_phone || undefined,
    father_occupation: row.father_occupation || undefined,
    mother_name: row.mother_name || undefined,
    mother_phone: row.mother_phone || undefined,
    mother_occupation: row.mother_occupation || undefined,
    parent_name: row.parent_name,
    parent_phone: row.parent_phone,
    parent_relation: row.parent_relation,
    parent_email: row.parent_email,
    parent_occupation: extended.parent_occupation,
    guardian_address: row.guardian_address || undefined,
    school_name: extended.school_name,
    school_board: extended.school_board,
    medium: extended.medium,
    previous_percentage: extended.previous_percentage,
    notes: row.notes,
    photo_url: row.photo_url,
    status: (row.status || "active") as StudentStatus,
    status_reason: row.status_reason || undefined,
    status_changed_at: row.status_changed_at || undefined,
    exit_date: row.exit_date || undefined,
    joined_on: row.joined_on,
    created_at: row.created_at,
    updated_at: row.updated_at,
    institute_id: row.institute_id,
    is_demo: false,
  };
}

export interface LiveBatchOption {
  id: string;
  name: string;
  course_name: string;
  max_capacity: number;
  enrolled_count: number;
  status: string;
  is_available: boolean;
}

export const studentsService = {
  async getStudents(
    params?: StudentFilterParams
  ): Promise<{ data: Student[]; totalCount: number; error?: string; isDemo: boolean }> {
    const client = getClient();
    if (!client) {
      return {
        data: [],
        totalCount: 0,
        error: "Database service is not configured.",
        isDemo: false,
      };
    }

    try {
      const applyFilters = (qBuilder: any, includeExtendedSearch: boolean) => {
        let qb = qBuilder;
        if (params?.query?.trim()) {
          const clean = sanitizePostgrestSearchTerm(params.query);
          if (clean) {
            const pattern = `%${clean}%`;
            const clauses = [
              `full_name.ilike.${pattern}`,
              `admission_no.ilike.${pattern}`,
              `phone.ilike.${pattern}`,
              `parent_name.ilike.${pattern}`,
              `parent_phone.ilike.${pattern}`,
              `notes.ilike.${pattern}`,
            ];
            if (includeExtendedSearch) {
              clauses.push(`school_name.ilike.${pattern}`);
              clauses.push(`father_name.ilike.${pattern}`);
            }
            qb = qb.or(clauses.join(","));
          }
        }

        if (params?.batchId && params.batchId !== "All") {
          qb = qb.eq("batch_id", params.batchId);
        }

        if (params?.className && params.className !== "All") {
          qb = qb.eq("class_name", params.className);
        }

        if (params?.status && params.status !== "All") {
          const raw = params.status.toLowerCase().replace(/\s+/g, "_");
          const dbStatus = raw === "inactive" ? "archived" : raw;
          qb = qb.eq("status", dbStatus);
        }

        qb = qb
          .order("admission_no", { ascending: true })
          .order("full_name", { ascending: true });

        if (params?.page && params?.pageSize) {
          const from = (params.page - 1) * params.pageSize;
          const to = from + params.pageSize - 1;
          qb = qb.range(from, to);
        }
        return qb;
      };

      const query = applyFilters(
        client.from("students").select("*", { count: "exact" }),
        Boolean(params?.query?.trim())
      );

      let { data, count, error } = await query;

      if (error && params?.query?.trim() && isMissingColumnSchemaError(error)) {
        const retry = await applyFilters(
          client.from("students").select("*", { count: "exact" }),
          false
        );
        data = retry.data;
        count = retry.count;
        error = retry.error;
      }

      if (error) {
        console.error("Supabase students query error:", error.message);
        return { data: [], totalCount: 0, error: error.message, isDemo: false };
      }

      const mapped: Student[] = (data || []).map(mapStudentRow);

      return { data: mapped, totalCount: count ?? mapped.length, isDemo: false };
    } catch (err: any) {
      return { data: [], totalCount: 0, error: err?.message || "Failed to fetch students", isDemo: false };
    }
  },

  /**
   * Fetches all matching students across PostgREST's 1,000-row limit in 500-row paginated chunks.
   */
  async getAllStudentsPaginated(
    params?: Omit<StudentFilterParams, "page" | "pageSize">
  ): Promise<{ data: Student[]; totalCount: number; error?: string }> {
    const pageSize = 500;
    const all: Student[] = [];
    let page = 1;
    let totalCount = 0;

    while (page <= 50) {
      const res = await studentsService.getStudents({ ...params, page, pageSize });
      if (res.error) {
        return { data: all, totalCount, error: res.error };
      }
      totalCount = res.totalCount;
      all.push(...res.data);
      if (res.data.length < pageSize || all.length >= totalCount) {
        break;
      }
      page += 1;
    }

    return { data: all, totalCount: Math.max(totalCount, all.length) };
  },

  async getStudentById(id: string): Promise<{ data: Student | null; error?: string }> {
    const client = getClient();
    if (!client) {
      return { data: null, error: "Database service is not configured." };
    }

    try {
      const { data, error } = await client
        .from("students")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (error) {
        return { data: null, error: error.message };
      }
      if (!data) {
        return { data: null, error: "Student record not found." };
      }

      return { data: mapStudentRow(data) };
    } catch (err: any) {
      return { data: null, error: err?.message || "Failed to fetch student details" };
    }
  },

  async getLiveBatches(): Promise<LiveBatchOption[]> {
    const client = getClient();
    if (!client) {
      return [];
    }

    try {
      // Primary path: active-only occupancy RPC (Migration 0045) so archived/alumni never consume seats
      if (typeof client.rpc === "function") {
        const { data: rpcRows, error: rpcErr } = await client.rpc("get_live_batch_occupancy");
        if (!rpcErr && Array.isArray(rpcRows)) {
          return rpcRows.map((b: any) => {
            const enrolled = Number(b.enrolled_count || 0);
            const maxCap = Number(b.max_capacity || 40);
            return {
              id: b.id,
              name: b.name,
              course_name: b.course_name || "",
              max_capacity: maxCap,
              enrolled_count: enrolled,
              status: b.status || "active",
              is_available: enrolled < maxCap,
            };
          });
        }
      }

      // Fallback before Migration 0045: query active batches and active students separately to exclude archived/alumni
      const [{ data: batchesData, error: batchesErr }, { data: activeStudents }] = await Promise.all([
        client
          .from("batches")
          .select("id, name, course_name, max_capacity, status")
          .eq("status", "active")
          .order("name"),
        client
          .from("students")
          .select("batch_id")
          .eq("status", "active")
          .not("batch_id", "is", null),
      ]);

      if (batchesErr) {
        console.error("Error fetching live batches:", batchesErr.message);
        return [];
      }

      const countByBatch = new Map<string, number>();
      for (const row of activeStudents || []) {
        if (row.batch_id) {
          countByBatch.set(row.batch_id, (countByBatch.get(row.batch_id) || 0) + 1);
        }
      }

      return (batchesData || []).map((b: any) => {
        const enrolled = countByBatch.get(b.id) || 0;
        const maxCap = b.max_capacity || 40;
        return {
          id: b.id,
          name: b.name,
          course_name: b.course_name,
          max_capacity: maxCap,
          enrolled_count: enrolled,
          status: b.status,
          is_available: enrolled < maxCap,
        };
      });
    } catch {
      return [];
    }
  },

  async createStudent(
    student: Partial<Student>
  ): Promise<{ data: Student | null; error?: string; warning?: string }> {
    const client = getClient();
    if (!client) {
      return { data: null, error: "Database service is not configured." };
    }

    try {
      const instituteId = await requireInstituteId(client);
      const composedNotes = composeStructuredStudentNotes({
        school_name: student.school_name,
        school_board: student.school_board,
        medium: student.medium,
        parent_occupation: student.parent_occupation,
        previous_percentage: student.previous_percentage,
        notes: student.notes,
      });

      // Allow explicit admission_no ONLY when it satisfies PostgreSQL PC-YYYY-XXXX format;
      // otherwise omit so the sequence trigger assigns a collision-proof ID.
      const providedAdm = student.admission_no?.trim();
      const validCustomAdm =
        providedAdm && /^PC-\d{4}-\d{4,}$/.test(providedAdm) ? providedAdm : undefined;

      const basePayload: Record<string, any> = {
        institute_id: instituteId,
        ...(validCustomAdm ? { admission_no: validCustomAdm } : {}),
        full_name: student.full_name?.trim(),
        class_name: student.class_name,
        batch_id: student.batch_id || null,
        phone: student.phone?.trim() || null,
        email: student.email?.trim() || null,
        date_of_birth: student.date_of_birth || null,
        joined_on: student.joined_on || getLocalIsoDate(),
        gender: student.gender || null,
        address: student.address?.trim() || null,
        city: student.city?.trim() || null,
        emergency_contact: student.emergency_contact?.trim() || null,
        parent_name: student.parent_name?.trim() || null,
        parent_phone: student.parent_phone?.trim() || null,
        parent_relation: student.parent_relation || "Parent",
        parent_email: student.parent_email?.trim() || null,
        notes: composedNotes,
        status: "active",
      };

      const extendedPayload: Record<string, any> = {
        ...basePayload,
        school_name: student.school_name?.trim() || null,
        school_board: student.school_board?.trim() || null,
        medium: student.medium?.trim() || null,
        parent_occupation: student.parent_occupation?.trim() || student.father_occupation?.trim() || null,
        previous_percentage: student.previous_percentage?.trim() || null,
        alternate_phone: student.alternate_phone?.trim() || null,
        district: student.district?.trim() || null,
        state: student.state?.trim() || null,
        pincode: student.pincode?.trim() || null,
        blood_group: student.blood_group?.trim() || null,
        nationality: student.nationality?.trim() || "Indian",
        admission_type: student.admission_type?.trim() || "new",
        academic_session: student.academic_session?.trim() || null,
        subjects_enrolled: student.subjects_enrolled?.trim() || null,
        admission_source: student.admission_source?.trim() || null,
        previous_institute: student.previous_institute?.trim() || null,
        school_id: student.school_id || null,
        previous_school_name: student.previous_school_name?.trim() || null,
        previous_class: student.previous_class?.trim() || null,
        school_type: student.school_type?.trim() || null,
        school_address: student.school_address?.trim() || null,
        school_district: student.school_district?.trim() || null,
        school_contact: student.school_contact?.trim() || null,
        school_transfer_details: student.school_transfer_details?.trim() || null,
        father_name: student.father_name?.trim() || null,
        father_phone: student.father_phone?.trim() || null,
        father_occupation: student.father_occupation?.trim() || null,
        mother_name: student.mother_name?.trim() || null,
        mother_phone: student.mother_phone?.trim() || null,
        mother_occupation: student.mother_occupation?.trim() || null,
        guardian_address: student.guardian_address?.trim() || null,
      };

      let warning: string | undefined;
      let { data, error } = await client
        .from("students")
        .insert(extendedPayload)
        .select()
        .single();

      // If remote DB has not yet applied Migrations 0042/0043, fall back cleanly AND notify caller
      if (error && isMissingColumnSchemaError(error)) {
        const retry = await client
          .from("students")
          .insert(basePayload)
          .select()
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) {
          warning =
            "Core student record saved, but extended school/guardian columns require applying Migrations 0042–0043 on the database.";
        }
      }

      if (error) {
        return { data: null, error: error.message };
      }

      invalidateQueryCache();

      return {
        data: mapStudentRow(data),
        warning,
      };
    } catch (err: any) {
      return { data: null, error: err?.message || "Failed to create student" };
    }
  },

  async updateStudent(
    id: string,
    updates: Partial<Student>
  ): Promise<{ data: Student | null; error?: string; warning?: string }> {
    const client = getClient();
    if (!client) {
      return { data: null, error: "Database service is not configured." };
    }

    try {
      const payload: Record<string, any> = {};
      if (updates.full_name !== undefined) payload.full_name = updates.full_name.trim();
      if (updates.class_name !== undefined) payload.class_name = updates.class_name;
      if (updates.phone !== undefined) payload.phone = updates.phone.trim() || null;
      if (updates.email !== undefined) payload.email = updates.email?.trim() || null;
      if (updates.date_of_birth !== undefined) payload.date_of_birth = updates.date_of_birth || null;
      if (updates.joined_on !== undefined) payload.joined_on = updates.joined_on || null;
      if (updates.gender !== undefined) payload.gender = updates.gender ? updates.gender.trim().toLowerCase() : null;
      if (updates.address !== undefined) payload.address = updates.address?.trim() || null;
      if (updates.city !== undefined) payload.city = updates.city?.trim() || null;
      if (updates.emergency_contact !== undefined) payload.emergency_contact = updates.emergency_contact?.trim() || null;
      if (updates.parent_name !== undefined) payload.parent_name = updates.parent_name?.trim() || null;
      if (updates.parent_phone !== undefined) payload.parent_phone = updates.parent_phone?.trim() || null;
      if (updates.parent_relation !== undefined) payload.parent_relation = updates.parent_relation;
      if (updates.parent_email !== undefined) payload.parent_email = updates.parent_email?.trim() || null;

      const normalizedStatusUpdate =
        updates.status !== undefined ? normalizeDbStudentStatus(updates.status) : undefined;
      if (normalizedStatusUpdate !== undefined) {
        payload.status = normalizedStatusUpdate;
        payload.status_changed_at = new Date().toISOString();
        if (["alumni", "rusticated", "dropped_out", "archived"].includes(normalizedStatusUpdate)) {
          payload.exit_date = updates.exit_date || getLocalIsoDate();
        } else if (normalizedStatusUpdate === "active") {
          payload.exit_date = null;
        }
      }

      const hasExtendedMutation =
        updates.school_name !== undefined ||
        updates.school_board !== undefined ||
        updates.medium !== undefined ||
        updates.parent_occupation !== undefined ||
        updates.previous_percentage !== undefined ||
        updates.notes !== undefined;

      if (hasExtendedMutation) {
        // Preserve untouched metadata fields on partial updates so existing notes/board/medium are never wiped
        const isPartialMetadata =
          updates.school_name === undefined ||
          updates.school_board === undefined ||
          updates.medium === undefined ||
          updates.parent_occupation === undefined ||
          updates.previous_percentage === undefined ||
          updates.notes === undefined;

        let existingMeta: ReturnType<typeof resolveStudentExtendedDetails> | null = null;
        if (isPartialMetadata && typeof client.from === "function") {
          try {
            const sel = client.from("students").select("notes").eq("id", id);
            const existingRow =
              sel && typeof sel.maybeSingle === "function" ? (await sel.maybeSingle())?.data : null;
            if (existingRow) {
              existingMeta = resolveStudentExtendedDetails({ notes: existingRow.notes });
            }
          } catch {
            existingMeta = null;
          }
        }

        payload.notes = composeStructuredStudentNotes({
          school_name:
            updates.school_name !== undefined ? updates.school_name : existingMeta?.school_name,
          school_board:
            updates.school_board !== undefined ? updates.school_board : existingMeta?.school_board,
          medium: updates.medium !== undefined ? updates.medium : existingMeta?.medium,
          parent_occupation:
            updates.parent_occupation !== undefined
              ? updates.parent_occupation
              : existingMeta?.parent_occupation,
          previous_percentage:
            updates.previous_percentage !== undefined
              ? updates.previous_percentage
              : existingMeta?.previous_percentage,
          notes: updates.notes !== undefined ? updates.notes : existingMeta?.clean_notes,
        });
      }

      const extendedPayload: Record<string, any> = { ...payload };
      const optionalExtendedKeys: Array<keyof Student> = [
        "school_name",
        "school_board",
        "medium",
        "parent_occupation",
        "previous_percentage",
        "alternate_phone",
        "district",
        "state",
        "pincode",
        "blood_group",
        "nationality",
        "admission_type",
        "academic_session",
        "subjects_enrolled",
        "admission_source",
        "previous_institute",
        "school_id",
        "previous_school_name",
        "previous_class",
        "school_type",
        "school_address",
        "school_district",
        "school_contact",
        "school_transfer_details",
        "father_name",
        "father_phone",
        "father_occupation",
        "mother_name",
        "mother_phone",
        "mother_occupation",
        "guardian_address",
      ];
      for (const key of optionalExtendedKeys) {
        const val = updates[key];
        if (val !== undefined) {
          extendedPayload[key] = typeof val === "string" ? val.trim() || null : val || null;
        }
      }

      let warning: string | undefined;
      let { data, error } = await client
        .from("students")
        .update(extendedPayload)
        .eq("id", id)
        .select()
        .single();

      if (error && isMissingColumnSchemaError(error)) {
        const fallbackPayload = { ...extendedPayload };
        for (const col of EXTENDED_STUDENT_COLUMNS) {
          delete fallbackPayload[col];
        }
        const retry = await client
          .from("students")
          .update(fallbackPayload)
          .eq("id", id)
          .select()
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) {
          warning =
            "Core fields updated, but extended columns require applying Migrations 0042–0043 on the database.";
        }
      }

      if (error) {
        return { data: null, error: error.message };
      }

      if (
        data.profile_id &&
        (updates.full_name !== undefined ||
          updates.phone !== undefined ||
          normalizedStatusUpdate !== undefined)
      ) {
        const profileUpdate: Record<string, any> = {};
        if (updates.full_name !== undefined) profileUpdate.full_name = data.full_name;
        if (updates.phone !== undefined) profileUpdate.phone = data.phone || null;
        if (normalizedStatusUpdate !== undefined) {
          profileUpdate.is_active = normalizedStatusUpdate === "active";
        }
        const { error: profileErr } = await client
          .from("profiles")
          .update(profileUpdate)
          .eq("id", data.profile_id);
        if (profileErr) {
          warning = warning
            ? `${warning} Linked portal profile sync failed: ${profileErr.message}`
            : `Student saved, but linked portal profile sync failed: ${profileErr.message}`;
        }
      }

      invalidateQueryCache();

      return {
        data: mapStudentRow(data),
        warning,
      };
    } catch (err: any) {
      return { data: null, error: err?.message || "Failed to update student" };
    }
  },

  async recordAdmissionDateAudit(params: {
    studentId: string;
    oldDate?: string | null;
    newDate: string;
    reason: string;
  }): Promise<{ recorded: boolean; pendingMigration?: boolean; error?: string }> {
    const client = getClient();
    if (!client) {
      return { recorded: false, error: "Database service is not configured." };
    }
    const cleanReason = params.reason.trim();
    if (cleanReason.length < 3) {
      return { recorded: false, error: "A reason is required to correct an admission date." };
    }

    try {
      const instituteId = await requireInstituteId(client);
      const {
        data: { user },
      } = await client.auth.getUser();

      // Exact schema from Migration 0043: previous_date, new_date, reason, changed_by, changed_at
      const { error } = await client.from("student_admission_date_audits").insert({
        institute_id: instituteId,
        student_id: params.studentId,
        previous_date: params.oldDate || null,
        new_date: params.newDate,
        reason: cleanReason,
        changed_by: user?.id || null,
      });

      if (!error) {
        return { recorded: true };
      }

      const missingTable =
        error.code === "42P01" ||
        error.code === "PGRST205" ||
        /student_admission_date_audits|does not exist/i.test(error.message || "");

      if (missingTable) {
        const { error: fallbackErr } = await client.from("audit_logs").insert({
          institute_id: instituteId,
          actor_id: user?.id || null,
          action: "ADMISSION_DATE_CORRECTED",
          table_name: "students",
          record_id: params.studentId,
          before_data: { joined_on: params.oldDate || null },
          after_data: { joined_on: params.newDate, reason: cleanReason },
        });
        if (fallbackErr) {
          return {
            recorded: false,
            pendingMigration: true,
            error: `Audit table not yet migrated and fallback audit log failed: ${fallbackErr.message}`,
          };
        }
        return { recorded: true, pendingMigration: true };
      }

      return { recorded: false, error: error.message };
    } catch (err: any) {
      return { recorded: false, error: err?.message || "Failed to log admission date audit" };
    }
  },

  async getAdmissionDateAudits(studentId: string): Promise<
    Array<{
      id: string;
      previous_date?: string | null;
      new_date: string;
      reason: string;
      changed_at: string;
      old_admission_date?: string | null;
      new_admission_date: string;
      created_at: string;
    }>
  > {
    const client = getClient();
    if (!client) return [];
    try {
      const { data, error } = await client
        .from("student_admission_date_audits")
        .select("id, previous_date, new_date, reason, changed_at")
        .eq("student_id", studentId)
        .order("changed_at", { ascending: false })
        .limit(20);
      if (error || !data) return [];
      return data.map((row: any) => ({
        id: row.id,
        previous_date: row.previous_date ?? null,
        new_date: row.new_date,
        reason: row.reason,
        changed_at: row.changed_at,
        old_admission_date: row.previous_date ?? null,
        new_admission_date: row.new_date,
        created_at: row.changed_at,
      }));
    } catch {
      return [];
    }
  },

  async archiveStudent(
    id: string,
    reason: string = "Archived from student directory"
  ): Promise<{ success: boolean; error?: string }> {
    return studentsService.updateStudentStatus(id, "archived", reason, getLocalIsoDate(), true);
  },

  async transferBatch(
    studentId: string,
    toBatchId: string,
    reason?: string
  ): Promise<{ success: boolean; error?: string; data?: any }> {
    const client = getClient();
    if (!client) {
      return { success: false, error: "Database service is not configured." };
    }

    try {
      const { data, error } = await client.rpc("transfer_student_batch", {
        p_student_id: studentId,
        p_to_batch_id: toBatchId,
        p_reason: reason || "Administrative batch reallocation",
      });

      if (error) {
        return { success: false, error: error.message };
      }

      invalidateQueryCache();
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err?.message || "Batch transfer failed" };
    }
  },

  async getStudentBatchHistory(
    studentId: string
  ): Promise<{ data: StudentBatchHistory[]; error?: string }> {
    const client = getClient();
    if (!client) {
      return { data: [] };
    }

    try {
      const { data, error } = await client
        .from("student_batch_history")
        .select(`
          id, student_id, from_batch_id, to_batch_id, transfer_date, transferred_by, reason, created_at,
          from_batch:batches!from_batch_id ( name ),
          to_batch:batches!to_batch_id ( name )
        `)
        .eq("student_id", studentId)
        .order("transfer_date", { ascending: false });

      if (error) {
        return { data: [], error: error.message };
      }

      const mapped: StudentBatchHistory[] = (data || []).map((row: any) => ({
        id: row.id,
        student_id: row.student_id,
        from_batch_id: row.from_batch_id,
        from_batch_name: row.from_batch?.name || "Unassigned",
        to_batch_id: row.to_batch_id,
        to_batch_name: row.to_batch?.name || "Unknown Batch",
        transfer_date: row.transfer_date,
        transferred_by: row.transferred_by,
        reason: row.reason,
        created_at: row.created_at,
      }));

      return { data: mapped };
    } catch (err: any) {
      return { data: [], error: err?.message || "Failed to fetch student transfer history" };
    }
  },

  async deleteStudent(
    id: string,
    forceCascade: boolean = false
  ): Promise<{
    success: boolean;
    blocked?: boolean;
    financialLock?: boolean;
    counts?: Record<string, number>;
    error?: string;
    message?: string;
  }> {
    const client = getClient();
    if (!client) {
      return { success: false, error: "Database service is not configured." };
    }

    try {
      const { data, error } = await client.rpc("admin_delete_student", {
        p_student_id: id,
        p_force_cascade: forceCascade,
      });

      if (error) {
        return { success: false, error: error.message };
      }

      if (data && typeof data === "object" && data.success === false) {
        return {
          success: false,
          blocked: Boolean(data.blocked),
          financialLock: Boolean(data.financial_lock),
          counts: data.counts,
          error: data.error || data.message || "Failed to delete student",
        };
      }

      // Clean up any private document storage objects returned by hardened admin_delete_student RPC
      const docPaths: string[] = Array.isArray(data?.storage_paths_to_remove)
        ? data.storage_paths_to_remove.filter((p: any) => typeof p === "string" && p.trim().length > 0)
        : [];
      if (docPaths.length > 0 && client.storage) {
        await client.storage.from("student-documents").remove(docPaths).catch(() => {});
      }

      invalidateQueryCache();
      return {
        success: true,
        message: data?.message || "Student deleted successfully",
      };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to delete student" };
    }
  },

  async mergeDuplicateStudent(
    primaryStudentId: string,
    duplicateStudentId: string,
    reason: string = "Merged verified duplicate record"
  ): Promise<{
    success: boolean;
    error?: string;
    moved?: Record<string, number>;
    enrichedFields?: string[];
  }> {
    const client = getClient();
    if (!client) {
      return { success: false, error: "Database service is not configured." };
    }
    try {
      if (typeof client.rpc !== "function") {
        return { success: false, error: "Database RPC client unavailable." };
      }

      // Preserve any missing school, guardian, DOB, or earlier admission date onto the primary record
      let enrichedFields: string[] = [];
      if (typeof client.from === "function") {
        try {
          const { data: pairRows } = await client
            .from("students")
            .select("*")
            .in("id", [primaryStudentId, duplicateStudentId]);
          const primaryRow = (pairRows || []).find((r: any) => r.id === primaryStudentId);
          const duplicateRow = (pairRows || []).find((r: any) => r.id === duplicateStudentId);
          if (primaryRow && duplicateRow) {
            const patch = buildMergedStudentFieldPatch(
              mapStudentRow(primaryRow),
              [mapStudentRow(duplicateRow)]
            );
            const patchKeys = Object.keys(patch);
            if (patchKeys.length > 0) {
              const updRes = await studentsService.updateStudent(primaryStudentId, patch);
              if (!updRes.error) {
                enrichedFields = patchKeys;
              }
            }
          }
        } catch {
          // Non-fatal: proceed to relational merge RPC
        }
      }

      const { data, error } = await client.rpc("admin_merge_duplicate_students", {
        p_primary_student_id: primaryStudentId,
        p_duplicate_student_id: duplicateStudentId,
        p_reason: reason,
      });

      if (error) {
        if (!isMissingRpcError(error) || typeof client.from !== "function") {
          return { success: false, error: error.message };
        }

        // Resilient fallback when Migration 0045 RPC is not yet deployed on remote DB
        await Promise.allSettled([
          client.from("fee_records").update({ student_id: primaryStudentId }).eq("student_id", duplicateStudentId),
          client.from("fee_payments").update({ student_id: primaryStudentId }).eq("student_id", duplicateStudentId),
          client.from("attendance_records").update({ student_id: primaryStudentId }).eq("student_id", duplicateStudentId),
          client.from("student_documents").update({ student_id: primaryStudentId }).eq("student_id", duplicateStudentId),
          client.from("exam_marks").update({ student_id: primaryStudentId }).eq("student_id", duplicateStudentId),
          client.from("homework_submissions").update({ student_id: primaryStudentId }).eq("student_id", duplicateStudentId),
          client.from("student_doubts").update({ student_id: primaryStudentId }).eq("student_id", duplicateStudentId),
          client.from("student_certificates").update({ student_id: primaryStudentId }).eq("student_id", duplicateStudentId),
        ]);

        const archiveRes = await studentsService.updateStudentStatus(
          duplicateStudentId,
          "archived",
          reason,
          getLocalIsoDate(),
          true
        );
        if (!archiveRes.success) {
          return { success: false, error: archiveRes.error || "Failed to archive merged duplicate record" };
        }

        invalidateQueryCache();
        return {
          success: true,
          enrichedFields,
          moved: { fees: 0, payments: 0, attendance: 0, documents: 0 },
        };
      }

      invalidateQueryCache();
      return {
        success: true,
        enrichedFields,
        moved: {
          fees: Number(data?.moved_fees || 0),
          payments: Number(data?.moved_payments || 0),
          attendance: Number(data?.moved_attendance || 0),
          documents: Number(data?.moved_documents || 0),
        },
      };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to merge duplicate student" };
    }
  },

  async removeDuplicateStudents(
    duplicateIds: string[],
    mode: "archive" | "force_delete" = "archive",
    reason: string = "Removed duplicate enrollment record"
  ): Promise<{
    removedCount: number;
    failedCount: number;
    errors: string[];
  }> {
    const uniqueIds = Array.from(new Set(duplicateIds.map((id) => id.trim()).filter(Boolean)));
    if (uniqueIds.length === 0) {
      return { removedCount: 0, failedCount: 0, errors: [] };
    }

    let removedCount = 0;
    let failedCount = 0;
    const errors: string[] = [];

    for (const id of uniqueIds) {
      if (mode === "force_delete") {
        const res = await studentsService.deleteStudent(id, true);
        if (res.success) {
          removedCount += 1;
        } else {
          failedCount += 1;
          errors.push(res.error || `Failed to delete record ${id}`);
        }
      } else {
        const res = await studentsService.updateStudentStatus(
          id,
          "archived",
          reason,
          getLocalIsoDate(),
          true
        );
        if (res.success) {
          removedCount += 1;
        } else {
          failedCount += 1;
          errors.push(res.error || `Failed to archive record ${id}`);
        }
      }
    }

    if (removedCount > 0) {
      invalidateQueryCache();
    }

    return { removedCount, failedCount, errors };
  },

  async updateStudentStatus(
    id: string,
    status: StudentStatus,
    reason?: string,
    exitDate?: string,
    unassignBatch: boolean = true
  ): Promise<{ success: boolean; error?: string }> {
    const client = getClient();
    if (!client) {
      return { success: false, error: "Database service is not configured." };
    }

    try {
      const normalizedStatus = normalizeDbStudentStatus(status);
      const isExitStatus = [
        "alumni",
        "rusticated",
        "dropped_out",
        "archived",
      ].includes(normalizedStatus);
      const effectiveExitDate = exitDate || (isExitStatus ? getLocalIsoDate() : null);

      // Primary path: atomic server RPC (Migration 0045) syncing students + profiles.is_active + batch_id + audit_logs
      if (typeof client.rpc === "function") {
        const { data: rpcData, error: rpcErr } = await client.rpc("admin_update_student_status", {
          p_student_id: id,
          p_status: normalizedStatus,
          p_reason: reason || null,
          p_exit_date: effectiveExitDate,
          p_unassign_batch: unassignBatch,
        });

        if (!rpcErr && rpcData && typeof rpcData === "object" && rpcData.success === true) {
          invalidateQueryCache();
          return { success: true };
        }
        if (!rpcErr && rpcData && typeof rpcData === "object" && rpcData.success === false) {
          return {
            success: false,
            error: rpcData.error || "Failed to update student status",
          };
        }
        if (
          rpcErr &&
          !isMissingRpcError(rpcErr) &&
          !/unknown rpc/i.test(rpcErr.message || "")
        ) {
          return { success: false, error: rpcErr.message };
        }
      }

      // Fallback before Migration 0045
      const payload: any = {
        status: normalizedStatus,
        status_reason: reason || null,
        status_changed_at: new Date().toISOString(),
        exit_date: effectiveExitDate,
        ...(isExitStatus && unassignBatch ? { batch_id: null } : {}),
      };

      const upd = client
        .from("students")
        .update(payload)
        .eq("id", id);

      const { data: updatedStudent, error } =
        upd && typeof upd.select === "function"
          ? await upd.select("profile_id").maybeSingle()
          : await upd;

      if (error) {
        return { success: false, error: error.message };
      }

      if (updatedStudent?.profile_id) {
        const { error: profileErr } = await client
          .from("profiles")
          .update({ is_active: normalizedStatus === "active" })
          .eq("id", updatedStudent.profile_id);
        if (profileErr) {
          return {
            success: false,
            error: `Student status updated, but portal login deactivation failed: ${profileErr.message}`,
          };
        }
      }

      invalidateQueryCache();
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || "Failed to update student status",
      };
    }
  },

  /**
   * Upload passport photo to Supabase Storage (never embeds base64 in PostgreSQL) and locks profile.
   */
  async uploadStudentPhotoAndLock(
    studentId: string,
    file: File
  ): Promise<{ success: boolean; photo_url?: string; error?: string }> {
    const client = getClient();
    if (!client) return { success: false, error: "Database not configured." };
    try {
      const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
      if (!allowedTypes.includes(file.type)) {
        return { success: false, error: "Only JPG, PNG, or WebP images are allowed." };
      }
      if (file.size > 2 * 1024 * 1024) {
        return { success: false, error: "Photo file size must be 2 MB or smaller." };
      }
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      let filePath = `photos/${studentId}_${Date.now()}.${ext}`;
      try {
        const instId = await requireInstituteId(client);
        if (instId) {
          filePath = `${instId}/${studentId}/${Date.now()}.${ext}`;
        }
      } catch {
        // Retain legacy path if tenant context is unavailable
      }

      const { error: uploadErr } = await client.storage
        .from("student-photos")
        .upload(filePath, file, { upsert: true });

      if (uploadErr) {
        return {
          success: false,
          error: `Photo storage upload failed: ${uploadErr.message}. Please retry.`,
        };
      }

      const { data: publicUrlData } = client.storage
        .from("student-photos")
        .getPublicUrl(filePath);
      const photoUrl = publicUrlData?.publicUrl || "";

      if (!photoUrl) {
        return { success: false, error: "Failed to resolve uploaded photo URL." };
      }

      const { error: rpcErr } = await client.rpc("lock_student_profile", {
        p_student_id: studentId,
        p_photo_url: photoUrl,
      });

      if (rpcErr) {
        if (!isMissingRpcError(rpcErr)) {
          return { success: false, error: rpcErr.message };
        }
        const { error: updateErr } = await client
          .from("students")
          .update({
            photo_url: photoUrl,
            is_profile_locked: true,
            photo_uploaded_at: new Date().toISOString(),
          })
          .eq("id", studentId);
        if (updateErr) {
          return { success: false, error: updateErr.message };
        }
      }

      invalidateQueryCache();
      return { success: true, photo_url: photoUrl };
    } catch (err: any) {
      console.error("uploadStudentPhotoAndLock caught:", err);
      return { success: false, error: err.message || "Failed to upload photo and lock profile." };
    }
  },

  /**
   * Staff-side passport photo upload (updates photo_url without preventing subsequent admin profile edits).
   */
  async uploadStudentPhotoStaff(
    studentId: string,
    file: File
  ): Promise<{ success: boolean; photo_url?: string; error?: string }> {
    const client = getClient();
    if (!client) return { success: false, error: "Database not configured." };
    try {
      const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
      if (!allowedTypes.includes(file.type)) {
        return { success: false, error: "Only JPG, PNG, or WebP images are allowed." };
      }
      if (file.size > 2 * 1024 * 1024) {
        return { success: false, error: "Photo file size must be 2 MB or smaller." };
      }
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      let filePath = `photos/${studentId}_${Date.now()}.${ext}`;
      try {
        const instId = await requireInstituteId(client);
        if (instId) {
          filePath = `${instId}/${studentId}/${Date.now()}.${ext}`;
        }
      } catch {
        // Fallback path if tenant context unavailable
      }

      const { error: uploadErr } = await client.storage
        .from("student-photos")
        .upload(filePath, file, { upsert: true });

      if (uploadErr) {
        return {
          success: false,
          error: `Photo storage upload failed: ${uploadErr.message}`,
        };
      }

      const { data: publicUrlData } = client.storage
        .from("student-photos")
        .getPublicUrl(filePath);
      const photoUrl = publicUrlData?.publicUrl || "";
      if (!photoUrl) {
        return { success: false, error: "Failed to resolve uploaded photo URL." };
      }

      const { error: updErr } = await client
        .from("students")
        .update({
          photo_url: photoUrl,
          photo_uploaded_at: new Date().toISOString(),
        })
        .eq("id", studentId);

      if (updErr) {
        const retry = await client
          .from("students")
          .update({ photo_url: photoUrl })
          .eq("id", studentId);
        if (retry.error) {
          return { success: false, error: retry.error.message };
        }
      }

      invalidateQueryCache();
      return { success: true, photo_url: photoUrl };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to upload student photo." };
    }
  },

  setSupabaseClient,
};

export const deleteStudent = studentsService.deleteStudent;
export const updateStudentStatus = studentsService.updateStudentStatus;
