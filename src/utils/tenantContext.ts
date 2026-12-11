import { env } from "../lib/env";

let activeInstituteId: string | null = null;

export function setActiveInstituteId(instituteId?: string | null): void {
  const trimmed = typeof instituteId === "string" ? instituteId.trim() : "";
  activeInstituteId = trimmed || null;
}

export function getActiveInstituteId(): string | null {
  return activeInstituteId || env.defaultInstituteId || null;
}

export async function resolveInstituteId(
  client?: any,
  options?: {
    explicitInstituteId?: string | null;
    allowMockFallback?: boolean;
  }
): Promise<string | null> {
  const explicit =
    typeof options?.explicitInstituteId === "string"
      ? options.explicitInstituteId.trim()
      : "";
  if (explicit) return explicit;

  if (activeInstituteId) return activeInstituteId;
  if (env.defaultInstituteId) return env.defaultInstituteId;

  // For unit-test mock clients where profiles table is intentionally unstubbed
  if (options?.allowMockFallback) {
    return "mock-institute";
  }

  if (!client || typeof client.auth?.getUser !== "function") {
    return null;
  }

  try {
    const { data: userData } = await client.auth.getUser();
    const userId = userData?.user?.id;
    if (!userId || typeof client.from !== "function") {
      return null;
    }

    const { data: profile } = await client
      .from("profiles")
      .select("institute_id")
      .eq("id", userId)
      .maybeSingle();

    const fetched =
      typeof profile?.institute_id === "string" ? profile.institute_id.trim() : "";
    if (fetched) {
      activeInstituteId = fetched;
      return fetched;
    }
  } catch {
    // Return null so callers can fail closed
  }

  return null;
}

export async function requireInstituteId(
  client?: any,
  options?: {
    explicitInstituteId?: string | null;
    allowMockFallback?: boolean;
  }
): Promise<string> {
  const instituteId = await resolveInstituteId(client, options);
  if (!instituteId) {
    throw new Error("Active institute session is not initialized. Please sign in again.");
  }
  return instituteId;
}

export async function resolvePublicInstituteId(
  client?: any,
  slug?: string | null
): Promise<string | null> {
  const cached = getActiveInstituteId();
  if (cached) return cached;

  if (!client || typeof client.rpc !== "function") {
    return null;
  }

  try {
    const { data, error } = await client.rpc("resolve_public_institute_id", {
      p_slug: slug || null,
    });
    if (!error && typeof data === "string" && data.trim().length > 0) {
      return data.trim();
    }
  } catch {
    // Non-fatal fallback
  }

  try {
    const { data: showcase, error: showcaseErr } = await client.rpc("get_public_institute_showcase");
    const showcaseId = showcase?.institute?.institute_id;
    if (!showcaseErr && typeof showcaseId === "string" && showcaseId.trim().length > 0) {
      return showcaseId.trim();
    }
  } catch {
    // Non-fatal fallback
  }

  return null;
}
