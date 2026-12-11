const PRODUCTION_ALLOWED_ORIGINS = new Set([
  "https://app.pradeepclasses.in",
  "https://pradeepclasses.in",
  "https://www.pradeepclasses.in",
]);

const LOCAL_DEV_ORIGINS = new Set([
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const FIRST_PARTY_ORIGIN_PATTERN = /^https:\/\/[a-z0-9-]+\.pradeepclasses\.in$/i;

export const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "Cache-Control": "no-store",
};

export function getConfiguredOrigins(): string[] {
  return (Deno.env.get("ALLOWED_ORIGIN") || "")
    .split(",")
    .map((o) => o.trim())
    .filter((o) => Boolean(o) && o !== "*" && !o.includes("*"));
}

export function isTrustedOrigin(origin: string, configuredOrigins: string[] = getConfiguredOrigins()): boolean {
  if (!origin) return false;
  if (configuredOrigins.includes(origin)) return true;
  if (PRODUCTION_ALLOWED_ORIGINS.has(origin)) return true;
  if (FIRST_PARTY_ORIGIN_PATTERN.test(origin)) return true;

  const allowLocal = (Deno.env.get("ALLOW_LOCAL_DEV_ORIGINS") ?? "true").toLowerCase() !== "false";
  if (allowLocal && LOCAL_DEV_ORIGINS.has(origin)) return true;

  return false;
}

export function buildCorsHeaders(
  req: Request,
  methods = "POST, OPTIONS",
  defaultOrigin = "https://app.pradeepclasses.in"
): Record<string, string> {
  const configuredOrigins = getConfiguredOrigins();
  const reqOrigin = (req.headers.get("origin") || "").trim();
  const allowOrigin = isTrustedOrigin(reqOrigin, configuredOrigins)
    ? reqOrigin
    : configuredOrigins[0] || defaultOrigin;

  return {
    ...SECURITY_HEADERS,
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": methods,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
  };
}

export function rejectUntrustedOrigin(
  req: Request,
  methods = "POST, OPTIONS",
  defaultOrigin = "https://app.pradeepclasses.in"
): Response | null {
  const reqOrigin = (req.headers.get("origin") || "").trim();
  if (!reqOrigin) return null;
  const configuredOrigins = getConfiguredOrigins();
  if (isTrustedOrigin(reqOrigin, configuredOrigins)) return null;

  return new Response(JSON.stringify({ error: "Untrusted request origin." }), {
    status: 403,
    headers: {
      ...SECURITY_HEADERS,
      "Content-Type": "application/json",
      "Vary": "Origin",
    },
  });
}

export function getTrustedClientIp(req: Request): string {
  const cfIp = (req.headers.get("cf-connecting-ip") || "").trim();
  if (cfIp) return cfIp;

  const realIp = (req.headers.get("x-real-ip") || "").trim();
  if (realIp) return realIp;

  const forwarded = (req.headers.get("x-forwarded-for") || "").trim();
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }

  return "unknown-ip";
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function readJsonBodyWithLimit(
  req: Request,
  maxBytes = 32_768
): Promise<{ ok: true; data: any } | { ok: false; status: number; error: string }> {
  const contentLength = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { ok: false, status: 413, error: "Request payload too large." };
  }
  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > maxBytes) {
    return { ok: false, status: 413, error: "Request payload too large." };
  }
  if (!raw.trim()) {
    return { ok: true, data: {} };
  }
  try {
    return { ok: true, data: JSON.parse(raw) };
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON payload." };
  }
}

