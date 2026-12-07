import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { invalidateQueryCache } from "../utils/queryCache";
import type { UserProfile, UserRole } from "../types";

export const VALID_APP_ROLES: ReadonlySet<UserRole> = new Set<UserRole>([
  "owner",
  "admin",
  "accountant",
  "teacher",
  "student",
]);

export interface ProfileResult {
  profile: UserProfile | null;
  error?: string;
  notProvisioned?: boolean;
}

export interface AuthResponse {
  user: UserProfile | null;
  error?: string;
  notProvisioned?: boolean;
  retryAfterSeconds?: number;
}

const profileCache = new Map<string, { result: ProfileResult; expiresAt: number }>();
const inFlightProfileRequests = new Map<string, Promise<ProfileResult>>();

async function clearBrowserRuntimeCaches(): Promise<void> {
  if (typeof window === "undefined") return;

  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      const swTarget = navigator.serviceWorker.controller || registration?.active;
      swTarget?.postMessage({ type: "CLEAR_USER_CACHES" });
    }
  } catch {
    // Ignore service worker messaging errors
  }

  try {
    if ("caches" in window) {
      const cacheNames = await window.caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => !name.startsWith("pradeep-classes-static-"))
          .map((name) => window.caches.delete(name))
      );
    }
  } catch {
    // Ignore Cache Storage access errors
  }
}

