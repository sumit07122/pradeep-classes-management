import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { sanitizePhone, sanitizeText } from "../utils/sanitize";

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

export const enquiryService = {
  async getPublicShowcase(): Promise<{ data: PublicInstituteShowcase | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: null };
    }
    try {
      const { data, error } = await supabase.rpc("get_public_institute_showcase");
      if (error) return { data: null, error: error.message };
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
      const { error } = await supabase.from("admission_enquiries").insert({
        institute_id: "11111111-2222-3333-4444-555555555555",
        student_name: cleanStudent,
        parent_name: sanitizeText(payload.parent_name, 120) || null,
        phone: cleanPhone,
        class_level: sanitizeText(payload.class_level, 60) || null,
        preferred_batch: sanitizeText(payload.preferred_batch, 120) || null,
        message: sanitizeText(payload.message, 600) || null,
        source_page: sanitizeText(payload.source_page, 80) || "/",
        status: "new",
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
      const { data, error } = await supabase
        .from("admission_enquiries")
        .select("*")
        .order("created_at", { ascending: false });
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
    try {
      const { error } = await supabase
        .from("admission_enquiries")
        .update({
          ...updates,
          updated_at: new Date().toISOString(),
        })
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
    try {
      const { error } = await supabase.from("admission_enquiries").delete().eq("id", id);
      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to delete enquiry." };
    }
  },
};
