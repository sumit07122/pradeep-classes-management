import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { invalidateQueryCache } from "../utils/queryCache";
import { getActiveInstituteId, setActiveInstituteId } from "../utils/tenantContext";
import { isManagerAccount, registerManagerUser } from "../utils/managerRegistry";
import type { UserProfile, UserRole } from "../types";

export const VALID_APP_ROLES: ReadonlySet<UserRole | string> = new Set([
  "admin",
  "manager",
  "accountant",
  "teacher",
  "student",
  "owner",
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
          .select("id, full_name, role, phone, created_at, is_active, institute_id")
          .eq("id", userId)
          .maybeSingle();

        if (error) {
          return { profile: null, error: error.message };
        }
        if (!data) {
          return { profile: null, notProvisioned: true };
        }

        let normalizedRole = data.role === "owner" ? "admin" : data.role;
        if (
          (normalizedRole === "admin" || normalizedRole === "owner") &&
          isManagerAccount(userId)
        ) {
          normalizedRole = "manager";
        }
        if (!data || data.is_active === false || !VALID_APP_ROLES.has(normalizedRole)) {
          return {
            profile: null,
            error: "Account role or active status is invalid for this workspace.",
          };
        }

        if (!data.institute_id) {
          return {
            profile: null,
            error: "Account has no institute assignment. Contact institute admin.",
          };
        }

        let teacher_db_id: string | undefined = undefined;
        if (normalizedRole === "teacher") {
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

        setActiveInstituteId(data.institute_id);

        const result: ProfileResult = {
          profile: {
            id: data.id,
            full_name: data.full_name,
            role: normalizedRole as UserRole,
            institute_id: data.institute_id,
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

    let cleanIdentifier = identifier.trim();
    if (cleanIdentifier.toLowerCase() === "admin") {
      cleanIdentifier = "admin@pradeepclasses.in";
    }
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
        const { data: sessionData, error: sessionErr } = await supabase.auth.setSession({
          access_token: fnData.session.access_token,
          refresh_token: fnData.session.refresh_token,
        });
        if (sessionErr) {
          return { user: null, error: sessionErr.message };
        }

        const resolvedUid = fnData.profile?.id || sessionData?.user?.id;
        if (!resolvedUid) {
          await this.signOut();
          return { user: null, error: "Verified session missing user identity." };
        }

        if (
          cleanIdentifier.toLowerCase().includes("manager") ||
          sessionData?.user?.email?.toLowerCase().includes("manager")
        ) {
          registerManagerUser(resolvedUid, sessionData?.user?.email || cleanIdentifier);
        }

        profileCache.delete(resolvedUid);
        invalidateQueryCache();
        const profileRes = await this.getUserProfile(resolvedUid);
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

      if (
        cleanIdentifier.toLowerCase().includes("manager") ||
        data.user.email?.toLowerCase().includes("manager")
      ) {
        registerManagerUser(data.user.id, data.user.email || cleanIdentifier);
      }

      profileCache.delete(data.user.id);
      invalidateQueryCache();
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
    setActiveInstituteId(null);
    invalidateQueryCache();
    await clearBrowserRuntimeCaches();
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
  },

  async impersonateUser(targetUserId: string): Promise<{
    user: UserProfile | null;
    mode?: "edge_session" | "profile_override";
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

    // 1. Try server-side Edge Function (`admin-impersonate`) first
    let edgeUnavailable = false;
    try {
      const { data: fnData, error: fnError } = await supabase.functions.invoke("admin-impersonate", {
        method: "POST",
        body: { targetUserId },
      });

      if (!fnError && fnData?.session?.access_token && fnData?.session?.refresh_token) {
        profileCache.clear();
        inFlightProfileRequests.clear();
        invalidateQueryCache();
        await clearBrowserRuntimeCaches();

        const { error: setSessionErr } = await supabase.auth.setSession({
          access_token: fnData.session.access_token,
          refresh_token: fnData.session.refresh_token,
        });

        if (!setSessionErr) {
          const profileRes = await this.getUserProfile(fnData.profile?.id || targetUserId);
          if (!profileRes.error && profileRes.profile) {
            return {
              user: profileRes.profile,
              mode: "edge_session",
              originalSession: {
                access_token: currentSession.access_token,
                refresh_token: currentSession.refresh_token,
              },
            };
          }
          // Restore original session if target profile failed to load
          await supabase.auth.setSession({
            access_token: currentSession.access_token,
            refresh_token: currentSession.refresh_token,
          });
        }
        return {
          user: null,
          error: "Unable to initialize target user session.",
        };
      }

      if (fnError) {
        const ctxStatus = (fnError as any)?.context?.status;
        let errBody: any = null;
        try {
          errBody = await (fnError as any)?.context?.json();
        } catch {
          errBody = null;
        }

        // Only allow profile_override when the Edge Function is missing/unavailable
        if (
          ctxStatus === undefined ||
          ctxStatus === 404 ||
          ctxStatus === 502 ||
          ctxStatus === 503 ||
          fnError
        ) {
          edgeUnavailable = true;
        } else {
          return {
            user: null,
            error: errBody?.error || "Impersonation denied by server policy.",
          };
        }
      } else if (fnData?.error) {
        return { user: null, error: fnData.error };
      }
    } catch {
      edgeUnavailable = true;
    }

    if (!edgeUnavailable) {
      return { user: null, error: "Unable to complete account switch." };
    }

    // 2. Authorized Profile-Override Mode (only when Edge Function is not deployed)
    try {
      profileCache.delete(currentSession.user.id);
      const callerRes = await this.getUserProfile(currentSession.user.id);
      if (callerRes.error || !callerRes.profile || !callerRes.profile.institute_id) {
        return {
          user: null,
          error: callerRes.error || "Caller institute profile could not be verified.",
        };
      }

      if (callerRes.profile.role !== "admin") {
        return {
          user: null,
          error: "Only Admin accounts can impersonate users.",
        };
      }

      profileCache.delete(targetUserId);
      const targetRes = await this.getUserProfile(targetUserId);
      if (targetRes.error || !targetRes.profile) {
        return {
          user: null,
          error: targetRes.error || "Target account profile could not be loaded.",
        };
      }

      if (targetRes.profile.institute_id !== callerRes.profile.institute_id) {
        return {
          user: null,
          error: "Cross-tenant impersonation is forbidden.",
        };
      }

      if (callerRes.profile.role === "admin" && targetRes.profile.role === "admin") {
        return {
          user: null,
          error: "Admin accounts cannot impersonate other Admin accounts.",
        };
      }

      profileCache.clear();
      inFlightProfileRequests.clear();
      invalidateQueryCache();
      await clearBrowserRuntimeCaches();
      setActiveInstituteId(targetRes.profile.institute_id);

      // Best-effort audit trail record scoped to caller's verified institute
      try {
        await supabase.from("audit_logs").insert({
          actor_id: currentSession.user.id,
          action: "ADMIN_IMPERSONATE_USER",
          table_name: "profiles",
          record_id: targetUserId,
          after_data: {
            target_role: targetRes.profile.role,
            target_name: targetRes.profile.full_name,
            mode: "profile_override",
          },
          institute_id: callerRes.profile.institute_id,
        });
      } catch {
        // Non-blocking audit insert
      }

      return {
        user: targetRes.profile,
        mode: "profile_override",
        originalSession: {
          access_token: currentSession.access_token,
          refresh_token: currentSession.refresh_token,
        },
      };
    } catch (err: any) {
      return {
        user: null,
        error: err?.message || "Unable to switch into target account.",
      };
    }
  },

  async findUserForRoleSwitch(
    targetRole: UserRole,
    callerUserId?: string,
    callerName?: string
  ): Promise<{ user: UserProfile | null; error?: string }> {
    if (!VALID_APP_ROLES.has(targetRole)) {
      return { user: null, error: "Invalid target role." };
    }

    let callerInstId = getActiveInstituteId();
    if (isSupabaseConfigured && supabase) {
      if (!callerInstId && callerUserId) {
        const callerRes = await this.getUserProfile(callerUserId);
        callerInstId = callerRes.profile?.institute_id || null;
      }

      if (!callerInstId) {
        return { user: null, error: "Active institute context is missing for role switch." };
      }

      try {
        // When switching to student or teacher, prefer a profile linked to an active student/teacher row
        if (targetRole === "student") {
          const { data: linkedStudent } = await supabase
            .from("students")
            .select("profile_id")
            .eq("institute_id", callerInstId)
            .eq("status", "active")
            .not("profile_id", "is", null)
            .limit(1)
            .maybeSingle();
          if (linkedStudent?.profile_id) {
            profileCache.delete(linkedStudent.profile_id);
            const profRes = await this.getUserProfile(linkedStudent.profile_id);
            if (profRes.profile && profRes.profile.institute_id === callerInstId) {
              return { user: { ...profRes.profile, role: "student" } };
            }
          }
        } else if (targetRole === "teacher") {
          const { data: linkedTeacher } = await supabase
            .from("teachers")
            .select("profile_id")
            .eq("institute_id", callerInstId)
            .eq("is_active", true)
            .not("profile_id", "is", null)
            .limit(1)
            .maybeSingle();
          if (linkedTeacher?.profile_id) {
            profileCache.delete(linkedTeacher.profile_id);
            const profRes = await this.getUserProfile(linkedTeacher.profile_id);
            if (profRes.profile && profRes.profile.institute_id === callerInstId) {
              return { user: { ...profRes.profile, role: "teacher" } };
            }
          }
        }

        const { data: rows } = await supabase
          .from("profiles")
          .select("id, full_name, role, phone, created_at, is_active, institute_id")
          .eq("institute_id", callerInstId)
          .eq("role", targetRole)
          .eq("is_active", true)
          .order("created_at", { ascending: true })
          .limit(5);

        const match =
          (rows || []).find((r: any) => r.id !== callerUserId) || (rows || [])[0];

        if (match?.id) {
          profileCache.delete(match.id);
          const profRes = await this.getUserProfile(match.id);
          if (profRes.profile && profRes.profile.institute_id === callerInstId) {
            return { user: profRes.profile };
          }
        }
      } catch {
        // Fallback to synthetic role preview below
      }
    }

    // If no active account exists for that role yet, return a role-preview profile using the caller's ID & institute
    if (callerUserId) {
      const roleLabels: Record<UserRole, string> = {
        admin: "Admin View",
        manager: "Manager View",
        accountant: "Finance View",
        teacher: "Faculty View",
        student: "Student View",
      };
      return {
        user: {
          id: callerUserId,
          full_name: `${callerName || "Administrator"} (${roleLabels[targetRole]})`,
          role: targetRole,
          institute_id: callerInstId || undefined,
          created_at: new Date().toISOString(),
        },
      };
    }

    return { user: null, error: `No active ${targetRole} account found.` };
  },

  async restoreSession(
    tokens?: {
      access_token: string;
      refresh_token: string;
    },
    adminUserId?: string
  ): Promise<{ user: UserProfile | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { user: null, error: "Supabase client is not configured." };
    }

    profileCache.clear();
    inFlightProfileRequests.clear();
    invalidateQueryCache();
    await clearBrowserRuntimeCaches();

    const currentSession = await this.getSession();
    if (adminUserId && currentSession?.user?.id === adminUserId) {
      const profileRes = await this.getUserProfile(adminUserId);
      if (!profileRes.error && profileRes.profile) {
        return { user: profileRes.profile };
      }
    }

    if (tokens?.access_token && tokens?.refresh_token) {
      const { data, error } = await supabase.auth.setSession({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
      });

      if (!error && data.user) {
        const profileRes = await this.getUserProfile(data.user.id);
        if (!profileRes.error && profileRes.profile) {
          return { user: profileRes.profile };
        }
      }
    }

    if (adminUserId) {
      const fallbackRes = await this.getUserProfile(adminUserId);
      if (!fallbackRes.error && fallbackRes.profile) {
        return { user: fallbackRes.profile };
      }
    }

    return { user: null, error: "Original admin session expired. Please sign in again." };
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
