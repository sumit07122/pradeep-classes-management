import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

import { constantTimeEqual } from "../_shared/cors.ts";

const ALLOWED_WEBHOOK_STATUSES = new Set(["sent", "delivered", "read", "failed"]);
const STATUS_RANK: Record<string, number> = {
  pending: 0,
  processing: 0,
  sent: 1,
  delivered: 2,
  read: 3,
  failed: 4,
};

async function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string
): Promise<boolean> {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const providedHex = signatureHeader.slice("sha256=".length).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) {
    return false;
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuffer = await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody));
  const expectedHex = Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return constantTimeEqual(expectedHex, providedHex);
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);

  // 1. Meta Webhook Verification Handshake (GET) — Fail closed if WHATSAPP_VERIFY_TOKEN is unset
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge") || "";

    const expectedToken = (Deno.env.get("WHATSAPP_VERIFY_TOKEN") || "").trim();
    if (!expectedToken) {
      return new Response("Webhook verify token not configured", { status: 503 });
    }

    if (mode === "subscribe" && token && constantTimeEqual(token, expectedToken)) {
      return new Response(challenge.replace(/[<>]/g, ""), {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }
    return new Response("Forbidden: Invalid verify token", { status: 403 });
  }

  // 2. Meta Webhook Status Updates (POST)
  if (req.method === "POST") {
    try {
      const contentLen = Number(req.headers.get("content-length") || "0");
      if (Number.isFinite(contentLen) && contentLen > 262_144) {
        return new Response(JSON.stringify({ error: "Payload too large" }), {
          status: 413,
          headers: { "Content-Type": "application/json" },
        });
      }

      const rawBody = await req.text();
      if (new TextEncoder().encode(rawBody).length > 262_144) {
        return new Response(JSON.stringify({ error: "Payload too large" }), {
          status: 413,
          headers: { "Content-Type": "application/json" },
        });
      }

      const appSecret = (Deno.env.get("WHATSAPP_APP_SECRET") || "").trim();

      if (!appSecret) {
        return new Response(JSON.stringify({ error: "Webhook app secret not configured" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        });
      }

      const sigHeader = req.headers.get("x-hub-signature-256");
      const isValid = await verifyMetaSignature(rawBody, sigHeader, appSecret);
      if (!isValid) {
        return new Response(JSON.stringify({ error: "Invalid webhook signature" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }

      const body = JSON.parse(rawBody);
      const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").trim();
      const supabaseServiceKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
      if (!supabaseUrl || !supabaseServiceKey) {
        return new Response(JSON.stringify({ error: "Server configuration incomplete" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        });
      }

      const supabase = createClient(supabaseUrl, supabaseServiceKey);

      const entries = Array.isArray(body?.entry) ? body.entry.slice(0, 25) : [];
      for (const entry of entries) {
        const changes = Array.isArray(entry?.changes) ? entry.changes.slice(0, 25) : [];
        for (const change of changes) {
          const statuses = Array.isArray(change?.value?.statuses)
            ? change.value.statuses.slice(0, 50)
            : [];
          for (const statusObj of statuses) {
            const wamid = typeof statusObj?.id === "string" ? statusObj.id.trim() : "";
            const newStatus = typeof statusObj?.status === "string" ? statusObj.status.trim() : "";

            if (
              wamid &&
              wamid.length <= 180 &&
              /^[a-zA-Z0-9._:=-]+$/.test(wamid) &&
              ALLOWED_WEBHOOK_STATUSES.has(newStatus)
            ) {
              // Enforce monotonic progression: never regress 'read' -> 'delivered' or 'sent'
              const { data: existing } = await supabase
                .from("whatsapp_message_queue")
                .select("id, status")
                .eq("provider_response_id", wamid)
                .maybeSingle();

              const currentRank = STATUS_RANK[String(existing?.status || "pending")] ?? 0;
              const nextRank = STATUS_RANK[newStatus] ?? 0;
              if (existing && nextRank < currentRank) {
                continue;
              }

              const { error: updateError } = await supabase
                .from("whatsapp_message_queue")
                .update({
                  status: newStatus,
                  error_message: statusObj.errors
                    ? JSON.stringify(statusObj.errors).slice(0, 500)
                    : null,
                })
                .eq("provider_response_id", wamid);

              if (updateError) {
                console.error("whatsapp-webhook DB update error:", updateError.message);
              }
            }
          }
        }
      }

      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    } catch {
      return new Response(JSON.stringify({ error: "Invalid webhook payload" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  return new Response("Method Not Allowed", { status: 405 });
});
