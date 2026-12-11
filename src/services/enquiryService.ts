import { supabase, isSupabaseConfigured, env } from "../lib/supabase";
import { sanitizePhone, sanitizeText } from "../utils/sanitize";
import { rateLimiter } from "../utils/rateLimiter";
import { getQueryCache, setQueryCache } from "../utils/queryCache";
import { resolveInstituteId, resolvePublicInstituteId } from "../utils/tenantContext";

export type EnquiryStatus = "new" | "contacted" | "demo_scheduled" | "enrolled" | "closed";

export interface AdmissionEnquiry {
  id: string;
  institute_id: string;
  student_name: string;
  parent_name?: string | null;
  phone: string;
  class_level?: string | null;
  preferred_batch?: string | null;
  message?: string | null;
  source_page?: string | null;
  status: EnquiryStatus;
  follow_up_notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicInstituteShowcase {
  institute: {
    institute_name: string;
    tagline: string;
    phone: string;
    email: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
    website: string;
    academic_year: string;
  };
  batches: Array<{
    id: string;
    name: string;
    course_name: string;
    timing: string | null;
    room_number: string | null;
  }>;
  stats: {
    active_students: number;
    active_teachers: number;
    active_batches: number;
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function submitEnquiryViaServerProxy(payload: {
  student_name: string;
  parent_name?: string | null;
  phone: string;
  class_level?: string | null;
  preferred_batch?: string | null;
  message?: string | null;
  source_page?: string | null;
}): Promise<{ success: boolean; error?: string }> {
  if (typeof fetch !== "function") {
    return { success: false, error: "Institute enquiry desk is not configured." };
  }

  // 1. Prefer hardened Supabase Edge Function (works on static Vercel deployments with server-side rate limiting)
  if (isSupabaseConfigured && env.supabaseUrl && env.supabaseAnonKey) {
    try {
      const edgeUrl = `${env.supabaseUrl.replace(/\/$/, "")}/functions/v1/submit-enquiry`;
      const edgeRes = await fetchWithTimeout(edgeUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: env.supabaseAnonKey,
          Authorization: `Bearer ${env.supabaseAnonKey}`,
        },
        body: JSON.stringify(payload),
      });
      const contentType = edgeRes.headers.get("content-type") || "";
      const edgeData = contentType.includes("application/json")
        ? await edgeRes.json().catch(() => null)
        : null;
      if (edgeRes.ok) {
        return { success: true };
      }
      if (edgeRes.status === 400 || edgeRes.status === 429) {
        return {
          success: false,
          error: edgeData?.error || `Enquiry submission rejected (${edgeRes.status}).`,
        };
      }
    } catch {
      // Fall back to same-origin Express /api proxy
    }
  }

  // 2. Fallback to same-origin Express server proxy
  try {
    const res = await fetchWithTimeout("/api/public/enquiry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const contentType = res.headers.get("content-type") || "";
    const data = contentType.includes("application/json")
      ? await res.json().catch(() => null)
      : null;
    if (!res.ok) {
      return {
        success: false,
        error: data?.error || `Enquiry submission failed (${res.status}).`,
      };
    }
    return { success: true };
  } catch (err: any) {
    if (err?.name === "AbortError") {
      return {
        success: false,
        error: "Enquiry request timed out. Please try again or contact us on WhatsApp.",
      };
    }
    return {
      success: false,
      error: err?.message || "Unable to reach enquiry desk. Please try again or use WhatsApp.",
    };
  }
}

export const enquiryService = {
  async getPublicShowcase(): Promise<{ data: PublicInstituteShowcase | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: null };
    }
    const cached = getQueryCache<PublicInstituteShowcase>("public_showcase");
    if (cached && cached.isFresh) {
      return { data: cached.data };
    }
    try {
      const { data, error } = await supabase.rpc("get_public_institute_showcase");
      if (error) return { data: null, error: error.message };
      if (data) {
        setQueryCache("public_showcase", data as PublicInstituteShowcase, 120_000);
      }
      return { data: data as PublicInstituteShowcase };
    } catch (err: any) {
      return { data: null, error: err?.message || "Failed to load institute showcase" };
    }
  },

