import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { invalidateQueryCache } from "../utils/queryCache";
import { getLocalIsoDate } from "../utils/dateHelpers";
import { requireInstituteId } from "../utils/tenantContext";
import type { Teacher, TeacherSalaryConfigData, TeacherStatus } from "../types";

let mockClient: any = null;

export function setSupabaseClient(client: any) {
  mockClient = client;
}

function getClient(): any {
  return mockClient || supabase;
}

export const teachersService = {
  async getTeachers(): Promise<{ data: Teacher[]; error?: string; isDemo: boolean }> {
    const client = getClient();
    if ((!isSupabaseConfigured && !mockClient) || !client) {
      return {
        data: [],
        error: "Database service is not configured.",
        isDemo: false,
      };
    }

    try {
      const fullSelect = `
        id, profile_id, full_name, subject, phone, is_active,
        status, status_reason, relieving_date, status_changed_at,
        teacher_batches (
          batch_id,
          batches ( id, name )
        ),
        teacher_salary_configs (
          calculation_type,
          base_amount,
          per_lecture_rate
        )
      `;
      const legacySelect = `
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
      `;

      let { data, error } = await client
        .from("teachers")
        .select(fullSelect)
        .order("full_name");

      if (error && /column .*status/i.test(error.message || "")) {
        const fallback = await client
          .from("teachers")
          .select(legacySelect)
          .order("full_name");
        data = fallback.data;
        error = fallback.error;
      }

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

        const derivedStatus: TeacherStatus =
          row.status === "on_leave" || row.status === "relieved" || row.status === "active"
            ? row.status
            : row.is_active === false
            ? "relieved"
            : "active";

        return {
          id: row.id,
          profile_id: row.profile_id,
          full_name: row.full_name,
          subject: row.subject,
          phone: row.phone || "",
          assigned_batches: assigned,
          is_active: row.is_active ?? derivedStatus === "active",
          status: derivedStatus,
          status_reason: row.status_reason || undefined,
          relieving_date: row.relieving_date || undefined,
          status_changed_at: row.status_changed_at || undefined,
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
  ): Promise<{ data: Teacher | null; error?: string; warning?: string }> {
    const client = getClient();
    if ((!isSupabaseConfigured && !mockClient) || !client) {
      return { data: null, error: "Database service is not configured." };
    }

    const cleanName = teacher.full_name?.trim();
    const cleanSubject = teacher.subject?.trim();
    if (!cleanName) {
      return { data: null, error: "Teacher full name is required." };
    }
    if (!cleanSubject) {
      return { data: null, error: "Primary subject is required." };
    }

    try {
      const instituteId = await requireInstituteId(client);
      const { data, error } = await client
        .from("teachers")
        .insert({
          full_name: cleanName,
          subject: cleanSubject,
          phone: teacher.phone?.trim() || null,
          is_active: true,
          institute_id: instituteId,
        })
        .select()
        .single();

      if (error) {
        return { data: null, error: error.message };
      }

      let warning: string | undefined;
      if (teacher.salary_config) {
        const { error: salaryErr } = await client
          .from("teacher_salary_configs")
          .upsert(
            {
              institute_id: instituteId,
              teacher_id: data.id,
              calculation_type: teacher.salary_config.calculation_type,
              base_amount: Math.max(0, Number(teacher.salary_config.base_amount) || 0),
              per_lecture_rate: Math.max(0, Number(teacher.salary_config.per_lecture_rate) || 0),
              updated_at: new Date().toISOString(),
            },
            { onConflict: "teacher_id" }
          );

        if (salaryErr) {
          console.error("Failed to save teacher salary configuration:", salaryErr);
          warning = `Teacher registered, but salary configuration could not be saved: ${salaryErr.message}`;
        }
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
          is_active: true,
          status: "active",
          is_demo: false,
          salary_config: warning ? undefined : teacher.salary_config,
        },
        warning,
      };
    } catch (err: any) {
      return { data: null, error: err?.message || "Failed to create teacher" };
    }
  },

  async updateTeacher(
    id: string,
    updates: Partial<Pick<Teacher, "full_name" | "subject" | "phone">> & {
      salary_config?: TeacherSalaryConfigData;
    }
  ): Promise<{ data: Teacher | null; error?: string; warning?: string }> {
    const client = getClient();
    if ((!isSupabaseConfigured && !mockClient) || !client) {
      return { data: null, error: "Database service is not configured." };
    }

    try {
      const updatePayload: Record<string, any> = {};
      if (updates.full_name !== undefined) {
        const trimmedName = updates.full_name.trim();
        if (!trimmedName) {
          return { data: null, error: "Teacher full name cannot be empty." };
        }
        updatePayload.full_name = trimmedName;
      }
      if (updates.subject !== undefined) {
        const trimmedSubject = updates.subject.trim();
        if (!trimmedSubject) {
          return { data: null, error: "Primary subject cannot be empty." };
        }
        updatePayload.subject = trimmedSubject;
      }
      if (updates.phone !== undefined) {
        updatePayload.phone = updates.phone.trim() || null;
      }

      const { data, error } = await client
        .from("teachers")
        .update(updatePayload)
        .eq("id", id)
        .select()
        .single();

      if (error) {
        return { data: null, error: error.message };
      }

      const warnings: string[] = [];

      if (updates.salary_config) {
        const instituteId = await requireInstituteId(client, {
          explicitInstituteId: data.institute_id,
        });
        const { error: salaryErr } = await client
          .from("teacher_salary_configs")
          .upsert(
            {
              institute_id: instituteId,
              teacher_id: id,
              calculation_type: updates.salary_config.calculation_type,
              base_amount: Math.max(0, Number(updates.salary_config.base_amount) || 0),
              per_lecture_rate: Math.max(0, Number(updates.salary_config.per_lecture_rate) || 0),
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
        const { error: profileErr } = await client
          .from("profiles")
          .update(profilePayload)
          .eq("id", data.profile_id);
        if (profileErr) {
          warnings.push(`Portal profile sync warning: ${profileErr.message}`);
        }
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
          status: data.status || (data.is_active === false ? "relieved" : "active"),
          is_demo: false,
          salary_config: updates.salary_config,
        },
        warning: warnings.length > 0 ? warnings.join(" ") : undefined,
      };
    } catch (err: any) {
      return { data: null, error: err?.message || "Failed to update teacher" };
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

      invalidateQueryCache();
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
  ): Promise<{ success: boolean; error?: string; warning?: string }> {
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

      const upd = client
        .from("teachers")
        .update(payload)
        .eq("id", id);

      const { data: updatedTeacher, error } =
        upd && typeof upd.select === "function"
          ? await upd.select("profile_id").maybeSingle()
          : await upd;

      if (error) {
        return { success: false, error: error.message };
      }

      let warning: string | undefined;
      if (updatedTeacher?.profile_id) {
        const { error: profileErr } = await client
          .from("profiles")
          .update({ is_active: status === "active" })
          .eq("id", updatedTeacher.profile_id);
        if (profileErr) {
          warning = `Teacher status updated, but portal access sync failed: ${profileErr.message}`;
        }
      }

      invalidateQueryCache();
      return { success: true, warning };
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
    return this.updateTeacherStatus(id, currentStatus ? "relieved" : "active");
  },

  async assignTeacherToBatches(
    teacherId: string,
    batchIds: string[]
  ): Promise<{ success: boolean; error?: string }> {
    const client = getClient();
    if ((!isSupabaseConfigured && !mockClient) || !client) {
      return { success: false, error: "Database service is not configured." };
    }

    try {
      const uniqueBatchIds = Array.from(new Set(batchIds.filter(Boolean)));
      const { data: existingRows, error: fetchErr } = await client
        .from("teacher_batches")
        .select("batch_id, subject")
        .eq("teacher_id", teacherId);

      if (fetchErr) {
        return { success: false, error: fetchErr.message };
      }

      const existingIds = new Set<string>((existingRows || []).map((r: any) => r.batch_id));
      const toAdd = uniqueBatchIds.filter((bId) => !existingIds.has(bId));
      const toRemove = Array.from(existingIds).filter((bId) => !uniqueBatchIds.includes(bId));

      if (toAdd.length > 0) {
        const { error: insError } = await client
          .from("teacher_batches")
          .insert(toAdd.map((batchId) => ({ teacher_id: teacherId, batch_id: batchId })));
        if (insError) {
          return { success: false, error: insError.message };
        }
      }

      if (toRemove.length > 0) {
        const { error: delError } = await client
          .from("teacher_batches")
          .delete()
          .eq("teacher_id", teacherId)
          .in("batch_id", toRemove);
        if (delError) {
          return { success: false, error: delError.message };
        }
      }

      invalidateQueryCache();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to assign batches" };
    }
  },
  setSupabaseClient,
};

export const deleteTeacher = teachersService.deleteTeacher;
export const updateTeacherStatus = teachersService.updateTeacherStatus;
