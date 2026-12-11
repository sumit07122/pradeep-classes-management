import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  buildCorsHeaders,
  getTrustedClientIp,
  isTrustedOrigin,
  readJsonBodyWithLimit,
  rejectUntrustedOrigin,
} from "../_shared/cors.ts";

const VALID_APP_ROLES = new Set(["owner", "admin", "accountant", "teacher", "student"]);
const MAX_ATTEMPTS = 5;
const WINDOW_SECONDS = 60;
const LOCKOUT_SECONDS = 60;

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req: Request) => {
  const reqOrigin = (req.headers.get("origin") || "").trim();
  if (reqOrigin && !isTrustedOrigin(reqOrigin)) {
    return rejectUntrustedOrigin(req, "POST, OPTIONS")!;
  }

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
    const supabaseAnonKey = (Deno.env.get("SUPABASE_ANON_KEY") ?? "").trim();

    if (!supabaseUrl || !supabaseServiceKey || !supabaseAnonKey) {
      return new Response(JSON.stringify({ error: "Authentication service unavailable" }), {
        status: 503,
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
    const rawIdentifier = typeof body?.identifier === "string" ? body.identifier.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!rawIdentifier || rawIdentifier.length > 120 || !password || password.length > 200) {
      return new Response(JSON.stringify({ error: "Invalid login credentials." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const normalizedIdentifier = rawIdentifier.toLowerCase();
    const clientIp = getTrustedClientIp(req);

    const [identifierHash, ipHash] = await Promise.all([
      sha256Hex(`id:${normalizedIdentifier}`),
      sha256Hex(`ip:${clientIp}`),
    ]);

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // 1. Check atomic PostgreSQL rate-limit status before any credential work
    const { data: rateStatus } = await adminClient.rpc("auth_check_rate_limit", {
      p_identifier_hash: identifierHash,
      p_ip_hash: ipHash,
    });

    if (rateStatus?.locked) {
      const retryAfter = Math.max(1, Number(rateStatus.retry_after_seconds || LOCKOUT_SECONDS));
      return new Response(
        JSON.stringify({
          error: `Too many failed sign-in attempts. Wait ${retryAfter}s before trying again.`,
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

    const recordFailure = async (): Promise<number | null> => {
      const { data: failRes } = await adminClient.rpc("auth_record_failed_login", {
        p_identifier_hash: identifierHash,
        p_ip_hash: ipHash,
        p_max_attempts: MAX_ATTEMPTS,
        p_window_seconds: WINDOW_SECONDS,
        p_lockout_seconds: LOCKOUT_SECONDS,
      });
      if (failRes?.locked) {
        return Math.max(1, Number(failRes.retry_after_seconds || LOCKOUT_SECONDS));
      }
      return null;
    };

    // 2. Resolve login identifier strictly server-side
    const { data: resolvedEmail } = await adminClient.rpc("resolve_login_identifier", {
      p_input: rawIdentifier,
    });

    if (!resolvedEmail || typeof resolvedEmail !== "string") {
      const lockSecs = await recordFailure();
      return new Response(
        JSON.stringify({
          error: lockSecs
            ? `Too many failed sign-in attempts. Wait ${lockSecs}s before trying again.`
            : "Invalid login credentials.",
          retryAfterSeconds: lockSecs ?? undefined,
        }),
        {
          status: lockSecs ? 429 : 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // 3. Authenticate credentials against Supabase Auth
    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: signInData, error: signInError } = await authClient.auth.signInWithPassword({
      email: resolvedEmail,
      password,
    });

    if (signInError || !signInData.session || !signInData.user) {
      const lockSecs = await recordFailure();
      return new Response(
        JSON.stringify({
          error: lockSecs
            ? `Too many failed sign-in attempts. Wait ${lockSecs}s before trying again.`
            : "Invalid login credentials.",
          retryAfterSeconds: lockSecs ?? undefined,
        }),
        {
          status: lockSecs ? 429 : 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // 4. Verify active provisioned institute profile with valid role AND assigned institute_id (fail closed)
    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("id, full_name, role, institute_id, phone, created_at, is_active")
      .eq("id", signInData.user.id)
      .maybeSingle();

    if (
      profileError ||
      !profile ||
      profile.is_active === false ||
      !profile.institute_id ||
      !VALID_APP_ROLES.has(String(profile.role || ""))
    ) {
      await recordFailure();
      return new Response(
        JSON.stringify({
          error: "Account access is not active for this institute. Please contact administration.",
        }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // 5. Clear server-side failure counter atomically on valid login
    await adminClient.rpc("auth_clear_login_attempts", {
      p_identifier_hash: identifierHash,
      p_ip_hash: ipHash,
    });

    return new Response(
      JSON.stringify({
        success: true,
        session: {
          access_token: signInData.session.access_token,
          refresh_token: signInData.session.refresh_token,
          expires_at: signInData.session.expires_at,
        },
        profile: {
          id: profile.id,
          full_name: profile.full_name,
          role: profile.role,
          institute_id: profile.institute_id,
          phone: profile.phone || undefined,
          created_at: profile.created_at,
        },
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch {
    return new Response(JSON.stringify({ error: "Authentication service error." }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
