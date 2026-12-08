import React, { createContext, useEffect, useState, useMemo, useCallback } from "react";
import { isSupabaseConfigured } from "../lib/env";
import { authService } from "../services/authService";
import { settingsService } from "../services/settingsService";
import type { UserProfile, UserRole } from "../types";

export interface ImpersonationState {
  adminName: string;
  adminRole: UserRole;
  targetName: string;
  targetRole: UserRole;
  originalSession: {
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

  // Fail-closed profile loader
  const loadUserProfile = useCallback(async (userId: string) => {
    const res = await authService.getUserProfile(userId);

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
      if (impersonation) {
        return { success: false, error: "Already in an active Login-As session. Exit first before switching." };
      }

      const adminName = user.full_name;
      const adminRole = user.role;

      const res = await authService.impersonateUser(targetUserId);
      if (res.error || !res.user || !res.originalSession) {
        return { success: false, error: res.error || "Failed to switch account." };
      }

      const nextImpersonation: ImpersonationState = {
        adminName,
        adminRole,
        targetName: res.user.full_name,
        targetRole: res.user.role,
        originalSession: res.originalSession,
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

    const res = await authService.restoreSession(impersonation.originalSession);
    if (res.error || !res.user) {
      writeStoredImpersonation(null);
      setImpersonation(null);
      setUser(null);
      setIsAuthenticated(false);
      await authService.signOut();
      return { success: false, error: res.error || "Admin session expired." };
    }

    writeStoredImpersonation(null);
    setImpersonation(null);
    setUser(res.user);
    setRole(res.user.role);
    setIsAuthenticated(true);
    setAuthError(null);
    return { success: true };
  }, [impersonation]);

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
      exitImpersonation,
      signOut,
      clearError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
