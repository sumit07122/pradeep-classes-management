import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { getQueryCache, setQueryCache, invalidateQueryCache } from "../utils/queryCache";
import { resolveInstituteId, requireInstituteId } from "../utils/tenantContext";
import type { Batch, Student } from "../types";

let mockClient: any = null;

export function setSupabaseClient(client: any) {
  mockClient = client;
}

function getClient(): any {
  return mockClient || supabase;
}

export const batchesService = {
  async getBatches(): Promise<{ data: Batch[]; error?: string; isDemo: boolean }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: [], error: "Database service is not configured.", isDemo: false };
    }

    if (!mockClient) {
      const cached = getQueryCache<Batch[]>("batches:all");
      if (cached && cached.isFresh) {
        return { data: cached.data, isDemo: false };
      }
    }

    try {
      // Fetch batches
      const { data, error } = await supabase
        .from("batches")
        .select(`
          id, name, course_name, academic_year, max_capacity,
          timing, room_number, start_date, end_date, status, is_active, institute_id,
          teacher_batches (
            subject,
            teachers ( id, full_name, subject )
          )
        `)
        .order("name", { ascending: true });

      if (error) {
        return { data: [], error: error.message, isDemo: false };
      }

      // Fetch active student counts per batch separately to avoid RLS aggregate issues
      const { data: countData, error: countErr } = await supabase
        .from("students")
        .select("batch_id")
        .eq("status", "active")
        .not("batch_id", "is", null);

      if (countErr) {
        console.warn("Could not fetch active student counts per batch:", countErr.message);
      }

      const studentCountMap: Record<string, number> = {};
      (countData || []).forEach((s: any) => {
        if (s.batch_id) studentCountMap[s.batch_id] = (studentCountMap[s.batch_id] || 0) + 1;
      });

      const mapped: Batch[] = (data || []).map((row: any) => {
        const studentCount = studentCountMap[row.id] || 0;
        const maxCap = row.max_capacity || 40;
        const teachersList = (row.teacher_batches || [])
          .map((tb: any) => {
            if (!tb.teachers) return null;
            return {
              ...tb.teachers,
              subject: tb.subject || tb.teachers.subject,
            };
          })
          .filter(Boolean);

        const teacherNames = teachersList.map((t: any) => t.full_name);

        return {
          id: row.id,
          name: row.name,
          course_name: row.course_name,
          academic_year: row.academic_year || "2026-2027",
          max_capacity: maxCap,
          timing: row.timing || "Not specified",
          room_number: row.room_number || "Unassigned",
          start_date: row.start_date,
          end_date: row.end_date,
          status: row.status || (row.is_active ? "active" : "archived"),
          student_count: studentCount,
          capacity_percentage: Math.min(100, Math.round((studentCount / maxCap) * 100)),
          assigned_teachers: teacherNames,
          teacher_assignments: teachersList,
          is_active: row.is_active ?? true,
          institute_id: row.institute_id,
          is_demo: false,
        };
      });

      if (!mockClient) {
        setQueryCache("batches:all", mapped, 45_000);
      }
      return { data: mapped, isDemo: false };
    } catch (err: any) {
      return { data: [], error: err?.message || "Failed to fetch batches", isDemo: false };
    }
  },

  async createBatch(
    batch: Omit<Batch, "id" | "is_demo" | "student_count" | "capacity_percentage" | "assigned_teachers" | "teacher_assignments">
  ): Promise<{ data: Batch | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: null, error: "Database service is not configured." };
    }

    try {
      const instituteId = await requireInstituteId(supabase);
      const { data, error } = await supabase
        .from("batches")
        .insert({
          institute_id: instituteId,
          name: batch.name.trim(),
          course_name: batch.course_name.trim(),
          academic_year: batch.academic_year || "2026-2027",
          max_capacity: batch.max_capacity || 40,
          timing: batch.timing || null,
          room_number: batch.room_number || null,
          start_date: batch.start_date || null,
          end_date: batch.end_date || null,
          status: "active",
          is_active: true,
        })
        .select()
        .single();

      if (error) {
        return { data: null, error: error.message };
      }

      invalidateQueryCache("batches:");
      return {
        data: {
          id: data.id,
          name: data.name,
          course_name: data.course_name,
          academic_year: data.academic_year,
          max_capacity: data.max_capacity,
          timing: data.timing,
          room_number: data.room_number,
          status: "active",
          student_count: 0,
          capacity_percentage: 0,
          assigned_teachers: [],
          teacher_assignments: [],
          is_active: true,
          is_demo: false,
        },
      };
    } catch (err: any) {
      return { data: null, error: err?.message || "Failed to create batch" };
    }
  },

  async updateBatch(
    id: string,
    updates: Partial<Batch>
  ): Promise<{ data: Batch | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: null, error: "Database service is not configured." };
    }

    try {
      const payload: Record<string, any> = {};
      if (updates.name !== undefined) payload.name = updates.name.trim();
      if (updates.course_name !== undefined) payload.course_name = updates.course_name.trim();
      if (updates.academic_year !== undefined) payload.academic_year = updates.academic_year;
      if (updates.max_capacity !== undefined) payload.max_capacity = updates.max_capacity;
      if (updates.timing !== undefined) payload.timing = updates.timing || null;
      if (updates.room_number !== undefined) payload.room_number = updates.room_number || null;
      if (updates.start_date !== undefined) payload.start_date = updates.start_date || null;
      if (updates.end_date !== undefined) payload.end_date = updates.end_date || null;
      if (updates.status !== undefined) {
        payload.status = updates.status;
        payload.is_active = updates.status === "active";
      }

      const { data, error } = await supabase
        .from("batches")
        .update(payload)
        .eq("id", id)
        .select()
        .single();

      if (error) {
        return { data: null, error: error.message };
      }

      invalidateQueryCache("batches:");
      return {
        data: {
          id: data.id,
          name: data.name,
          course_name: data.course_name,
          academic_year: data.academic_year,
          max_capacity: data.max_capacity,
          timing: data.timing,
          room_number: data.room_number,
          status: data.status,
          student_count: 0,
          capacity_percentage: 0,
          assigned_teachers: [],
          teacher_assignments: [],
          is_active: data.is_active,
          is_demo: false,
        },
      };
    } catch (err: any) {
      return { data: null, error: err?.message || "Failed to update batch" };
    }
  },

  async archiveBatch(id: string): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database service is not configured." };
    }

    try {
      const { error } = await supabase
        .from("batches")
        .update({ status: "archived", is_active: false })
        .eq("id", id);

      if (error) {
        return { success: false, error: error.message };
      }

      invalidateQueryCache("batches:");
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to archive batch" };
    }
  },

  async getBatchRoster(
    batchId: string,
    includeInactive: boolean = false
  ): Promise<{ data: Student[]; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: [], error: "Database service is not configured." };
    }

    try {
      let query = supabase
        .from("students")
        .select("*")
        .eq("batch_id", batchId)
        .order("full_name");

      if (!includeInactive) {
        query = query.eq("status", "active");
      }

      const { data, error } = await query;

      if (error) {
        return { data: [], error: error.message };
      }

      const mapped: Student[] = (data || []).map((row) => ({
        id: row.id,
        admission_no: row.admission_no,
        full_name: row.full_name,
        class_name: row.class_name,
        batch_name: row.batch_name || "Unassigned",
        batch_id: row.batch_id,
        phone: row.phone || "",
        email: row.email,
        parent_name: row.parent_name || row.father_name || undefined,
        father_name: row.father_name || undefined,
        parent_phone: row.parent_phone,
        school_name: row.school_name || undefined,
        joined_on: row.joined_on || undefined,
        photo_url: row.photo_url || undefined,
        status: (row.status || "active") as Student["status"],
        is_demo: false,
        created_at: row.created_at,
      }));

      return { data: mapped };
    } catch (err: any) {
      return { data: [], error: err?.message || "Failed to fetch batch roster" };
    }
  },

  async assignTeacher(
    batchId: string,
    teacherId: string,
    subject?: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database service is not configured." };
    }
    try {
      const payload: any = { batch_id: batchId, teacher_id: teacherId };
      if (subject) payload.subject = subject.trim();
      const { error } = await supabase
        .from("teacher_batches")
        .insert(payload);
      if (error) return { success: false, error: error.message };
      invalidateQueryCache("batches:");
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  },

  async removeTeacher(batchId: string, teacherId: string): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database service is not configured." };
    }
    try {
      const { error } = await supabase
        .from("teacher_batches")
        .delete()
        .eq("batch_id", batchId)
        .eq("teacher_id", teacherId);
      if (error) return { success: false, error: error.message };
      invalidateQueryCache("batches:");
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  },

  async assignTeachersToBatch(
    batchId: string,
    teacherIds: string[]
  ): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database service is not configured." };
    }

    try {
      const { error: delError } = await supabase
        .from("teacher_batches")
        .delete()
        .eq("batch_id", batchId);

      if (delError) {
        return { success: false, error: delError.message };
      }

      if (teacherIds.length > 0) {
        const payload = teacherIds.map((tId) => ({
          batch_id: batchId,
          teacher_id: tId,
        }));

        const { error: insError } = await supabase
          .from("teacher_batches")
          .insert(payload);

        if (insError) {
          return { success: false, error: insError.message };
        }
      }

      invalidateQueryCache("batches:");
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to assign teachers" };
    }
  },

  async deleteBatch(
    id: string,
    forceCascade: boolean = false
  ): Promise<{ success: boolean; error?: string; message?: string }> {
    const client = getClient();
    if (!client) {
      return { success: false, error: "Database service is not configured." };
    }

    try {
      const { data, error } = await client.rpc("admin_delete_batch", {
        p_batch_id: id,
        p_force_cascade: forceCascade,
      });

      if (error) {
        return { success: false, error: error.message };
      }

      if (data && typeof data === "object" && data.success === false) {
        return {
          success: false,
          error: data.error || data.message || "Failed to delete batch",
        };
      }

      invalidateQueryCache("batches:");
      return {
        success: true,
        message: data?.message || "Batch deleted successfully",
      };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to delete batch" };
    }
  },

  async getCourses(): Promise<{ data: string[]; error?: string }> {
    const DEFAULT_COURSES = [
      "Foundation 9th",
      "Foundation 10th",
      "Primary & Middle Foundation",
      "Navodaya & Sainik Entrance",
      "Special Target Batch (JEE/NEET/11th-12th)",
      "Crash Course",
    ];

    try {
      let dbCourses: string[] = [];
      let instituteScope = "default";
      if (supabase) {
        const instId = await resolveInstituteId(supabase);
        if (instId) instituteScope = instId;
        const { data } = await supabase.from("courses").select("name").eq("is_active", true);
        if (data && Array.isArray(data)) {
          dbCourses = data.map((c: any) => c.name);
        }
      }

      let localCourses: string[] = [];
      try {
        const saved = localStorage.getItem(`pradeep_classes_custom_courses_${instituteScope}`);
        if (saved) {
          localCourses = JSON.parse(saved);
        }
      } catch {}

      const merged = Array.from(new Set([...DEFAULT_COURSES, ...dbCourses, ...localCourses]));
      return { data: merged };
    } catch (err: any) {
      return { data: DEFAULT_COURSES };
    }
  },

  async createCourse(name: string, description?: string): Promise<{ data: string[]; error?: string }> {
    const clean = name.trim();
    if (!clean) return { data: [], error: "Course name cannot be empty" };

    let instituteScope = "default";
    let dbError: string | undefined;
    try {
      if (supabase) {
        const instId = await requireInstituteId(supabase);
        instituteScope = instId;
        const { error } = await supabase
          .from("courses")
          .insert({ institute_id: instId, name: clean, description: description?.trim() || null })
          .select()
          .maybeSingle();
        if (error) {
          dbError = error.message;
        }
      }
    } catch (err: any) {
      dbError = err?.message || "Failed to save course to database.";
    }

    if (!dbError) {
      try {
        const key = `pradeep_classes_custom_courses_${instituteScope}`;
        const saved = localStorage.getItem(key);
        const current: string[] = saved ? JSON.parse(saved) : [];
        if (!current.includes(clean)) {
          current.push(clean);
          localStorage.setItem(key, JSON.stringify(current));
        }
      } catch {}
    }

    const res = await this.getCourses();
    return dbError ? { data: res.data, error: dbError } : { data: res.data };
  },

  setSupabaseClient,

  /** Returns only the batches assigned to a specific teacher via teacher_batches */
  async getTeacherBatches(teacherDbId: string): Promise<{ data: Batch[]; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: [], error: "Database service is not configured." };
    }
    try {
      // Get batch_ids from teacher_batches for this teacher
      const { data: tbRows, error: tbErr } = await supabase
        .from("teacher_batches")
        .select("batch_id")
        .eq("teacher_id", teacherDbId);

      if (tbErr) return { data: [], error: tbErr.message };
      if (!tbRows || tbRows.length === 0) return { data: [] };

      const batchIds = tbRows.map((r: any) => r.batch_id);

      const { data, error } = await supabase
        .from("batches")
        .select(`id, name, course_name, academic_year, max_capacity, timing, room_number, start_date, end_date, status, is_active, institute_id, teacher_batches(subject, teachers(id, full_name, subject))`)
        .in("id", batchIds)
        .eq("status", "active")
        .order("name");

      if (error) return { data: [], error: error.message };

      // Active student counts only
      const { data: countData } = await supabase
        .from("students")
        .select("batch_id")
        .eq("status", "active")
        .in("batch_id", batchIds);
      const studentCountMap: Record<string, number> = {};
      (countData || []).forEach((s: any) => {
        if (s.batch_id) studentCountMap[s.batch_id] = (studentCountMap[s.batch_id] || 0) + 1;
      });

      const mapped: Batch[] = (data || []).map((row: any) => {
        const studentCount = studentCountMap[row.id] || 0;
        const maxCap = row.max_capacity || 40;
        const teachersList = (row.teacher_batches || [])
          .map((tb: any) => tb.teachers ? { ...tb.teachers, subject: tb.subject || tb.teachers.subject } : null)
          .filter(Boolean);
        return {
          id: row.id,
          name: row.name,
          course_name: row.course_name,
          academic_year: row.academic_year || "2026-2027",
          max_capacity: maxCap,
          timing: row.timing || "Not specified",
          room_number: row.room_number || "Unassigned",
          start_date: row.start_date,
          end_date: row.end_date,
          status: row.status || "active",
          student_count: studentCount,
          capacity_percentage: Math.min(100, Math.round((studentCount / maxCap) * 100)),
          assigned_teachers: teachersList.map((t: any) => t.full_name),
          teacher_assignments: teachersList,
          is_active: row.is_active ?? true,
          institute_id: row.institute_id,
          is_demo: false,
        };
      });

      return { data: mapped };
    } catch (err: any) {
      return { data: [], error: err?.message || "Failed to fetch teacher batches" };
    }
  },
};

export const COACHING_CLASSROOMS = [
  "Junior wing",
  "Senior wing",
  "Office-IN",
  "Office-OUT",
];

export const deleteBatch = batchesService.deleteBatch;
