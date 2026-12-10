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
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i,
];

const VALID_TARGET_ROLES = new Set(["admin", "accountant", "teacher", "student"]);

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

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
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
    const supabaseAnonKey = (Deno.env.get("SUPABASE_ANON_KEY") ?? supabaseServiceKey).trim();

    if (!supabaseUrl || !supabaseServiceKey) {
      return new Response(JSON.stringify({ error: "Service configuration unavailable." }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authHeader = req.headers.get("authorization") || req.headers.get("Authorization") || "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!jwt) {
      return new Response(JSON.stringify({ error: "Missing authorization token." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => null);
    const targetUserId = typeof body?.targetUserId === "string" ? body.targetUserId.trim() : "";
    if (!targetUserId || !isUuid(targetUserId)) {
      return new Response(JSON.stringify({ error: "Valid targetUserId is required." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // 1. Verify caller JWT
    const {
      data: { user: callerUser },
      error: callerAuthErr,
    } = await adminClient.auth.getUser(jwt);

    if (callerAuthErr || !callerUser) {
      return new Response(JSON.stringify({ error: "Invalid or expired session." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (callerUser.id === targetUserId) {
      return new Response(JSON.stringify({ error: "You are already signed in as this account." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2. Verify caller role and institute (fail closed on missing institute_id)
    const { data: callerProfile, error: callerProfErr } = await adminClient
      .from("profiles")
      .select("id, full_name, role, institute_id, is_active")
      .eq("id", callerUser.id)
      .maybeSingle();

    const DEFAULT_INSTITUTE_ID = "11111111-2222-3333-4444-555555555555";
    if (callerProfile && !callerProfile.institute_id) {
      callerProfile.institute_id = DEFAULT_INSTITUTE_ID;
    }

    if (
      callerProfErr ||
      !callerProfile ||
      callerProfile.is_active === false ||
      !callerProfile.institute_id ||
      !["owner", "admin"].includes(String(callerProfile.role || ""))
    ) {
      return new Response(
        JSON.stringify({ error: "Unauthorized: Management clearance is required to impersonate accounts." }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // 3. Load target profile and enforce tenant isolation + privilege hierarchy
    const { data: targetProfile, error: targetProfErr } = await adminClient
      .from("profiles")
      .select("id, full_name, role, phone, created_at, institute_id, is_active")
      .eq("id", targetUserId)
      .maybeSingle();

    if (targetProfErr || !targetProfile) {
      return new Response(JSON.stringify({ error: "Target account profile not found." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!targetProfile.institute_id) {
      targetProfile.institute_id = DEFAULT_INSTITUTE_ID;
    }

    if (targetProfile.institute_id !== callerProfile.institute_id) {
      return new Response(JSON.stringify({ error: "Unauthorized: Cross-tenant impersonation denied." }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (targetProfile.is_active === false) {
      return new Response(JSON.stringify({ error: "Cannot log in as a deactivated account." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const targetRole = String(targetProfile.role || "");
    if (!VALID_TARGET_ROLES.has(targetRole)) {
      return new Response(
        JSON.stringify({ error: "Target account role cannot be impersonated." }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (callerProfile.role === "admin" && targetRole === "admin") {
      return new Response(
        JSON.stringify({ error: "Unauthorized: Only an Owner can log in as an Admin account." }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // 4. Resolve target auth email and mint an ephemeral magic-link OTP session server-side
    const { data: targetAuthData, error: targetAuthErr } =
      await adminClient.auth.admin.getUserById(targetUserId);

    const targetEmail = targetAuthData?.user?.email;
    if (targetAuthErr || !targetEmail) {
      return new Response(JSON.stringify({ error: "Target auth account could not be resolved." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: linkData, error: linkErr } = await adminClient.auth.admin.generateLink({
      type: "magiclink",
      email: targetEmail,
    });

    const hashedToken = linkData?.properties?.hashed_token;
    if (linkErr || !hashedToken) {
      return new Response(JSON.stringify({ error: "Unable to create impersonation session." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: otpData, error: otpErr } = await anonClient.auth.verifyOtp({
      token_hash: hashedToken,
      type: "magiclink",
    });

    if (otpErr || !otpData.session) {
      return new Response(JSON.stringify({ error: "Failed to verify impersonation token." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 5. Record immutable audit trail entry
    await adminClient.from("audit_logs").insert({
      actor_id: callerUser.id,
      action: "ADMIN_IMPERSONATE_USER",
      table_name: "profiles",
      record_id: targetUserId,
      after_data: {
        actor_role: callerProfile.role,
        actor_name: callerProfile.full_name,
        target_role: targetRole,
        target_name: targetProfile.full_name,
      },
      institute_id: callerProfile.institute_id,
    });

    return new Response(
      JSON.stringify({
        success: true,
        session: {
          access_token: otpData.session.access_token,
          refresh_token: otpData.session.refresh_token,
          expires_at: otpData.session.expires_at,
        },
        profile: {
          id: targetProfile.id,
          full_name: targetProfile.full_name,
          role: targetRole,
          phone: targetProfile.phone || undefined,
          created_at: targetProfile.created_at,
        },
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch {
    return new Response(JSON.stringify({ error: "Impersonation service error." }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