  async submitPublicEnquiry(payload: {
    student_name: string;
    parent_name?: string;
    phone: string;
    class_level?: string;
    preferred_batch?: string;
    message?: string;
    source_page?: string;
  }): Promise<{ success: boolean; error?: string }> {
    const cleanStudent = sanitizeText(payload.student_name, 120);
    const cleanPhone = sanitizePhone(payload.phone);
    if (cleanStudent.length < 2) {
      return { success: false, error: "Please enter a valid student name." };
    }
    if (cleanPhone.replace(/\D/g, "").length < 10) {
      return { success: false, error: "Please enter a valid 10-digit mobile number." };
    }

    const limitCheck = rateLimiter.consume("public_enquiry_submit", {
      maxAttempts: 3,
      windowMs: 10 * 60_000,
      lockoutMs: 5 * 60_000,
    });
    if (!limitCheck.allowed) {
      return {
        success: false,
        error: `Too many enquiry submissions. Please wait ${limitCheck.retryAfterSeconds} seconds before trying again.`,
      };
    }

    const cleanPayload = {
      student_name: cleanStudent,
      parent_name: sanitizeText(payload.parent_name, 120) || null,
      phone: cleanPhone,
      class_level: sanitizeText(payload.class_level, 60) || null,
      preferred_batch: sanitizeText(payload.preferred_batch, 120) || null,
      message: sanitizeText(payload.message, 600) || null,
      source_page: sanitizeText(payload.source_page, 80) || "/",
    };

    if (isSupabaseConfigured && supabase) {
      const instituteId = await resolvePublicInstituteId(supabase);
      if (instituteId) {
        try {
          const { error } = await supabase.from("admission_enquiries").insert({
            institute_id: instituteId,
            ...cleanPayload,
            status: "new",
          });
          if (!error) {
            return { success: true };
          }
        } catch {
          // Fall through to server-side proxy
        }
      }
    }

    return submitEnquiryViaServerProxy(cleanPayload);
  },

  async createManualEnquiry(payload: {
    student_name: string;
    parent_name?: string;
    phone: string;
    class_level?: string;
    preferred_batch?: string;
    message?: string;
    source_page?: string;
    status?: EnquiryStatus;
    follow_up_notes?: string;
  }): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Service unavailable offline." };
    }
    const cleanStudent = sanitizeText(payload.student_name, 120);
    const cleanPhone = sanitizePhone(payload.phone);
    if (cleanStudent.length < 2) {
      return { success: false, error: "Please enter a valid student name." };
    }
    if (cleanPhone.replace(/\D/g, "").length < 10) {
      return { success: false, error: "Please enter a valid 10-digit mobile number." };
    }

    try {
      const instituteId =
        (await resolveInstituteId(supabase)) || (await resolvePublicInstituteId(supabase));
      if (!instituteId) {
        return { success: false, error: "Institute enquiry desk is not configured." };
      }

      const { error } = await supabase.from("admission_enquiries").insert({
        institute_id: instituteId,
        student_name: cleanStudent,
        parent_name: sanitizeText(payload.parent_name, 120) || null,
        phone: cleanPhone,
        class_level: sanitizeText(payload.class_level, 60) || null,
        preferred_batch: sanitizeText(payload.preferred_batch, 120) || null,
        message: sanitizeText(payload.message, 600) || null,
        source_page: sanitizeText(payload.source_page, 80) || "Walk-in / Campus Visit",
        status: payload.status || "new",
        follow_up_notes: sanitizeText(payload.follow_up_notes, 1000) || null,
      });
      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to submit enquiry." };
    }
  },

  async listEnquiries(): Promise<{ data: AdmissionEnquiry[]; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: [] };
    }
    try {
      const instituteId = await resolveInstituteId(supabase);
      let query = supabase
        .from("admission_enquiries")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (instituteId) {
        query = query.eq("institute_id", instituteId);
      }
      const { data, error } = await query;
      if (error) throw error;
      return { data: (data as AdmissionEnquiry[]) || [] };
    } catch (err: any) {
      return { data: [], error: err?.message || "Failed to fetch enquiries." };
    }
  },

  async updateEnquiry(
    id: string,
    updates: { status?: EnquiryStatus; follow_up_notes?: string }
  ): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database not configured." };
    }
    if (!id) {
      return { success: false, error: "Invalid enquiry ID." };
    }
    if (!updates.status && updates.follow_up_notes === undefined) {
      return { success: false, error: "No enquiry updates provided." };
    }
    try {
      const cleanUpdates: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };
      if (updates.status) cleanUpdates.status = updates.status;
      if (updates.follow_up_notes !== undefined) {
        cleanUpdates.follow_up_notes = sanitizeText(updates.follow_up_notes, 1000) || null;
      }
      const { error } = await supabase
        .from("admission_enquiries")
        .update(cleanUpdates)
        .eq("id", id);
      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to update enquiry." };
    }
  },

  async deleteEnquiry(id: string): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database not configured." };
    }
    if (!id) {
      return { success: false, error: "Invalid enquiry ID." };
    }
    try {
      const { error } = await supabase.from("admission_enquiries").delete().eq("id", id);
      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to delete enquiry." };
    }
  },
};
