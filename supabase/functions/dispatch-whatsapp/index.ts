import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const DEFAULT_ALLOWED_ORIGINS = new Set([
  "https://app.pradeepclasses.in",
  "https://pradeepclasses.in",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const ALLOWED_ORIGIN_PATTERNS = [
  /^https:\/\/[a-z0-9-]+\.pradeepclasses\.in$/i,
  /^https:\/\/ais-(dev|pre)-[a-z0-9-]+\.asia-east1\.run\.app$/i,
  /^https:\/\/[a-z0-9-]+\.vercel\.app$/i,
];

function isTrustedOrigin(origin: string, configuredOrigins: string[]): boolean {
  if (!origin) return false;
  if (configuredOrigins.includes(origin)) return true;
  if (DEFAULT_ALLOWED_ORIGINS.has(origin)) return true;
  return ALLOWED_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin));
}

function buildCorsHeaders(req: Request): Record<string, string> {
  const configuredOrigins = (Deno.env.get("ALLOWED_ORIGIN") || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  const reqOrigin = (req.headers.get("origin") || "").trim();
  const allowOrigin = isTrustedOrigin(reqOrigin, configuredOrigins)
    ? reqOrigin
    : configuredOrigins[0] || "https://app.pradeepclasses.in";

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
  };
}

const AUTHORIZED_DISPATCH_ROLES = new Set([
  "owner",
  "admin",
  "accountant",
  "teacher",
]);

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function deriveEncryptionKey(secretMaterial: string, usage: KeyUsage): Promise<CryptoKey> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secretMaterial));
  return crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, [usage]);
}

async function encryptToken(plaintext: string, secretMaterial: string): Promise<string> {
  const key = await deriveEncryptionKey(secretMaterial, "encrypt");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  return `aesgcm:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuffer))}`;
}

async function decryptStoredToken(stored: string, secretMaterial: string): Promise<string | null> {
  if (!stored) return null;
  if (stored.startsWith("legacy:")) {
    return stored.slice("legacy:".length).trim() || null;
  }
  if (!stored.startsWith("aesgcm:")) {
    return null;
  }
  const parts = stored.split(":");
  if (parts.length !== 3) return null;
  const iv = base64ToBytes(parts[1]);
  const ciphertext = base64ToBytes(parts[2]);
  const key = await deriveEncryptionKey(secretMaterial, "decrypt");
  const plainBuffer = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return new TextDecoder().decode(plainBuffer).trim() || null;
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

    // Resolve API token: prefer explicit Edge secret env var, fallback to decrypted per-institute encrypted token
    let apiToken = (Deno.env.get("WHATSAPP_ACCESS_TOKEN") || "").trim() || null;
    if (!apiToken && secretRow?.encrypted_api_token) {
      apiToken = await decryptStoredToken(secretRow.encrypted_api_token, encryptionSecret);
      // Opportunistically upgrade any legacy-migrated entry to AES-256-GCM at rest
      if (apiToken && secretRow.encrypted_api_token.startsWith("legacy:")) {
        const upgraded = await encryptToken(apiToken, encryptionSecret);
        await supabase
          .from("whatsapp_secrets")
          .update({ encrypted_api_token: upgraded, updated_at: new Date().toISOString() })
          .eq("institute_id", instituteId);
      }
    }

    // 4. Fetch pending messages strictly scoped to caller's institute (rate-limited to 20 per invocation)
    const { data: queueItems, error: queueError } = await supabase
      .from("whatsapp_message_queue")
      .select("*")
      .eq("institute_id", instituteId)
      .eq("status", "pending")
      .limit(20);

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