export const authService = {
  async getSession() {
    if (!isSupabaseConfigured || !supabase) {
      return null;
    }
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) return null;
    return data.session;
  },

  async getUserProfile(userId: string): Promise<ProfileResult> {
    if (!isSupabaseConfigured || !supabase) {
      return { profile: null, notProvisioned: true };
    }
    const cached = profileCache.get(userId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
    const existingInFlight = inFlightProfileRequests.get(userId);
    if (existingInFlight) {
      return existingInFlight;
    }

    const requestPromise = (async (): Promise<ProfileResult> => {
      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("id, full_name, role, phone, created_at, is_active")
          .eq("id", userId)
          .single();

        if (error) {
          if (error.code === "PGRST116" || error.message?.includes("zero rows")) {
            return { profile: null, notProvisioned: true };
          }
          return { profile: null, error: error.message };
        }

        if (!data || data.is_active === false || !VALID_APP_ROLES.has(data.role as UserRole)) {
          return {
            profile: null,
            error: "Account role or active status is invalid for this workspace.",
          };
        }

        let teacher_db_id: string | undefined = undefined;
        if (data.role === "teacher") {
          try {
            const { data: tRow } = await supabase
              .from("teachers")
              .select("id")
              .eq("profile_id", userId)
              .maybeSingle();
            if (tRow?.id) teacher_db_id = tRow.id;
          } catch {
            // Optional teacher metadata lookup
          }
        }

        const result: ProfileResult = {
          profile: {
            id: data.id,
            full_name: data.full_name,
            role: data.role as UserRole,
            phone: data.phone || undefined,
            created_at: data.created_at,
            teacher_db_id,
          },
        };
        profileCache.set(userId, { result, expiresAt: Date.now() + 30_000 });
        return result;
      } catch (err: any) {
        return { profile: null, error: err?.message || "Network error loading user profile." };
      } finally {
        inFlightProfileRequests.delete(userId);
      }
    })();

    inFlightProfileRequests.set(userId, requestPromise);
    return requestPromise;
  },

  /**
   * Server-side identifier sign-in via Edge Function (`auth-login`).
   * Never resolves accounts or emails on the client and enforces DB-backed rate limits.
   */
  async signIn(identifier: string, password: string): Promise<AuthResponse> {
    if (!isSupabaseConfigured || !supabase) {
      return {
        user: null,
        error: "Database connection not configured. Check environment variables.",
      };
    }

    const cleanIdentifier = identifier.trim();
    if (!cleanIdentifier || !password) {
      return { user: null, error: "Please enter your login ID and password." };
    }

    let edgeFailedDueToDeployment = false;

    try {
      const { data: fnData, error: fnError } = await supabase.functions.invoke("auth-login", {
        method: "POST",
        body: { identifier: cleanIdentifier, password },
      });

      if (fnError) {
        const ctxStatus = (fnError as any)?.context?.status;
        if (ctxStatus === undefined || ctxStatus === 404 || ctxStatus === 502 || ctxStatus === 503) {
          edgeFailedDueToDeployment = true;
        } else {
          let errBody: any = null;
          try {
            errBody = await (fnError as any)?.context?.json();
          } catch {
            errBody = null;
          }
          return {
            user: null,
            error: errBody?.error || "Invalid login credentials.",
            retryAfterSeconds:
              typeof errBody?.retryAfterSeconds === "number"
                ? errBody.retryAfterSeconds
                : undefined,
          };
        }
      } else if (fnData?.session?.access_token && fnData?.session?.refresh_token) {
        const { error: sessionErr } = await supabase.auth.setSession({
          access_token: fnData.session.access_token,
          refresh_token: fnData.session.refresh_token,
        });
        if (sessionErr) {
          return { user: null, error: sessionErr.message };
        }

        const profileRes = await this.getUserProfile(fnData.profile?.id);
        if (profileRes.notProvisioned || profileRes.error || !profileRes.profile) {
          await this.signOut();
          return {
            user: null,
            notProvisioned: profileRes.notProvisioned,
            error:
              profileRes.error ||
              "Account verified, but no active institute profile is assigned.",
          };
        }

        return { user: profileRes.profile };
      } else {
        return {
          user: null,
          error: fnData?.error || "Invalid login credentials.",
          retryAfterSeconds: fnData?.retryAfterSeconds,
        };
      }
    } catch {
      edgeFailedDueToDeployment = true;
    }

    // Fallback ONLY when user entered a full email address AND auth-login Edge Function is not yet deployed
    if (edgeFailedDueToDeployment && cleanIdentifier.includes("@")) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanIdentifier.toLowerCase(),
        password,
      });

      if (error || !data.user) {
        return {
          user: null,
          error: "Invalid login credentials.",
        };
      }

      const profileRes = await this.getUserProfile(data.user.id);
      if (profileRes.notProvisioned || profileRes.error || !profileRes.profile) {
        await this.signOut();
        return {
          user: null,
          notProvisioned: profileRes.notProvisioned,
          error:
            profileRes.error ||
            "Account verified, but no active institute profile is provisioned for your user ID.",
        };
      }

      return {
        user: {
          ...profileRes.profile,
          email: data.user.email,
        },
      };
    }

    return {
      user: null,
      error: edgeFailedDueToDeployment
        ? "Username sign-in requires the auth-login Edge Function in Supabase. Sign in using your full official email address, or deploy auth-login."
        : "Invalid login credentials.",
    };
  },

  async signOut(): Promise<void> {
    profileCache.clear();
    inFlightProfileRequests.clear();
    invalidateQueryCache();
    await clearBrowserRuntimeCaches();
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
  },

  async impersonateUser(targetUserId: string): Promise<{
    user: UserProfile | null;
    originalSession?: { access_token: string; refresh_token: string };
    error?: string;
  }> {
    if (!isSupabaseConfigured || !supabase) {
      return { user: null, error: "Supabase client is not configured." };
    }

    const currentSession = await this.getSession();
    if (!currentSession?.access_token || !currentSession?.refresh_token) {
      return { user: null, error: "Active admin session required." };
    }

    try {
      const { data: fnData, error: fnError } = await supabase.functions.invoke("admin-impersonate", {
        method: "POST",
        body: { targetUserId },
      });

      if (fnError) {
        const ctxStatus = (fnError as any)?.context?.status;
        if (ctxStatus === 404) {
          return {
            user: null,
            error: "Login-As requires the admin-impersonate Edge Function to be deployed in Supabase.",
          };
        }
        let errBody: any = null;
        try {
          errBody = await (fnError as any)?.context?.json();
        } catch {
          errBody = null;
        }
        return {
          user: null,
          error: errBody?.error || "Unable to switch to target account.",
        };
      }

      if (!fnData?.session?.access_token || !fnData?.session?.refresh_token) {
        return {
          user: null,
          error: fnData?.error || "Failed to initialize target user session.",
        };
      }

      profileCache.clear();
      inFlightProfileRequests.clear();
      invalidateQueryCache();
      await clearBrowserRuntimeCaches();

      const { error: setSessionErr } = await supabase.auth.setSession({
        access_token: fnData.session.access_token,
        refresh_token: fnData.session.refresh_token,
      });

      if (setSessionErr) {
        return { user: null, error: setSessionErr.message };
      }

      const profileRes = await this.getUserProfile(fnData.profile?.id);
      if (profileRes.error || !profileRes.profile) {
        // Attempt best-effort restore on failure
        await supabase.auth.setSession({
          access_token: currentSession.access_token,
          refresh_token: currentSession.refresh_token,
        });
        return {
          user: null,
          error: profileRes.error || "Unable to load target user profile.",
        };
      }

      return {
        user: profileRes.profile,
        originalSession: {
          access_token: currentSession.access_token,
          refresh_token: currentSession.refresh_token,
        },
      };
    } catch {
      return {
        user: null,
        error: "Login-As service unavailable. Ensure the admin-impersonate Edge Function is deployed.",
      };
    }
  },

  async restoreSession(tokens: {
    access_token: string;
    refresh_token: string;
  }): Promise<{ user: UserProfile | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { user: null, error: "Supabase client is not configured." };
    }

    profileCache.clear();
    inFlightProfileRequests.clear();
    invalidateQueryCache();
    await clearBrowserRuntimeCaches();

    const { data, error } = await supabase.auth.setSession({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
    });

    if (error || !data.user) {
      return { user: null, error: error?.message || "Original admin session expired. Please sign in again." };
    }

    const profileRes = await this.getUserProfile(data.user.id);
    if (profileRes.error || !profileRes.profile) {
      return { user: null, error: profileRes.error || "Unable to restore admin profile." };
    }

    return { user: profileRes.profile };
  },

  onAuthStateChange(callback: (userId: string | null) => void) {
    if (!isSupabaseConfigured || !supabase) {
      return { unsubscribe: () => {} };
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => {
        callback(session?.user?.id || null);
      }, 0);
    });

    return {
      unsubscribe: () => subscription.unsubscribe(),
    };
  },
};
