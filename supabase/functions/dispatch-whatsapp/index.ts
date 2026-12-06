import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const DEFAULT_ALLOWED_ORIGINS = new Set([
  "https://app.pradeepclasses.in",
  "https://pradeepclasses.in",
  "http://localhost:3000",
]);

function buildCorsHeaders(req: Request): Record<string, string> {
  const configuredOrigin = (Deno.env.get("ALLOWED_ORIGIN") || "").trim();
  const reqOrigin = (req.headers.get("origin") || "").trim();
  let allowOrigin = configuredOrigin || "https://app.pradeepclasses.in";

  if (reqOrigin && (reqOrigin === configuredOrigin || DEFAULT_ALLOWED_ORIGINS.has(reqOrigin))) {
    allowOrigin = reqOrigin;
  }

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
  };
}

const AUTHORIZED_DISPATCH_ROLES = new Set([
  "super_admin",
  "owner",
  "admin",
  "accountant",
  "teacher",
]);

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method Not Allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").trim();
    const supabaseServiceKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();

    if (!supabaseUrl || !supabaseServiceKey) {
      return new Response(JSON.stringify({ error: "Server configuration incomplete" }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 1. Verify caller Bearer token before performing any service-role operations
    const authHeader = req.headers.get("authorization") || req.headers.get("Authorization") || "";
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!bearerMatch || !bearerMatch[1]) {
      return new Response(JSON.stringify({ error: "Unauthorized: Missing Bearer token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = bearerMatch[1].trim();
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized: Invalid or expired session" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2. Verify caller's institute profile & role authorization
    const { data: callerProfile, error: profileError } = await supabase
      .from("profiles")
      .select("id, role, is_active, institute_id")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (
      profileError ||
      !callerProfile ||
      callerProfile.is_active === false ||
      !AUTHORIZED_DISPATCH_ROLES.has(String(callerProfile.role || ""))
    ) {
      return new Response(
        JSON.stringify({ error: "Forbidden: Staff or admin clearance required to dispatch messages" }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // 3. Fetch institute WhatsApp settings scoped to the caller's institute
    let settingsQuery = supabase.from("whatsapp_settings").select("*");
    if (callerProfile.institute_id) {
      settingsQuery = settingsQuery.eq("institute_id", callerProfile.institute_id);
    }
    const { data: settings, error: settingsError } = await settingsQuery.limit(1).maybeSingle();

    if (settingsError || !settings) {
      return new Response(JSON.stringify({ error: "WhatsApp settings not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 4. Fetch pending messages scoped to the institute (rate-limited to 20 per invocation)
    let queueQuery = supabase
      .from("whatsapp_message_queue")
      .select("*")
      .eq("status", "pending")
      .lt("attempts", 3)
      .limit(20);

    if (callerProfile.institute_id) {
      queueQuery = queueQuery.eq("institute_id", callerProfile.institute_id);
    }

    const { data: queueItems, error: queueError } = await queueQuery;

    if (queueError) {
      return new Response(JSON.stringify({ error: "Failed to query message queue" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!queueItems || queueItems.length === 0) {
      return new Response(
        JSON.stringify({ message: "No pending messages in queue", processed: 0 }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const results = [];

    for (const item of queueItems) {
      const isConfigured =
        Boolean(settings.is_enabled) &&
        Boolean(settings.api_token) &&
        Boolean(settings.phone_number_id) &&
        /^[0-9]{6,25}$/.test(String(settings.phone_number_id));

      if (!isConfigured) {
        await supabase
          .from("whatsapp_message_queue")
          .update({
            status: "skipped_test_mode",
            sent_at: new Date().toISOString(),
            attempts: (item.attempts || 0) + 1,
            error_message: "WhatsApp Cloud API credentials not active",
          })
          .eq("id", item.id);

        results.push({ id: item.id, status: "skipped_test_mode" });
        continue;
      }

      // Live Meta WhatsApp Cloud API call (strictly parameterized numeric phone_number_id)
      try {
        const cleanPhoneId = String(settings.phone_number_id).replace(/[^0-9]/g, "");
        const metaUrl = `https://graph.facebook.com/v21.0/${cleanPhoneId}/messages`;
        const metaPayload = {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: String(item.recipient_phone || "").replace(/[^0-9]/g, ""),
          type: "text",
          text: {
            preview_url: false,
            body: String(item.message_body || "").slice(0, 4096),
          },
        };

        const res = await fetch(metaUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${settings.api_token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(metaPayload),
        });

        const metaData = await res.json();

        if (res.ok && metaData.messages?.[0]?.id) {
          const wamid = String(metaData.messages[0].id).slice(0, 180);
          await supabase
            .from("whatsapp_message_queue")
            .update({
              status: "sent",
              provider_response_id: wamid,
              sent_at: new Date().toISOString(),
              attempts: (item.attempts || 0) + 1,
              error_message: null,
            })
            .eq("id", item.id);

          results.push({ id: item.id, status: "sent", wamid });
        } else {
          const errMsg = String(metaData.error?.message || "Meta API request failed").slice(0, 300);
          const newAttempts = (item.attempts || 0) + 1;
          const newStatus = newAttempts >= (item.max_attempts || 3) ? "failed" : "pending";

          await supabase
            .from("whatsapp_message_queue")
            .update({
              status: newStatus,
              attempts: newAttempts,
              error_message: errMsg,
            })
            .eq("id", item.id);

          results.push({ id: item.id, status: newStatus, error: errMsg });
        }
      } catch (err: any) {
        const newAttempts = (item.attempts || 0) + 1;
        await supabase
          .from("whatsapp_message_queue")
          .update({
            status: newAttempts >= 3 ? "failed" : "pending",
            attempts: newAttempts,
            error_message: String(err?.message || "Network error").slice(0, 300),
          })
          .eq("id", item.id);

        results.push({ id: item.id, status: "error" });
      }
    }

    return new Response(JSON.stringify({ processed: results.length, results }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch {
    return new Response(JSON.stringify({ error: "Internal dispatch error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
