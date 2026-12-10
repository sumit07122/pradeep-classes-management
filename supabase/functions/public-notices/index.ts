import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const DEFAULT_INSTITUTE_ID = "11111111-2222-3333-4444-555555555555";

const DEFAULT_ALLOWED_ORIGINS = new Set([
  "https://pradeepclasses.in",
  "https://www.pradeepclasses.in",
  "https://app.pradeepclasses.in",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const ALLOWED_ORIGIN_PATTERNS = [
  /^https:\/\/[a-z0-9-]+\.pradeepclasses\.in$/i,
  /^https:\/\/ais-(dev|pre)-[a-z0-9-]+\.asia-east1\.run\.app$/i,
  /^https:\/\/[a-z0-9-]+\.vercel\.app$/i,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i,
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
    : "https://pradeepclasses.in";

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
  };
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method Not Allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").trim();
    const supabaseServiceKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
    if (!supabaseUrl || !supabaseServiceKey) {
      return new Response(JSON.stringify({ notices: [] }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const { data, error } = await supabase
      .from("announcements")
      .select("id, title, content, message, priority, is_pinned, created_at")
      .eq("institute_id", DEFAULT_INSTITUTE_ID)
      .eq("target_type", "all")
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(6);

    if (error || !data) {
      return new Response(JSON.stringify({ notices: [] }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const notices = data.map((row) => ({
      id: row.id,
      title: row.title,
      message: row.content || row.message || "",
      priority: row.priority || "normal",
      is_pinned: Boolean(row.is_pinned),
      created_at: row.created_at,
    }));

    return new Response(JSON.stringify({ notices }), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=60",
      },
    });
  } catch {
    return new Response(JSON.stringify({ notices: [] }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
