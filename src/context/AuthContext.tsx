import React, { createContext, useEffect, useState, useMemo, useCallback, useRef } from "react";
import { isSupabaseConfigured } from "../lib/env";
import { authService } from "../services/authService";
import { settingsService } from "../services/settingsService";
import { setActiveInstituteId } from "../utils/tenantContext";
import { invalidateQueryCache } from "../utils/queryCache";
import type { UserProfile, UserRole } from "../types";

export interface ImpersonationState {
  isActive?: boolean;
  adminUserId?: string;
  adminName: string;
  adminRole: UserRole;
  targetUserId?: string;
  targetName: string;
  targetRole: UserRole;
  startedAt?: string;
  mode?: "edge_session" | "profile_override";
  /** Held strictly in JS memory — NEVER persisted to sessionStorage/localStorage */
  originalSession?: {
    access_token: string;
    refresh_token: string;
  };
}

export interface AuthContextType {
  user: UserProfile | null;
  role: UserRole;
  isAuthenticated: boolean;
  isLoading: boolean;
  authError: string | null;
  impersonation?: ImpersonationState | null;
  signIn: (
    identifier: string,
    password: string
  ) => Promise<{
    success: boolean;
    error?: string;
    role?: UserRole;
    user?: UserProfile;
    retryAfterSeconds?: number;
  }>;
  impersonateUser?: (targetUserId: string) => Promise<{
    success: boolean;
    role?: UserRole;
    error?: string;
  }>;
  switchRole?: (targetRole: UserRole) => Promise<{
    success: boolean;
    role?: UserRole;
    error?: string;
  }>;
  exitImpersonation?: () => Promise<{ success: boolean; error?: string }>;
  signOut: () => Promise<void>;
  clearError: () => void;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

const IMPERSONATION_STORAGE_KEY = "pc_impersonation_state";

function readStoredImpersonation(): ImpersonationState | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.sessionStorage.getItem(IMPERSONATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ImpersonationState;
    // Strip any legacy token fields that may exist from older builds
    if (parsed && "originalSession" in parsed) {
      delete parsed.originalSession;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredImpersonation(state: ImpersonationState | null): void {
  try {
    if (typeof window === "undefined") return;
    if (state) {
      // Never persist bearer/refresh tokens to Web Storage
      const { originalSession: _omitted, ...safeMetadata } = state;
      window.sessionStorage.setItem(IMPERSONATION_STORAGE_KEY, JSON.stringify(safeMetadata));
    } else {
      window.sessionStorage.removeItem(IMPERSONATION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function clearSensitiveLocalDrafts(): void {
  try {
    if (typeof window === "undefined") return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (
        k &&
        (k.startsWith("pc_admission_form_draft") ||
          k.startsWith("pc_student_admission_draft") ||
          k.startsWith("pc_read_notifications_") ||
          k.startsWith("pradeep_notifications_read"))
      ) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [role, setRole] = useState<UserRole>("student");
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [impersonation, setImpersonation] = useState<ImpersonationState | null>(() =>
    readStoredImpersonation()
  );
  // Keep original admin session tokens exclusively in memory (never sessionStorage)
  const originalSessionRef = useRef<{ access_token: string; refresh_token: string } | null>(null);

  // Fail-closed profile loader that server-verifies caller role before honoring any preview metadata
  const loadUserProfile = useCallback(async (sessionUserId: string) => {
    const activeImp = readStoredImpersonation();

    // Always verify the real authenticated session user's DB profile first
    const baseRes = await authService.getUserProfile(sessionUserId);

    if (baseRes.notProvisioned) {
      writeStoredImpersonation(null);
      setImpersonation(null);
      setUser(null);
      setIsAuthenticated(false);
      setAuthError(
        "Access denied: No institute profile has been provisioned for this authenticated user. Contact institute admin."
      );
      await authService.signOut();
      return;
    }

    if (baseRes.error || !baseRes.profile) {
      writeStoredImpersonation(null);
      setImpersonation(null);
      setUser(null);
      setIsAuthenticated(false);
      setAuthError(
        `Database authorization error: ${baseRes.error || "Unable to retrieve profile permissions."}`
      );
      await authService.signOut();
      return;
    }

    const baseProfile = baseRes.profile;
    const isRealAdminOrOwner = baseProfile.role === "admin";

    // Only allow profile_override / role preview if the authenticated DB profile is genuinely Owner or Admin
    if (
      activeImp &&
      activeImp.mode === "profile_override" &&
      activeImp.adminUserId === sessionUserId &&
      isRealAdminOrOwner &&
      activeImp.targetUserId
    ) {
      if (activeImp.targetUserId === sessionUserId) {
        const allowedTarget =
          baseProfile.role === "admin" || activeImp.targetRole !== "admin";
        if (allowedTarget) {
          const previewProfile: UserProfile = {
            ...baseProfile,
            full_name: activeImp.targetName || baseProfile.full_name,
            role: activeImp.targetRole,
          };
          setActiveInstituteId(baseProfile.institute_id || null);
          setUser(previewProfile);
          setRole(activeImp.targetRole);
          setIsAuthenticated(true);
          setAuthError(null);
          void settingsService.hydrateWorkspacePreferences();
          return;
        }
      } else {
        const targetRes = await authService.getUserProfile(activeImp.targetUserId);
        if (
          targetRes.profile &&
          targetRes.profile.institute_id === baseProfile.institute_id &&
          (baseProfile.role === "admin" || targetRes.profile.role !== "admin")
        ) {
          setActiveInstituteId(targetRes.profile.institute_id || null);
          setUser(targetRes.profile);
          setRole(targetRes.profile.role);
          setIsAuthenticated(true);
          setAuthError(null);
          void settingsService.hydrateWorkspacePreferences();
          return;
        }
      }
      // Invalid or stale override metadata — clear fail-closed
      writeStoredImpersonation(null);
      setImpersonation(null);
    } else if (activeImp && activeImp.mode !== "edge_session") {
      // Non-admin tampered with sessionStorage — clear immediately
      writeStoredImpersonation(null);
      setImpersonation(null);
    }

    setActiveInstituteId(baseProfile.institute_id || null);
    setUser(baseProfile);
    setRole(baseProfile.role);
    setIsAuthenticated(true);
    setAuthError(null);
    void settingsService.hydrateWorkspacePreferences();
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function initAuth() {
      setIsLoading(true);

      if (!isSupabaseConfigured) {
        setUser(null);
        setIsAuthenticated(false);
        setAuthError("System configuration error: Supabase environment variables are missing.");
        setIsLoading(false);
        return;
      }

      try {
        const session = await authService.getSession();
        if (session && isMounted) {
          await loadUserProfile(session.user.id);
        } else if (isMounted) {
          originalSessionRef.current = null;
          writeStoredImpersonation(null);
          setImpersonation(null);
          setUser(null);
          setIsAuthenticated(false);
        }
      } catch (err: unknown) {
        console.error("Auth initialization error:", err);
        if (isMounted) {
          setUser(null);
          setIsAuthenticated(false);
          setAuthError("Failed to initialize authentication session.");
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    initAuth();

    const { unsubscribe } = authService.onAuthStateChange(async (userId) => {
      if (!isMounted) return;
      if (userId) {
        await loadUserProfile(userId);
      } else {
        setActiveInstituteId(null);
        originalSessionRef.current = null;
        writeStoredImpersonation(null);
        setUser(null);
        setIsAuthenticated(false);
        setImpersonation(null);
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [loadUserProfile]);

  const signIn = useCallback(async (identifier: string, password: string) => {
    setAuthError(null);
    originalSessionRef.current = null;
    writeStoredImpersonation(null);
    setImpersonation(null);

    const res = await authService.signIn(identifier, password);

    if (res.error || !res.user) {
      setAuthError(res.error || "Authentication failed.");
      return {
        success: false,
        error: res.error || "Authentication failed.",
        retryAfterSeconds: res.retryAfterSeconds,
      };
    }

    setActiveInstituteId(res.user.institute_id || null);
    setUser(res.user);
    setRole(res.user.role);
    setIsAuthenticated(true);
    return { success: true, role: res.user.role, user: res.user };
  }, []);

  const impersonateUser = useCallback(
    async (targetUserId: string) => {
      if (!user) {
        return { success: false, error: "Not signed in." };
      }

      const adminUserId = impersonation?.adminUserId || user.id;
      const adminName = impersonation?.adminName || user.full_name;
      const adminRole = impersonation?.adminRole || user.role;

      if (adminRole !== "admin") {
        return {
          success: false,
          error: "Only Owner and Admin accounts can switch user views.",
        };
      }

      const res = await authService.impersonateUser(targetUserId);
      if (res.error || !res.user) {
        return { success: false, error: res.error || "Failed to switch account." };
      }

      if (adminRole === "admin" && res.user.role === "admin") {
        return {
          success: false,
          error: "Admin accounts cannot switch into other Admin accounts.",
        };
      }

      if (!originalSessionRef.current && res.originalSession) {
        originalSessionRef.current = res.originalSession;
      }

      const nextImpersonation: ImpersonationState = {
        isActive: true,
        adminUserId,
        adminName,
        adminRole,
        targetUserId: res.user.id,
        targetName: res.user.full_name,
        targetRole: res.user.role,
        startedAt: new Date().toISOString(),
        mode: res.mode || "profile_override",
      };
      writeStoredImpersonation(nextImpersonation);
      invalidateQueryCache();
      setImpersonation(nextImpersonation);
      setActiveInstituteId(res.user.institute_id || user.institute_id || null);
      setUser(res.user);
      setRole(res.user.role);
      setIsAuthenticated(true);
      setAuthError(null);

      return { success: true, role: res.user.role };
    },
    [user, impersonation]
  );

  const exitImpersonation = useCallback(async () => {
    if (!impersonation) {
      return { success: false, error: "No active impersonation session." };
    }

    const savedImp = impersonation;
    const savedTokens = originalSessionRef.current || undefined;
    originalSessionRef.current = null;
    writeStoredImpersonation(null);
    invalidateQueryCache();
    setImpersonation(null);

    const res = await authService.restoreSession(savedTokens, savedImp.adminUserId);
    if (res.error || !res.user) {
      setUser(null);
      setIsAuthenticated(false);
      await authService.signOut();
      return { success: false, error: res.error || "Admin session expired. Please sign in again." };
    }

    setActiveInstituteId(res.user.institute_id || null);
    setUser(res.user);
    setRole(res.user.role);
    setIsAuthenticated(true);
    setAuthError(null);
    return { success: true };
  }, [impersonation]);

  const switchRole = useCallback(
    async (targetRole: UserRole) => {
      if (!user) {
        return { success: false, error: "Not signed in." };
      }

      const adminUserId = impersonation?.adminUserId || user.id;
      const adminName = impersonation?.adminName || user.full_name;
      const adminRole = impersonation?.adminRole || user.role;

      if (adminRole !== "admin") {
        return {
          success: false,
          error: "Only Owner and Admin accounts can switch workspace roles.",
        };
      }

      if (targetRole === adminRole) {
        if (impersonation) {
          const exitRes = await exitImpersonation();
          return { success: exitRes.success, role: adminRole, error: exitRes.error };
        }
        return { success: true, role: adminRole };
      }



      const currentSession = await authService.getSession();
      const targetRes = await authService.findUserForRoleSwitch(
        targetRole,
        adminUserId,
        adminName
      );

      if (targetRes.error || !targetRes.user) {
        return {
          success: false,
          error: targetRes.error || `Unable to switch to ${targetRole} view.`,
        };
      }

      if (
        !originalSessionRef.current &&
        currentSession?.access_token &&
        currentSession?.refresh_token
      ) {
        originalSessionRef.current = {
          access_token: currentSession.access_token,
          refresh_token: currentSession.refresh_token,
        };
      }

      const nextImpersonation: ImpersonationState = {
        isActive: true,
        adminUserId,
        adminName,
        adminRole,
        targetUserId: targetRes.user.id,
        targetName: targetRes.user.full_name,
        targetRole: targetRes.user.role,
        startedAt: new Date().toISOString(),
        mode: "profile_override",
      };

      writeStoredImpersonation(nextImpersonation);
      invalidateQueryCache();
      setImpersonation(nextImpersonation);
      setActiveInstituteId(targetRes.user.institute_id || user.institute_id || null);
      setUser(targetRes.user);
      setRole(targetRes.user.role);
      setIsAuthenticated(true);
      setAuthError(null);

      return { success: true, role: targetRes.user.role };
    },
    [user, impersonation, exitImpersonation]
  );

  const signOut = useCallback(async () => {
    setActiveInstituteId(null);
    originalSessionRef.current = null;
    writeStoredImpersonation(null);
    clearSensitiveLocalDrafts();
    setImpersonation(null);
    setUser(null);
    setIsAuthenticated(false);
    await authService.signOut();
  }, []);

  const clearError = useCallback(() => setAuthError(null), []);

  const value = useMemo(
    () => ({
      user,
      role,
      isAuthenticated,
      isLoading,
      authError,
      impersonation,
      signIn,
      impersonateUser,
      switchRole,
      exitImpersonation,
      signOut,
      clearError,
    }),
    [
      user,
      role,
      isAuthenticated,
      isLoading,
      authError,
      impersonation,
      signIn,
      impersonateUser,
      switchRole,
      exitImpersonation,
      signOut,
      clearError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
