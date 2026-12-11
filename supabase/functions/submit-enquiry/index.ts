import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  buildCorsHeaders,
  getTrustedClientIp,
  readJsonBodyWithLimit,
  rejectUntrustedOrigin,
} from "../_shared/cors.ts";

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== "string") return "";
  return val.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, maxLen);
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

async function resolvePublicInstituteId(
  supabase: ReturnType<typeof createClient>,
  slug?: string | null
): Promise<string | null> {
  const configuredId = (Deno.env.get("PUBLIC_INSTITUTE_ID") ?? "").trim();
  if (configuredId && isUuid(configuredId) && !slug) {
    return configuredId;
  }

  try {
    const { data: rpcId } = await supabase.rpc("resolve_public_institute_id", {
      p_slug: slug || null,
    });
    if (typeof rpcId === "string" && isUuid(rpcId)) {
      return rpcId;
    }
  } catch {
    // Fallback to direct institutes query
  }

  let query = supabase.from("institutes").select("id");
  if (slug) {
    query = query.eq("slug", slug);
  }
  const { data } = await query.order("created_at", { ascending: true }).limit(1).maybeSingle();
  return data?.id || (configuredId && isUuid(configuredId) ? configuredId : null);
}

Deno.serve(async (req: Request) => {
  const originReject = rejectUntrustedOrigin(req, "POST, OPTIONS", "https://pradeepclasses.in");
  if (originReject) return originReject;

  const corsHeaders = buildCorsHeaders(req, "POST, OPTIONS", "https://pradeepclasses.in");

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
      return new Response(JSON.stringify({ error: "Enquiry service unavailable" }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const parsed = await readJsonBodyWithLimit(req, 16_384);
    if (!parsed.ok) {
      return new Response(JSON.stringify({ error: parsed.error }), {
        status: parsed.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const body = parsed.data;

    // Silent honeypot drop for automated spam bots
    if (
      (typeof body?.website === "string" && body.website.trim().length > 0) ||
      (typeof body?.honeypot === "string" && body.honeypot.trim().length > 0)
    ) {
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const studentName = cleanText(body?.student_name ?? body?.name, 120);
    const parentName = cleanText(body?.parent_name, 120);
    const rawPhone = cleanText(body?.phone, 24);
    const phoneDigits = rawPhone.replace(/\D/g, "");
    const classLevel = cleanText(body?.class_level ?? body?.class, 80);
    const preferredBatch = cleanText(body?.preferred_batch, 120);
    const message = cleanText(body?.message, 1000);
    const email = cleanText(body?.email, 120);
    const sourcePage = cleanText(body?.source_page, 80) || "public-enquiry";
    const instituteSlug = cleanText(body?.institute_slug, 80) || null;

    if (studentName.length < 2 || phoneDigits.length < 10) {
      return new Response(JSON.stringify({ error: "Valid student name and 10-digit phone are required." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const combinedMessage = [
      email ? `Email: ${email}` : "",
      message,
    ]
      .filter(Boolean)
      .join(" | ");

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Server-side IP-hashed rate limit (max 5 enquiries per 10 minutes per IP)
    const clientIp = getTrustedClientIp(req);
    const ipHash = await sha256Hex(`enquiry-ip:${clientIp}`);
    const { data: rl } = await supabase.rpc("check_and_record_public_enquiry_rate_limit", {
      p_ip_hash: ipHash,
      p_window_seconds: 600,
      p_max_requests: 5,
    });
    if (rl && rl.allowed === false) {
      const retryAfter = Math.max(1, Number(rl.retry_after_seconds || 600));
      return new Response(
        JSON.stringify({
          error: `Too many enquiries submitted. Please wait ${Math.ceil(retryAfter / 60)} minute(s) before trying again.`,
          retryAfterSeconds: retryAfter,
        }),
        {
          status: 429,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
            "Retry-After": String(retryAfter),
          },
        }
      );
    }

    const instituteId = await resolvePublicInstituteId(supabase, instituteSlug);

    if (!instituteId) {
      return new Response(JSON.stringify({ error: "Target institute configuration unavailable." }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data, error } = await supabase
      .from("admission_enquiries")
      .insert({
        institute_id: instituteId,
        student_name: studentName,
        parent_name: parentName || null,
        phone: rawPhone,
        class_level: classLevel && classLevel !== "Select Class" ? classLevel : null,
        preferred_batch: preferredBatch || null,
        message: combinedMessage || null,
        source_page: sourcePage,
        status: "new",
      })
      .select("id")
      .single();

    if (error) {
      return new Response(JSON.stringify({ error: "Failed to record enquiry" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ success: true, id: data?.id }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch {
    return new Response(JSON.stringify({ error: "Enquiry submission error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
