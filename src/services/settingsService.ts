import { supabase, isSupabaseConfigured } from "../lib/supabase";
import type { InstituteSettings, WhatsAppSettings } from "../types/settings";
import { sanitizePhone, sanitizeSafeUrl, sanitizeText } from "../utils/sanitize";
import { requireInstituteId } from "../utils/tenantContext";
import { withQueryCache, invalidateQueryCache } from "../utils/queryCache";
import {
  getAdminSettings,
  getFinanceSettings,
  saveAdminSettings,
  saveFinanceSettings,
} from "../utils/roleCapabilities";

export const settingsService = {
  /**
   * Fetch institute profile & configuration (cached + in-flight deduplicated)
   */
  async getInstituteSettings(forceRefresh = false): Promise<{ data: InstituteSettings | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: null, error: "Database service is not configured." };
    }

    return withQueryCache(
      "settings:institute",
      async () => {
        try {
          const { data, error } = await supabase!
            .from("institute_settings")
            .select("*")
            .maybeSingle();

          if (error) throw error;
          if (!data) return { data: null };

          const formatted: InstituteSettings = {
            id: data.id,
            institute_id: data.institute_id,
            institute_name: data.institute_name || "Pradeep Classes",
            tagline: data.tagline || "",
            phone: data.phone || "",
            email: data.email || "",
            address: data.address || "",
            city: data.city || "",
            state: data.state || "",
            pincode: data.pincode || "",
            website: data.website || "",
            logo_url: data.logo_url || null,
            academic_year: data.academic_year || data.current_academic_year || "2026-2027",
            default_pass_percentage: Number(data.default_pass_percentage || data.attendance_threshold || 40),
            fee_late_fine_daily: Number(data.fee_late_fine_daily || 50),
            currency_symbol: data.currency_symbol || "₹",
            receipt_prefix: data.receipt_prefix || "REC",
            invoice_prefix: data.invoice_prefix || "INV",
            terms_and_conditions: data.terms_and_conditions || "",
            timezone: data.timezone || "Asia/Kolkata",
            sunday_holiday: data.sunday_holiday ?? true,
            timetable_slots: Array.isArray(data.timetable_slots)
              ? data.timetable_slots
              : [
                  { start: "09:00", end: "10:30", label: "09:00 AM - 10:30 AM" },
                  { start: "11:00", end: "12:30", label: "11:00 AM - 12:30 PM" },
                  { start: "14:00", end: "15:30", label: "02:00 PM - 03:30 PM" },
                  { start: "16:00", end: "17:30", label: "04:00 PM - 05:30 PM" },
                  { start: "18:00", end: "19:30", label: "06:00 PM - 07:30 PM" },
                ],
            created_at: data.created_at,
            updated_at: data.updated_at,
          };

          return { data: formatted };
        } catch (err: any) {
          return { data: null, error: err.message };
        }
      },
      {
        ttlMs: 120_000,
        forceRefresh,
        shouldCache: (res) => !res.error,
      }
    );
  },

  /**
   * Update institute profile settings
   */
  async updateInstituteSettings(
    updates: Partial<Omit<InstituteSettings, "id" | "institute_id" | "created_at" | "updated_at">>
  ): Promise<{ data: InstituteSettings | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: null, error: "Database service is not configured." };
    }

    try {
      const payload: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };
      if (updates.institute_name !== undefined) payload.institute_name = sanitizeText(updates.institute_name, 140);
      if (updates.tagline !== undefined) payload.tagline = sanitizeText(updates.tagline, 250);
      if (updates.phone !== undefined) payload.phone = sanitizePhone(updates.phone);
      if (updates.email !== undefined) payload.email = sanitizeText(updates.email, 140);
      if (updates.address !== undefined) payload.address = sanitizeText(updates.address, 300);
      if (updates.city !== undefined) payload.city = sanitizeText(updates.city, 80);
      if (updates.state !== undefined) payload.state = sanitizeText(updates.state, 80);
      if (updates.pincode !== undefined) payload.pincode = sanitizeText(updates.pincode, 20);
      if (updates.website !== undefined) {
        const safeWeb = sanitizeSafeUrl(updates.website);
        payload.website = safeWeb === "#" ? "" : safeWeb;
      }
      if (updates.academic_year !== undefined) {
        const cleanYear = sanitizeText(updates.academic_year, 30);
        payload.academic_year = cleanYear;
        payload.current_academic_year = cleanYear;
      }
      if (updates.default_pass_percentage !== undefined) {
        payload.default_pass_percentage = updates.default_pass_percentage;
        payload.attendance_threshold = updates.default_pass_percentage;
      }
      if (updates.fee_late_fine_daily !== undefined) {
        payload.fee_late_fine_daily = updates.fee_late_fine_daily;
      }
      if (updates.currency_symbol !== undefined) payload.currency_symbol = sanitizeText(updates.currency_symbol, 8);
      if (updates.receipt_prefix !== undefined) payload.receipt_prefix = sanitizeText(updates.receipt_prefix, 20);
      if (updates.invoice_prefix !== undefined) payload.invoice_prefix = sanitizeText(updates.invoice_prefix, 20);
      if (updates.terms_and_conditions !== undefined) {
        payload.terms_and_conditions = sanitizeText(updates.terms_and_conditions, 2000);
      }
      if (updates.sunday_holiday !== undefined) payload.sunday_holiday = Boolean(updates.sunday_holiday);
      if (updates.timetable_slots !== undefined) payload.timetable_slots = updates.timetable_slots;

      const instituteId = await requireInstituteId(supabase);

      const { data, error } = await supabase
        .from("institute_settings")
        .update(payload)
        .eq("institute_id", instituteId)
        .select()
        .single();

      if (error) throw error;
      invalidateQueryCache("settings:");

      return {
        data: {
          id: data.id,
          institute_id: data.institute_id,
          institute_name: data.institute_name || updates.institute_name || "Pradeep Classes",
          tagline: data.tagline || "",
          phone: data.phone || "",
          email: data.email || "",
          address: data.address || "",
          city: data.city || "",
          state: data.state || "",
          pincode: data.pincode || "",
          website: data.website || "",
          logo_url: data.logo_url || null,
          academic_year: data.academic_year || data.current_academic_year || "2026-2027",
          default_pass_percentage: Number(data.default_pass_percentage || 40),
          fee_late_fine_daily: Number(data.fee_late_fine_daily || 50),
          currency_symbol: data.currency_symbol || "₹",
          receipt_prefix: data.receipt_prefix || "REC",
          invoice_prefix: data.invoice_prefix || "INV",
          terms_and_conditions: data.terms_and_conditions || "",
          timezone: data.timezone || "Asia/Kolkata",
          created_at: data.created_at,
          updated_at: data.updated_at,
        },
      };
    } catch (err: any) {
      return { data: null, error: err.message };
    }
  },

  /**
   * Fetch WhatsApp integration configuration (never exposes raw secret token to client)
   */
  async getWhatsAppSettings(): Promise<{ data: WhatsAppSettings | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: null, error: "Database service is not configured." };
    }

    try {
      const { data, error } = await supabase
        .from("whatsapp_settings")
        .select(
          "id, institute_id, is_enabled, phone_number_id, business_account_id, has_api_token, token_last4, sender_phone_number, notify_on_present, notify_on_absent, notify_on_late, notify_on_leave, template_present, template_absent, template_late, template_leave, created_at, updated_at"
        )
        .maybeSingle();

      if (error) throw error;
      if (!data) return { data: null };

      const hasToken = Boolean(data.has_api_token);
      const formatted: WhatsAppSettings = {
        id: data.id,
        institute_id: data.institute_id,
        is_enabled: Boolean(data.is_enabled),
        phone_number_id: data.phone_number_id,
        waba_id: data.business_account_id,
        business_account_id: data.business_account_id,
        access_token: "",
        has_api_token: hasToken,
        token_last4: data.token_last4 || null,
        test_mode: !data.is_enabled || !hasToken,
        verified_number: data.sender_phone_number,
        sender_phone_number: data.sender_phone_number,
        send_present_alert: data.notify_on_present ?? true,
        notify_on_present: data.notify_on_present ?? true,
        send_absent_alert: data.notify_on_absent ?? true,
        notify_on_absent: data.notify_on_absent ?? true,
        send_late_alert: data.notify_on_late ?? true,
        notify_on_late: data.notify_on_late ?? true,
        send_leave_alert: data.notify_on_leave ?? true,
        notify_on_leave: data.notify_on_leave ?? true,
        send_fee_receipt_alert: true,
        send_exam_result_alert: true,
        template_present: data.template_present,
        template_absent: data.template_absent,
        template_late: data.template_late,
        template_leave: data.template_leave,
        created_at: data.created_at,
        updated_at: data.updated_at,
      };

      return { data: formatted };
    } catch (err: any) {
      return { data: null, error: err.message };
    }
  },

  /**
   * Update WhatsApp integration configuration and encrypt any newly entered access token server-side
   */
  async updateWhatsAppSettings(
    updates: Partial<Omit<WhatsAppSettings, "id" | "institute_id" | "created_at" | "updated_at">>
  ): Promise<{ data: WhatsAppSettings | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: null, error: "Database service is not configured." };
    }

    try {
      const { data: instRow } = await supabase
        .from("whatsapp_settings")
        .select("institute_id, has_api_token, token_last4")
        .maybeSingle();

      const targetInstituteId = await requireInstituteId(supabase, {
        explicitInstituteId: instRow?.institute_id,
      });
      let hasToken = Boolean(instRow?.has_api_token);
      let tokenLast4 = instRow?.token_last4 || null;

      const dbPayload = {
        institute_id: targetInstituteId,
        is_enabled: updates.is_enabled ?? false,
        phone_number_id: (updates.phone_number_id || "").trim() || null,
        business_account_id: (updates.business_account_id || updates.waba_id || "").trim() || null,
        sender_phone_number: (updates.sender_phone_number || updates.verified_number || "").trim() || null,
        notify_on_present: updates.notify_on_present ?? updates.send_present_alert ?? true,
        notify_on_absent: updates.notify_on_absent ?? updates.send_absent_alert ?? true,
        notify_on_late: updates.notify_on_late ?? updates.send_late_alert ?? true,
        notify_on_leave: updates.notify_on_leave ?? updates.send_leave_alert ?? true,
        updated_at: new Date().toISOString(),
      };

      const { data, error } = await supabase
        .from("whatsapp_settings")
        .upsert(dbPayload, { onConflict: "institute_id" })
        .select(
          "id, institute_id, is_enabled, phone_number_id, business_account_id, has_api_token, token_last4, sender_phone_number, notify_on_present, notify_on_absent, notify_on_late, notify_on_leave, created_at, updated_at"
        )
        .single();

      if (error) throw error;

      // Encrypt & isolate access token via server-side Edge Function when admin rotates it
      const newToken = (updates.access_token || "").trim();
      if (newToken) {
        const { data: tokenRes, error: tokenErr } = await supabase.functions.invoke(
          "save-whatsapp-token",
          {
            method: "POST",
            body: { access_token: newToken },
          }
        );
        if (tokenErr || !tokenRes?.success) {
          throw new Error(tokenErr?.message || tokenRes?.error || "Failed to encrypt and save WhatsApp access token.");
        }
        hasToken = Boolean(tokenRes.has_api_token);
        tokenLast4 = tokenRes.token_last4 || null;
      } else {
        hasToken = Boolean(data.has_api_token);
        tokenLast4 = data.token_last4 || null;
      }

      const formatted: WhatsAppSettings = {
        id: data.id,
        institute_id: data.institute_id,
        is_enabled: Boolean(data.is_enabled),
        phone_number_id: data.phone_number_id,
        waba_id: data.business_account_id,
        business_account_id: data.business_account_id,
        access_token: "",
        has_api_token: hasToken,
        token_last4: tokenLast4,
        test_mode: !data.is_enabled || !hasToken,
        verified_number: data.sender_phone_number,
        sender_phone_number: data.sender_phone_number,
        send_present_alert: data.notify_on_present,
        notify_on_present: data.notify_on_present,
        send_absent_alert: data.notify_on_absent,
        notify_on_absent: data.notify_on_absent,
        send_late_alert: data.notify_on_late,
        notify_on_late: data.notify_on_late,
        send_leave_alert: data.notify_on_leave,
        notify_on_leave: data.notify_on_leave,
        send_fee_receipt_alert: true,
        send_exam_result_alert: true,
        created_at: data.created_at,
        updated_at: data.updated_at,
      };

      return { data: formatted };
    } catch (err: any) {
      return { data: null, error: err.message };
    }
  },

  /**
   * Hydrate institute-wide governance and finance preferences (UPI ID, receipt prefix, thresholds)
   * from Supabase into localStorage so all devices share up-to-date institute rules.
   */
  async hydrateWorkspacePreferences(): Promise<void> {
    if (!isSupabaseConfigured || !supabase) return;
    try {
      const { data, error } = await supabase
        .from("institute_settings")
        .select("workspace_preferences")
        .maybeSingle();

      if (error || !data?.workspace_preferences || typeof data.workspace_preferences !== "object") {
        return;
      }

      const prefs = data.workspace_preferences as Record<string, any>;
      if (prefs.admin && typeof prefs.admin === "object") {
        saveAdminSettings(prefs.admin);
      }
      if (prefs.finance && typeof prefs.finance === "object") {
        saveFinanceSettings(prefs.finance);
      }
    } catch {
      // Non-blocking best-effort hydration
    }
  },

  /**
   * Persist institute-wide governance and finance preferences to Supabase institute_settings.
   */
  async syncWorkspacePreferences(): Promise<void> {
    if (!isSupabaseConfigured || !supabase) return;
    try {
      const payload = {
        workspace_preferences: {
          admin: getAdminSettings(),
          finance: getFinanceSettings(),
        },
        updated_at: new Date().toISOString(),
      };

      const { data: existing } = await supabase
        .from("institute_settings")
        .select("id")
        .maybeSingle();

      if (existing?.id) {
        await supabase.from("institute_settings").update(payload).eq("id", existing.id);
      }
    } catch {
      // Non-blocking sync (e.g. non-admin users keep localStorage only)
    }
  },
};
