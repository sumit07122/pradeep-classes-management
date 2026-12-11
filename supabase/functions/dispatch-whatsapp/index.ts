import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { buildCorsHeaders, rejectUntrustedOrigin } from "../_shared/cors.ts";
import {
  decryptStoredTokenWithFallback,
  encryptTokenV2,
  type SecretCandidate,
} from "../_shared/whatsappCrypto.ts";

const AUTHORIZED_DISPATCH_ROLES = new Set([
  "owner",
  "admin",
  "accountant",
  "teacher",
]);

Deno.serve(async (req: Request) => {
  const originReject = rejectUntrustedOrigin(req, "POST, OPTIONS");
  if (originReject) return originReject;

  const corsHeaders = buildCorsHeaders(req, "POST, OPTIONS");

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
    const dedicatedEncryptionSecret = (Deno.env.get("WHATSAPP_TOKEN_ENCRYPTION_KEY") ?? "").trim();
    const previousEncryptionSecret = (Deno.env.get("PREVIOUS_WHATSAPP_TOKEN_ENCRYPTION_KEY") ?? "").trim();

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

    // 2. Verify caller's institute profile, role authorization, AND non-null tenant assignment (fail closed)
    const { data: callerProfile, error: profileError } = await supabase
      .from("profiles")
      .select("id, role, is_active, institute_id")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (
      profileError ||
      !callerProfile ||
      callerProfile.is_active === false ||
      !callerProfile.institute_id ||
      !AUTHORIZED_DISPATCH_ROLES.has(String(callerProfile.role || ""))
    ) {
      return new Response(
        JSON.stringify({ error: "Forbidden: Institute staff clearance required to dispatch messages" }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const instituteId = callerProfile.institute_id;

    // 3. Fetch institute WhatsApp settings & encrypted token strictly scoped to caller's institute
    const [{ data: settings, error: settingsError }, { data: secretRow }] = await Promise.all([
      supabase
        .from("whatsapp_settings")
        .select("*")
        .eq("institute_id", instituteId)
        .limit(1)
        .maybeSingle(),
      supabase
        .from("whatsapp_secrets")
        .select("encrypted_api_token")
        .eq("institute_id", instituteId)
        .maybeSingle(),
    ]);

    if (settingsError || !settings) {
      return new Response(JSON.stringify({ error: "WhatsApp settings not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Resolve API token: ALWAYS prioritize per-institute encrypted token to prevent cross-tenant credential bleed;
    // fall back to global WHATSAPP_ACCESS_TOKEN only when no per-institute token exists.
    let apiToken: string | null = null;
    if (secretRow?.encrypted_api_token) {
      const candidates: SecretCandidate[] = [
        ...(dedicatedEncryptionSecret ? [{ secret: dedicatedEncryptionSecret, label: "current" }] : []),
        ...(previousEncryptionSecret ? [{ secret: previousEncryptionSecret, label: "previous" }] : []),
        { secret: supabaseServiceKey, label: "legacy_service_key" },
      ];
      const decrypted = await decryptStoredTokenWithFallback(
        secretRow.encrypted_api_token,
        candidates
      );
      apiToken = decrypted.token;

      // Opportunistically upgrade legacy/v1 ciphertext to AES-256-GCM v2 ONLY when dedicated key is configured
      if (apiToken && decrypted.needsRotation && dedicatedEncryptionSecret.length >= 16) {
        const nowIso = new Date().toISOString();
        const upgraded = await encryptTokenV2(apiToken, dedicatedEncryptionSecret);
        await supabase
          .from("whatsapp_secrets")
          .update({
            encrypted_api_token: upgraded,
            token_last4: apiToken.slice(-4),
            key_version: "v2",
            rotated_at: nowIso,
            updated_at: nowIso,
          })
          .eq("institute_id", instituteId);

        await supabase
          .from("whatsapp_settings")
          .update({
            encryption_status: "encrypted_v2",
            updated_at: nowIso,
          })
          .eq("institute_id", instituteId);
      }
    }
    if (!apiToken) {
      apiToken = (Deno.env.get("WHATSAPP_ACCESS_TOKEN") || "").trim() || null;
    }

    // 4. Atomically claim pending, due messages strictly scoped to caller's institute
    const { data: claimedItems, error: claimError } = await supabase.rpc(
      "claim_pending_whatsapp_messages",
      {
        p_institute_id: instituteId,
        p_limit: 20,
      }
    );

    let queueItems = claimedItems as any[] | null;
    if (claimError) {
      // Safe fallback if migration 0044 has not yet been pushed
      const fallbackRes = await supabase
        .from("whatsapp_message_queue")
        .select("*")
        .eq("institute_id", instituteId)
        .eq("status", "pending")
        .or(`scheduled_for.is.null,scheduled_for.lte.${new Date().toISOString()}`)
        .order("created_at", { ascending: true })
        .limit(20);
      if (fallbackRes.error) {
        return new Response(JSON.stringify({ error: "Failed to query message queue" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      queueItems = fallbackRes.data;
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
        Boolean(apiToken) &&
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
          .eq("id", item.id)
          .eq("institute_id", instituteId);

        results.push({ id: item.id, status: "skipped_test_mode" });
        continue;
      }

      const abortController = new AbortController();
      const timeoutId = setTimeout(() => abortController.abort(), 15_000);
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
            Authorization: `Bearer ${apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(metaPayload),
          signal: abortController.signal,
        });

        const metaData = await res.json().catch(() => ({}));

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
            .eq("id", item.id)
            .eq("institute_id", instituteId);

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
            .eq("id", item.id)
            .eq("institute_id", instituteId);

          results.push({ id: item.id, status: newStatus, error: errMsg });
        }
      } catch (err: any) {
        const newAttempts = (item.attempts || 0) + 1;
        const maxAttempts = item.max_attempts || 3;
        await supabase
          .from("whatsapp_message_queue")
          .update({
            status: newAttempts >= maxAttempts ? "failed" : "pending",
            attempts: newAttempts,
            error_message: String(err?.message || "Network error").slice(0, 300),
          })
          .eq("id", item.id)
          .eq("institute_id", instituteId);

        results.push({ id: item.id, status: "error" });
      } finally {
        clearTimeout(timeoutId);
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
