import React, { createContext, useEffect, useState, useMemo, useCallback } from "react";
import { isSupabaseConfigured } from "../lib/env";
import { authService } from "../services/authService";
import { settingsService } from "../services/settingsService";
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
    return raw ? (JSON.parse(raw) as ImpersonationState) : null;
  } catch {
    return null;
  }
}

function writeStoredImpersonation(state: ImpersonationState | null): void {
  try {
    if (typeof window === "undefined") return;
    if (state) {
      window.sessionStorage.setItem(IMPERSONATION_STORAGE_KEY, JSON.stringify(state));
    } else {
      window.sessionStorage.removeItem(IMPERSONATION_STORAGE_KEY);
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

  // Fail-closed profile loader that respects active impersonation / role override state
  const loadUserProfile = useCallback(async (sessionUserId: string) => {
    const activeImp = readStoredImpersonation();
    const effectiveUserId =
      activeImp?.targetUserId &&
      (activeImp.mode === "profile_override" || activeImp.adminUserId === sessionUserId)
        ? activeImp.targetUserId
        : sessionUserId;

    const res = await authService.getUserProfile(effectiveUserId);

    // If synthetic role preview (same userId as admin, different targetRole)
    if (
      activeImp &&
      activeImp.targetUserId === sessionUserId &&
      activeImp.adminUserId === sessionUserId &&
      res.profile
    ) {
      const previewProfile: UserProfile = {
        ...res.profile,
        full_name: activeImp.targetName || res.profile.full_name,
        role: activeImp.targetRole,
      };
      setUser(previewProfile);
      setRole(activeImp.targetRole);
      setIsAuthenticated(true);
      setAuthError(null);
      void settingsService.hydrateWorkspacePreferences();
      return;
    }

    if (res.notProvisioned) {
      setUser(null);
      setIsAuthenticated(false);
      setAuthError(
        "Access denied: No institute profile has been provisioned for this authenticated user. Contact institute owner."
      );
      await authService.signOut();
      return;
    }

    if (res.error || !res.profile) {
      setUser(null);
      setIsAuthenticated(false);
      setAuthError(
        `Database authorization error: ${res.error || "Unable to retrieve profile permissions."}`
      );
      await authService.signOut();
      return;
    }

    setUser(res.profile);
    setRole(res.profile.role);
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
          writeStoredImpersonation(null);
          setImpersonation(null);
          setUser(null);
          setIsAuthenticated(false);
        }
      } catch (err: any) {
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

      if (adminRole !== "owner" && adminRole !== "admin") {
        return {
          success: false,
          error: "Only Owner and Admin accounts can switch user views.",
        };
      }

      const res = await authService.impersonateUser(targetUserId);
      if (res.error || !res.user) {
        return { success: false, error: res.error || "Failed to switch account." };
      }

      if (adminRole === "admin" && (res.user.role === "owner" || res.user.role === "admin")) {
        return {
          success: false,
          error: "Admin accounts can only switch into Accountant, Teacher, or Student accounts.",
        };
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
        originalSession: impersonation?.originalSession || res.originalSession,
      };
      writeStoredImpersonation(nextImpersonation);
      setImpersonation(nextImpersonation);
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
    writeStoredImpersonation(null);
    setImpersonation(null);

    const res = await authService.restoreSession(
      savedImp.originalSession,
      savedImp.adminUserId
    );
    if (res.error || !res.user) {
      setUser(null);
      setIsAuthenticated(false);
      await authService.signOut();
      return { success: false, error: res.error || "Admin session expired." };
    }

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

      if (adminRole !== "owner" && adminRole !== "admin") {
        return {
          success: false,
          error: "Only Owner and Admin accounts can switch workspace roles.",
        };
      }

      // If switching back to original admin/owner role, exit impersonation cleanly
      if (targetRole === adminRole) {
        if (impersonation) {
          const exitRes = await exitImpersonation();
          return { success: exitRes.success, role: adminRole, error: exitRes.error };
        }
        return { success: true, role: adminRole };
      }

      if (adminRole === "admin" && targetRole === "owner") {
        return {
          success: false,
          error: "Admin accounts cannot switch into Owner role.",
        };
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
        originalSession:
          impersonation?.originalSession ||
          (currentSession?.access_token && currentSession?.refresh_token
            ? {
                access_token: currentSession.access_token,
                refresh_token: currentSession.refresh_token,
              }
            : undefined),
      };

      writeStoredImpersonation(nextImpersonation);
      setImpersonation(nextImpersonation);
      setUser(targetRes.user);
      setRole(targetRes.user.role);
      setIsAuthenticated(true);
      setAuthError(null);

      return { success: true, role: targetRes.user.role };
    },
    [user, impersonation, exitImpersonation]
  );

  const signOut = useCallback(async () => {
    writeStoredImpersonation(null);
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
