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

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function deriveEncryptionKey(secretMaterial: string): Promise<CryptoKey> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secretMaterial));
  return crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, ["encrypt"]);
}

async function encryptToken(plaintext: string, secretMaterial: string): Promise<string> {
  const key = await deriveEncryptionKey(secretMaterial);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  return `aesgcm:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuffer))}`;
}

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
    const encryptionSecret = (Deno.env.get("WHATSAPP_TOKEN_ENCRYPTION_KEY") || supabaseServiceKey).trim();

    if (!supabaseUrl || !supabaseServiceKey || !encryptionSecret) {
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

    const body = await req.json().catch(() => null);
    const rawToken = typeof body?.access_token === "string" ? body.access_token.trim() : "";
    const clearToken = Boolean(body?.clear);

    if (clearToken) {
      await supabase.from("whatsapp_secrets").delete().eq("institute_id", profile.institute_id);
      await supabase
        .from("whatsapp_settings")
        .update({ has_api_token: false, token_last4: null, updated_at: new Date().toISOString() })
        .eq("institute_id", profile.institute_id);

      return new Response(
        JSON.stringify({ success: true, has_api_token: false, token_last4: null }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!rawToken || rawToken.length < 16 || rawToken.length > 1024) {
      return new Response(JSON.stringify({ error: "Invalid WhatsApp access token format" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const encrypted = await encryptToken(rawToken, encryptionSecret);
    const last4 = rawToken.slice(-4);

    const { error: secretErr } = await supabase.from("whatsapp_secrets").upsert(
      {
        institute_id: profile.institute_id,
        encrypted_api_token: encrypted,
        token_last4: last4,
        updated_at: new Date().toISOString(),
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

    await supabase
      .from("whatsapp_settings")
      .update({
        has_api_token: true,
        token_last4: last4,
        updated_at: new Date().toISOString(),
      })
      .eq("institute_id", profile.institute_id);

    return new Response(
      JSON.stringify({ success: true, has_api_token: true, token_last4: last4 }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch {
    return new Response(JSON.stringify({ error: "Failed to update WhatsApp token" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
