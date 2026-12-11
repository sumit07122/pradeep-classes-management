import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { buildCorsHeaders, readJsonBodyWithLimit, rejectUntrustedOrigin } from "../_shared/cors.ts";
import {
  decryptStoredTokenWithFallback,
  encryptTokenV2,
  type SecretCandidate,
} from "../_shared/whatsappCrypto.ts";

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

    const authHeader = req.headers.get("authorization") || req.headers.get("Authorization") || "";
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!bearerMatch || !bearerMatch[1]) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const { data: authData, error: authError } = await supabase.auth.getUser(bearerMatch[1].trim());
    if (authError || !authData?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id, role, is_active, institute_id")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (
      profileError ||
      !profile ||
      profile.is_active === false ||
      !profile.institute_id ||
      !["owner", "admin"].includes(String(profile.role || ""))
    ) {
      return new Response(JSON.stringify({ error: "Forbidden: Owner or admin clearance required" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const parsed = await readJsonBodyWithLimit(req, 8_192);
    if (!parsed.ok) {
      return new Response(JSON.stringify({ error: parsed.error }), {
        status: parsed.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const body = parsed.data;
    const clearToken = Boolean(body?.clear);
    const action = typeof body?.action === "string" ? body.action.trim().toLowerCase() : "save";
    const nowIso = new Date().toISOString();

    if (clearToken || action === "clear") {
      const { error: delErr } = await supabase
        .from("whatsapp_secrets")
        .delete()
        .eq("institute_id", profile.institute_id);
      const { error: updErr } = await supabase
        .from("whatsapp_settings")
        .update({
          has_api_token: false,
          token_last4: null,
          encryption_status: "unconfigured",
          updated_at: nowIso,
        })
        .eq("institute_id", profile.institute_id);

      if (delErr || updErr) {
        return new Response(
          JSON.stringify({ error: "Failed to clear WhatsApp token configuration" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          has_api_token: false,
          token_last4: null,
          encryption_status: "unconfigured",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Require dedicated WHATSAPP_TOKEN_ENCRYPTION_KEY for encrypting or rotating tokens at rest
    if (!dedicatedEncryptionSecret || dedicatedEncryptionSecret.length < 16) {
      return new Response(
        JSON.stringify({
          error:
            "WHATSAPP_TOKEN_ENCRYPTION_KEY Edge secret (minimum 16 characters) must be configured before encrypting or rotating WhatsApp tokens.",
        }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (action === "rotate" || action === "migrate_legacy") {
      const { data: existingSecret, error: fetchErr } = await supabase
        .from("whatsapp_secrets")
        .select("encrypted_api_token, token_last4, key_version")
        .eq("institute_id", profile.institute_id)
        .maybeSingle();

      if (fetchErr || !existingSecret?.encrypted_api_token) {
        return new Response(
          JSON.stringify({ error: "No stored WhatsApp token found to rotate for this institute." }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const candidates: SecretCandidate[] = [
        { secret: dedicatedEncryptionSecret, label: "current" },
        ...(previousEncryptionSecret ? [{ secret: previousEncryptionSecret, label: "previous" }] : []),
        { secret: supabaseServiceKey, label: "legacy_service_key" },
      ];

      const decrypted = await decryptStoredTokenWithFallback(
        existingSecret.encrypted_api_token,
        candidates
      );

      if (!decrypted.token) {
        return new Response(
          JSON.stringify({
            error:
              "Stored token could not be decrypted with current or previous encryption keys. Paste a fresh Meta access token to re-encrypt.",
          }),
          { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const rotatedCiphertext = await encryptTokenV2(decrypted.token, dedicatedEncryptionSecret);
      const last4 = decrypted.token.slice(-4);

      const { error: rotateErr } = await supabase
        .from("whatsapp_secrets")
        .update({
          encrypted_api_token: rotatedCiphertext,
          token_last4: last4,
          key_version: "v2",
          rotated_at: nowIso,
          updated_at: nowIso,
          updated_by: authData.user.id,
        })
        .eq("institute_id", profile.institute_id);

      if (rotateErr) {
        return new Response(JSON.stringify({ error: "Failed to persist rotated token." }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      await supabase
        .from("whatsapp_settings")
        .update({
          has_api_token: true,
          token_last4: last4,
          encryption_status: "encrypted_v2",
          updated_at: nowIso,
        })
        .eq("institute_id", profile.institute_id);

      await supabase.from("audit_logs").insert({
        actor_id: authData.user.id,
        action: "WHATSAPP_TOKEN_ROTATED",
        table_name: "whatsapp_secrets",
        record_id: profile.institute_id,
        after_data: {
          previous_format: decrypted.detectedFormat,
          new_key_version: "v2",
          token_last4: last4,
        },
        institute_id: profile.institute_id,
      });

      return new Response(
        JSON.stringify({
          success: true,
          rotated: true,
          previous_format: decrypted.detectedFormat,
          key_version: "v2",
          has_api_token: true,
          token_last4: last4,
          encryption_status: "encrypted_v2",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const rawToken = typeof body?.access_token === "string" ? body.access_token.trim() : "";
    if (!rawToken || rawToken.length < 16 || rawToken.length > 1024) {
      return new Response(JSON.stringify({ error: "Invalid WhatsApp access token format" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const encrypted = await encryptTokenV2(rawToken, dedicatedEncryptionSecret);
    const last4 = rawToken.slice(-4);

    const { error: secretErr } = await supabase.from("whatsapp_secrets").upsert(
      {
        institute_id: profile.institute_id,
        encrypted_api_token: encrypted,
        token_last4: last4,
        key_version: "v2",
        rotated_at: nowIso,
        updated_at: nowIso,
        updated_by: authData.user.id,
      },
      { onConflict: "institute_id" }
    );

    if (secretErr) {
      return new Response(JSON.stringify({ error: "Failed to store encrypted token" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { error: settingsUpdateErr } = await supabase
      .from("whatsapp_settings")
      .update({
        has_api_token: true,
        token_last4: last4,
        encryption_status: "encrypted_v2",
        updated_at: nowIso,
      })
      .eq("institute_id", profile.institute_id);

    if (settingsUpdateErr) {
      return new Response(JSON.stringify({ error: "Failed to sync WhatsApp settings metadata" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await supabase.from("audit_logs").insert({
      actor_id: authData.user.id,
      action: "WHATSAPP_TOKEN_UPDATED",
      table_name: "whatsapp_secrets",
      record_id: profile.institute_id,
      after_data: {
        key_version: "v2",
        token_last4: last4,
      },
      institute_id: profile.institute_id,
    });

    return new Response(
      JSON.stringify({
        success: true,
        has_api_token: true,
        token_last4: last4,
        key_version: "v2",
        encryption_status: "encrypted_v2",
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch {
    return new Response(JSON.stringify({ error: "Failed to update WhatsApp token" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
