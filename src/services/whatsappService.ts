import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { getLocalIsoDate } from "../utils/dateHelpers";
import { requireInstituteId } from "../utils/tenantContext";
import type { WhatsAppSettings, WhatsAppMessageQueueItem } from "../types";
import { settingsService } from "./settingsService";

function normalizeWhatsAppPhone(raw?: string | null): string | null {
  const digits = (raw || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export const whatsappService = {
  /**
   * Fetch WhatsApp integration credentials & settings
   */
  async getSettings(): Promise<{ data: WhatsAppSettings | null; error?: string }> {
    return settingsService.getWhatsAppSettings();
  },

  /**
   * Update WhatsApp settings
   */
  async updateSettings(
    settings: Partial<WhatsAppSettings>
  ): Promise<{ data: WhatsAppSettings | null; error?: string }> {
    return settingsService.updateWhatsAppSettings(settings);
  },

  /**
   * Build direct WhatsApp Web/App deep link (https://wa.me/...) for 1-click manual fallback
   */
  buildDirectWhatsAppUrl(phone?: string | null, message?: string): string | null {
    const normalized = normalizeWhatsAppPhone(phone);
    if (!normalized) return null;
    const textParam = message ? `?text=${encodeURIComponent(message)}` : "";
    return `https://wa.me/${normalized}${textParam}`;
  },

  /**
   * Fetch recent queued, sent, and pending notifications
   */
  async getMessageQueue(limit = 50): Promise<{ data: WhatsAppMessageQueueItem[]; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { data: [] };

    try {
      const instituteId = await requireInstituteId(supabase);
      const { data, error } = await supabase
        .from("whatsapp_message_queue")
        .select(`
          id, institute_id, student_id, recipient_phone, recipient_name,
          event_type, template_name, message_body, status, attempts,
          max_attempts, provider_response_id, error_message, created_at, sent_at
        `)
        .eq("institute_id", instituteId)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) throw error;

      const items: WhatsAppMessageQueueItem[] = (data || []).map((row: any) => ({
        id: row.id,
        institute_id: row.institute_id,
        student_id: row.student_id,
        student_name: row.recipient_name || "Student",
        phone_number: row.recipient_phone,
        message_type: row.event_type,
        message_body: row.message_body,
        status: row.status as any,
        attempts: row.attempts,
        max_attempts: row.max_attempts,
        error_message: row.error_message,
        created_at: row.created_at,
        processed_at: row.sent_at,
      }));

      return { data: items };
    } catch (err: any) {
      return { data: [], error: err.message || "Failed to load notification queue" };
    }
  },

  /**
   * Manually trigger immediate dispatch of pending messages in the queue
   */
  async dispatchQueue(): Promise<{ processed: number; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { processed: 0, error: "Database not configured" };
    }

    try {
      const { data, error } = await supabase.functions.invoke("dispatch-whatsapp", {
        method: "POST",
      });

      if (error) throw error;
      if (data?.error) {
        return { processed: data?.processed ?? 0, error: String(data.error) };
      }
      return { processed: data?.processed ?? 0 };
    } catch (err: any) {
      return { processed: 0, error: err.message || "Dispatch trigger failed" };
    }
  },

  /**
   * Reset failed notification for retry
   */
  async retryMessage(id: string): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { success: false, error: "Database not configured" };

    try {
      const instituteId = await requireInstituteId(supabase);
      const { error } = await supabase
        .from("whatsapp_message_queue")
        .update({
          status: "pending",
          attempts: 0,
          error_message: null,
        })
        .eq("id", id)
        .eq("institute_id", instituteId);

      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Retry failed" };
    }
  },

  /**
   * Create a new manual WhatsApp dispatch
   */
  async createQueueItem(params: {
    recipient_phone: string;
    recipient_name?: string;
    message_body: string;
    event_type?: string;
    student_id?: string;
  }): Promise<{ success: boolean; data?: any; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database not configured" };
    }

    try {
      const cleanPhone = params.recipient_phone.replace(/\D/g, "");
      if (cleanPhone.length < 10) {
        return { success: false, error: "Recipient phone number must have at least 10 digits." };
      }
      if (!params.message_body || !params.message_body.trim()) {
        return { success: false, error: "Message body cannot be empty." };
      }

      const instituteId = await requireInstituteId(supabase);
      const { data, error } = await supabase
        .from("whatsapp_message_queue")
        .insert({
          institute_id: instituteId,
          student_id: params.student_id || null,
          recipient_phone: cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone,
          recipient_name: params.recipient_name?.trim() || "Recipient",
          event_type: params.event_type || "announcement",
          template_name: "custom_message",
          message_body: params.message_body.trim(),
          status: "pending",
          attempts: 0,
          max_attempts: 3,
        })
        .select()
        .single();

      if (error) throw error;
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to create WhatsApp dispatch." };
    }
  },

  /**
   * Update an existing WhatsApp dispatch in queue
   */
  async updateQueueItem(
    id: string,
    params: {
      recipient_phone?: string;
      recipient_name?: string;
      message_body?: string;
      status?: "pending" | "sent" | "failed" | "skipped_test_mode";
    }
  ): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database not configured" };
    }

    try {
      const instituteId = await requireInstituteId(supabase);
      const updateData: any = {};
      if (params.recipient_phone !== undefined) {
        const normalized = normalizeWhatsAppPhone(params.recipient_phone);
        if (!normalized) {
          return { success: false, error: "Recipient phone number must have at least 10 digits." };
        }
        updateData.recipient_phone = normalized;
      }
      if (params.recipient_name !== undefined) {
        updateData.recipient_name = params.recipient_name.trim();
      }
      if (params.message_body !== undefined) {
        if (!params.message_body.trim()) {
          return { success: false, error: "Message body cannot be empty." };
        }
        updateData.message_body = params.message_body.trim();
      }
      if (params.status) {
        updateData.status = params.status;
      }

      const { error } = await supabase
        .from("whatsapp_message_queue")
        .update(updateData)
        .eq("id", id)
        .eq("institute_id", instituteId);

      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to update WhatsApp dispatch." };
    }
  },

  /**
   * Clear ALL messages from the WhatsApp queue (pending, failed, skipped, sent)
   */
  async clearPendingQueue(): Promise<{ success: boolean; cleared: number; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, cleared: 0, error: "Database not configured" };
    }
    try {
      const instituteId = await requireInstituteId(supabase);
      const { count } = await supabase
        .from("whatsapp_message_queue")
        .select("*", { count: "exact", head: true })
        .eq("institute_id", instituteId);

      const { error } = await supabase
        .from("whatsapp_message_queue")
        .delete()
        .eq("institute_id", instituteId);

      if (error) throw error;
      return { success: true, cleared: count ?? 0 };
    } catch (err: any) {
      return { success: false, cleared: 0, error: err.message || "Failed to clear queue." };
    }
  },

  /**
   * Permanently remove a dispatch from the WhatsApp queue
   */
  async deleteQueueItem(id: string): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database not configured" };
    }

    try {
      const instituteId = await requireInstituteId(supabase);
      const { error } = await supabase
        .from("whatsapp_message_queue")
        .delete()
        .eq("id", id)
        .eq("institute_id", instituteId);

      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to delete dispatch." };
    }
  },

  /**
   * Check if a duplicate notification was already queued/sent today
   */
  async checkDuplicateNotification(
    studentId: string,
    eventType: string,
    referenceId?: string
  ): Promise<boolean> {
    if (!isSupabaseConfigured || !supabase) return false;
    try {
      const instituteId = await requireInstituteId(supabase);
      const today = getLocalIsoDate();
      let query = supabase
        .from("whatsapp_message_queue")
        .select("id")
        .eq("institute_id", instituteId)
        .eq("student_id", studentId)
        .eq("event_type", eventType)
        .gte("created_at", `${today}T00:00:00+05:30`);

      if (referenceId) {
        query = query.eq("reference_id", referenceId);
      }

      const { data } = await query.limit(1);
      return Boolean(data && data.length > 0);
    } catch {
      return false;
    }
  },

  /**
   * Queue bulk absent notifications
   */
  async sendBulkAbsentAlerts(
    items: {
      student_id: string;
      student_name: string;
      batch_name: string;
      date: string;
      recipient_phone?: string;
      recipient_name?: string;
      recipient_type?: string;
      reference_id?: string;
      message_body: string;
      initiated_by?: string;
    }[]
  ): Promise<{ queuedCount: number; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { queuedCount: 0, error: "Database not configured" };

    try {
      const { data: settings } = await this.getSettings();
      const isLive = Boolean(settings?.is_enabled && settings?.phone_number_id && settings?.has_api_token);
      const queueStatus = isLive ? "pending" : "skipped_test_mode";

      const instituteId = await requireInstituteId(supabase, {
        explicitInstituteId: settings?.institute_id,
      });

      const validRows: any[] = [];
      for (const item of items) {
        const normalizedPhone = normalizeWhatsAppPhone(item.recipient_phone);
        if (!normalizedPhone) continue;
        validRows.push({
          institute_id: instituteId,
          student_id: item.student_id,
          recipient_phone: normalizedPhone,
          recipient_name: item.recipient_name?.trim() || item.student_name,
          event_type: "attendance_absent",
          template_name: "attendance_absent",
          message_body: item.message_body,
          parameters: {
            student_name: item.student_name,
            batch_name: item.batch_name,
            date: item.date,
            recipient_type: item.recipient_type || "parent",
            initiated_by: item.initiated_by,
          },
          status: queueStatus,
          attempts: 0,
          max_attempts: 3,
          error_message: isLive ? null : "Simulated in test mode (WhatsApp credentials not set).",
          reference_id: item.reference_id || null,
        });
      }

      if (validRows.length === 0) {
        return { queuedCount: 0, error: "None of the selected recipients have a valid 10-digit phone number." };
      }

      const { data, error } = await supabase.from("whatsapp_message_queue").insert(validRows).select("id");
      if (error) throw error;

      return { queuedCount: data?.length || 0 };
    } catch (err: any) {
      return { queuedCount: 0, error: err.message || "Failed to queue absent alerts" };
    }
  },

  /**
   * Queue bulk fee reminders
   */
  async sendBulkFeeReminders(
    items: {
      student_id: string;
      student_name: string;
      amount_due: number;
      fee_title: string;
      recipient_phone?: string;
      recipient_name?: string;
      recipient_type?: string;
      reference_id?: string;
      message_body: string;
      initiated_by?: string;
    }[]
  ): Promise<{ queuedCount: number; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { queuedCount: 0, error: "Database not configured" };

    try {
      const { data: settings } = await this.getSettings();
      const isLive = Boolean(settings?.is_enabled && settings?.phone_number_id && settings?.has_api_token);
      const queueStatus = isLive ? "pending" : "skipped_test_mode";

      // Filter out any target whose amount_due is <= 0
      const eligible = items.filter((i) => i.amount_due > 0);
      if (eligible.length === 0) {
        return { queuedCount: 0, error: "No eligible invoices with positive balance due found." };
      }

      const instituteId = await requireInstituteId(supabase, {
        explicitInstituteId: settings?.institute_id,
      });

      const validRows: any[] = [];
      for (const item of eligible) {
        const normalizedPhone = normalizeWhatsAppPhone(item.recipient_phone);
        if (!normalizedPhone) continue;
        validRows.push({
          institute_id: instituteId,
          student_id: item.student_id,
          recipient_phone: normalizedPhone,
          recipient_name: item.recipient_name?.trim() || item.student_name,
          event_type: "fee_due_reminder",
          template_name: "fee_due_reminder",
          message_body: item.message_body,
          parameters: {
            student_name: item.student_name,
            amount_due: item.amount_due,
            fee_title: item.fee_title,
            recipient_type: item.recipient_type || "parent",
            initiated_by: item.initiated_by,
          },
          status: queueStatus,
          attempts: 0,
          max_attempts: 3,
          error_message: isLive ? null : "Simulated in test mode (WhatsApp credentials not set).",
          reference_id: item.reference_id || null,
        });
      }

      if (validRows.length === 0) {
        return { queuedCount: 0, error: "None of the selected students have a valid 10-digit phone number." };
      }

      const { data, error } = await supabase.from("whatsapp_message_queue").insert(validRows).select("id");
      if (error) throw error;

      return { queuedCount: data?.length || 0 };
    } catch (err: any) {
      return { queuedCount: 0, error: err.message || "Failed to queue fee reminders" };
    }
  },
};
