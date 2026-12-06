import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const DEFAULT_ALLOWED_ORIGINS = new Set([
  "https://app.pradeepclasses.in",
  "https://pradeepclasses.in",
  "http://localhost:3000",
]);

const VALID_APP_ROLES = new Set(["owner", "admin", "accountant", "teacher", "student"]);
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 60_000;
const LOCKOUT_MS = 60_000;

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

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return (
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-real-ip") ||
    "unknown-ip"
  ).trim();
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
      return new Response(JSON.stringify({ error: "Authentication service unavailable" }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => null);
    const rawIdentifier = typeof body?.identifier === "string" ? body.identifier.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!rawIdentifier || rawIdentifier.length > 120 || !password || password.length > 200) {
      return new Response(JSON.stringify({ error: "Invalid login credentials." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const normalizedIdentifier = rawIdentifier.toLowerCase();
    const clientIp = getClientIp(req);

    const [identifierHash, ipHash] = await Promise.all([
      sha256Hex(`id:${normalizedIdentifier}`),
      sha256Hex(`ip:${clientIp}`),
    ]);

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);
    const now = new Date();

    // 1. Enforce persistent server-side rate limit
    const { data: attemptRow } = await adminClient
      .from("auth_login_attempts")
      .select("id, failed_count, first_failed_at, locked_until")
      .eq("identifier_hash", identifierHash)
      .eq("ip_hash", ipHash)
      .maybeSingle();

    if (attemptRow?.locked_until) {
      const lockedUntilMs = Date.parse(attemptRow.locked_until);
      if (!Number.isNaN(lockedUntilMs) && lockedUntilMs > now.getTime()) {
        const retryAfter = Math.max(1, Math.ceil((lockedUntilMs - now.getTime()) / 1000));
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
    }

    const recordFailure = async (): Promise<number | null> => {
      const firstFailedMs = attemptRow?.first_failed_at
        ? Date.parse(attemptRow.first_failed_at)
        : 0;
      const withinWindow = firstFailedMs > 0 && now.getTime() - firstFailedMs <= WINDOW_MS;
      const nextCount = withinWindow ? (attemptRow?.failed_count || 0) + 1 : 1;
      const lockedUntil =
        nextCount >= MAX_ATTEMPTS ? new Date(now.getTime() + LOCKOUT_MS).toISOString() : null;

      await adminClient.from("auth_login_attempts").upsert(
        {
          identifier_hash: identifierHash,
          ip_hash: ipHash,
          failed_count: nextCount,
          first_failed_at: withinWindow && attemptRow?.first_failed_at
            ? attemptRow.first_failed_at
            : now.toISOString(),
          last_failed_at: now.toISOString(),
          locked_until: lockedUntil,
        },
        { onConflict: "identifier_hash,ip_hash" }
      );

      return lockedUntil ? Math.ceil(LOCKOUT_MS / 1000) : null;
    };

    // 2. Resolve login identifier strictly server-side (never exposed to browser)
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

    // 4. Verify active provisioned institute profile with valid non-legacy role (fail closed)
    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("id, full_name, role, phone, created_at, is_active")
      .eq("id", signInData.user.id)
      .maybeSingle();

    if (
      profileError ||
      !profile ||
      profile.is_active === false ||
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

    // 5. Clear server-side failure counter on valid login
    if (attemptRow?.id) {
      await adminClient.from("auth_login_attempts").delete().eq("id", attemptRow.id);
    }

    // Return ONLY opaque session tokens + authorized user profile (never leak internal account heuristics)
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
