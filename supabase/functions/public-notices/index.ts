import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { buildCorsHeaders, rejectUntrustedOrigin } from "../_shared/cors.ts";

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
  const originReject = rejectUntrustedOrigin(req, "GET, OPTIONS", "https://pradeepclasses.in");
  if (originReject) return originReject;

  const corsHeaders = buildCorsHeaders(req, "GET, OPTIONS", "https://pradeepclasses.in");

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

    const url = new URL(req.url);
    const slug = url.searchParams.get("slug")?.trim() || null;

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const instituteId = await resolvePublicInstituteId(supabase, slug);

    if (!instituteId) {
      return new Response(JSON.stringify({ notices: [] }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data, error } = await supabase
      .from("announcements")
      .select("id, title, content, message, priority, is_pinned, created_at")
      .eq("institute_id", instituteId)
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
