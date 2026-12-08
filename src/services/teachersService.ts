import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { invalidateQueryCache } from "../utils/queryCache";
import { getLocalIsoDate } from "../utils/dateHelpers";
import type { Teacher, TeacherSalaryConfigData, TeacherStatus } from "../types";

const INSTITUTE_ID = "11111111-2222-3333-4444-555555555555";

let mockClient: any = null;

export function setSupabaseClient(client: any) {
  mockClient = client;
}

function getClient(): any {
  return mockClient || supabase;
}

export const teachersService = {
  async getTeachers(): Promise<{ data: Teacher[]; error?: string; isDemo: boolean }> {
    if (!isSupabaseConfigured || !supabase) {
      return {
        data: [],
        error: "Database service is not configured.",
        isDemo: false,
      };
    }

    try {
      const { data, error } = await supabase
        .from("teachers")
        .select(`
          id, profile_id, full_name, subject, phone, is_active,
          teacher_batches (
            batch_id,
            batches ( id, name )
          ),
          teacher_salary_configs (
            calculation_type,
            base_amount,
            per_lecture_rate
          )
        `)
        .order("full_name");

      if (error) {
        return { data: [], error: error.message, isDemo: false };
      }

      const mapped: Teacher[] = (data || []).map((row: any) => {
        const assigned = (row.teacher_batches || [])
          .map((tb: any) => tb.batches?.name)
          .filter(Boolean);

        const salaryRow = Array.isArray(row.teacher_salary_configs)
          ? row.teacher_salary_configs[0]
          : row.teacher_salary_configs;

        const salary_config: TeacherSalaryConfigData | undefined = salaryRow
          ? {
            calculation_type: salaryRow.calculation_type,
            base_amount: Number(salaryRow.base_amount || 0),
            per_lecture_rate: Number(salaryRow.per_lecture_rate || 0),
          }
          : undefined;

        return {
          id: row.id,
          profile_id: row.profile_id,
          full_name: row.full_name,
          subject: row.subject,
          phone: row.phone || "",
          assigned_batches: assigned.length > 0 ? assigned : ["General Subject Batch"],
          is_active: row.is_active ?? true,
          is_demo: false,
          salary_config,
        };
      });

      return { data: mapped, isDemo: false };
    } catch (err: any) {
      return { data: [], error: err?.message || "Failed to fetch teachers", isDemo: false };
    }
  },

  async createTeacher(
    teacher: Omit<Teacher, "id" | "is_demo"> & {
      salary_config?: TeacherSalaryConfigData;
    }
  ): Promise<{ data: Teacher | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: null, error: "Database service is not configured." };
    }

    try {
      const { data, error } = await supabase
        .from("teachers")
        .insert({
          full_name: teacher.full_name,
          subject: teacher.subject,
          phone: teacher.phone,
          is_active: true,
          institute_id: INSTITUTE_ID,
        })
        .select()
        .single();

      if (error) {
        return { data: null, error: error.message };
      }

      if (teacher.salary_config) {
        const { error: salaryErr } = await supabase
          .from("teacher_salary_configs")
          .upsert(
            {
              institute_id: INSTITUTE_ID,
              teacher_id: data.id,
              calculation_type: teacher.salary_config.calculation_type,
              base_amount: teacher.salary_config.base_amount,
              per_lecture_rate: teacher.salary_config.per_lecture_rate,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "teacher_id" }
          );

        if (salaryErr) {
          console.error("Failed to save teacher salary configuration:", salaryErr);
          return {
            data: null,
            error: `Teacher registered, but salary config failed: ${salaryErr.message}`,
          };
        }
      }

      return {
        data: {
          id: data.id,
          full_name: data.full_name,
          subject: data.subject,
          phone: data.phone || "",
          assigned_batches: teacher.assigned_batches,
          is_active: true,
          is_demo: false,
          salary_config: teacher.salary_config,
        },
      };
    } catch (err: any) {
      return { data: null, error: err.message };
    }
  },

  async updateTeacher(
    id: string,
    updates: Partial<Pick<Teacher, "full_name" | "subject" | "phone">> & {
      salary_config?: TeacherSalaryConfigData;
    }
  ): Promise<{ data: Teacher | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: null, error: "Database service is not configured." };
    }

    try {
      const { data, error } = await supabase
        .from("teachers")
        .update({
          ...(updates.full_name && { full_name: updates.full_name }),
          ...(updates.subject && { subject: updates.subject }),
          ...(updates.phone && { phone: updates.phone }),
        })
        .eq("id", id)
        .select()
        .single();

      if (error) {
        return { data: null, error: error.message };
      }

      if (updates.salary_config) {
        const { error: salaryErr } = await supabase
          .from("teacher_salary_configs")
          .upsert(
            {
              institute_id: INSTITUTE_ID,
              teacher_id: id,
              calculation_type: updates.salary_config.calculation_type,
              base_amount: updates.salary_config.base_amount,
              per_lecture_rate: updates.salary_config.per_lecture_rate,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "teacher_id" }
          );

        if (salaryErr) {
          console.error("Failed to update teacher salary configuration:", salaryErr);
          return {
            data: null,
            error: `Teacher updated, but salary config failed: ${salaryErr.message}`,
          };
        }
      }

      if (data.profile_id && (updates.full_name !== undefined || updates.phone !== undefined)) {
        const profilePayload: Record<string, any> = {};
        if (updates.full_name !== undefined) profilePayload.full_name = data.full_name;
        if (updates.phone !== undefined) profilePayload.phone = data.phone || null;
        await supabase.from("profiles").update(profilePayload).eq("id", data.profile_id);
      }

      invalidateQueryCache();

      return {
        data: {
          id: data.id,
          profile_id: data.profile_id,
          full_name: data.full_name,
          subject: data.subject,
          phone: data.phone || "",
          assigned_batches: [],
          is_active: data.is_active ?? true,
          is_demo: false,
          salary_config: updates.salary_config,
        },
      };
    } catch (err: any) {
      return { data: null, error: err.message };
    }
  },

  async deleteTeacher(
    id: string,
    forceCascade: boolean = false
  ): Promise<{ success: boolean; error?: string; message?: string }> {
    const client = getClient();
    if (!client) {
      return { success: false, error: "Database service is not configured." };
    }

    try {
      const { data, error } = await client.rpc("admin_delete_teacher", {
        p_teacher_id: id,
        p_force_cascade: forceCascade,
      });

      if (error) {
        return { success: false, error: error.message };
      }

      if (data && typeof data === "object" && data.success === false) {
        return {
          success: false,
          error: data.error || data.message || "Failed to delete teacher",
        };
      }

      return {
        success: true,
        message: data?.message || "Faculty member deleted successfully",
      };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to delete teacher" };
    }
  },

  async updateTeacherStatus(
    id: string,
    status: TeacherStatus,
    reason?: string,
    relievingDate?: string
  ): Promise<{ success: boolean; error?: string }> {
    const client = getClient();
    if (!client) {
      return { success: false, error: "Database service is not configured." };
    }

    try {
      const payload: any = {
        status,
        status_reason: reason || null,
        status_changed_at: new Date().toISOString(),
        is_active: status === "active",
        relieving_date:
          relievingDate ||
          (status === "relieved" ? getLocalIsoDate() : null),
      };

      const { data: updatedTeacher, error } = await client
        .from("teachers")
        .update(payload)
        .eq("id", id)
        .select("profile_id")
        .maybeSingle();

      if (error) {
        return { success: false, error: error.message };
      }

      if (updatedTeacher?.profile_id) {
        await client
          .from("profiles")
          .update({ is_active: status === "active" })
          .eq("id", updatedTeacher.profile_id);
      }

      invalidateQueryCache();
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || "Failed to update teacher status",
      };
    }
  },

  async toggleTeacherStatus(
    id: string,
    currentStatus: boolean
  ): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database service is not configured." };
    }

    try {
      const { data: updatedTeacher, error } = await supabase
        .from("teachers")
        .update({ is_active: !currentStatus })
        .eq("id", id)
        .select("profile_id")
        .maybeSingle();

      if (error) {
        return { success: false, error: error.message };
      }

      if (updatedTeacher?.profile_id) {
        await supabase
          .from("profiles")
          .update({ is_active: !currentStatus })
          .eq("id", updatedTeacher.profile_id);
      }

      invalidateQueryCache();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  },

  async assignTeacherToBatches(
    teacherId: string,
    batchIds: string[]
  ): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database service is not configured." };
    }

    try {
      // 1. Delete existing associations
      const { error: delError } = await supabase
        .from("teacher_batches")
        .delete()
        .eq("teacher_id", teacherId);

      if (delError) {
        return { success: false, error: delError.message };
      }

      // 2. Insert new associations
      if (batchIds.length > 0) {
        const payload = batchIds.map((batchId) => ({
          teacher_id: teacherId,
          batch_id: batchId,
        }));

        const { error: insError } = await supabase
          .from("teacher_batches")
          .insert(payload);

        if (insError) {
          return { success: false, error: insError.message };
        }
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  },
  setSupabaseClient,
};

export const deleteTeacher = teachersService.deleteTeacher;
export const updateTeacherStatus = teachersService.updateTeacherStatus;
