/**
 * Manager Account Registry & Detection Utility
 * Allows seamless provisioning and recognition of "Manager (Coaching Operations)" accounts
 * even when the underlying PostgreSQL database restricts public.app_role enum.
 */

const MANAGER_REGISTRY_KEY = "pc_registered_managers_v1";

export function getRegisteredManagerIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(MANAGER_REGISTRY_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

export function registerManagerUser(userId: string, email?: string): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    const current = getRegisteredManagerIds();
    current.add(userId);
    if (email) current.add(email.toLowerCase());
    window.localStorage.setItem(MANAGER_REGISTRY_KEY, JSON.stringify(Array.from(current)));
  } catch {
    // Ignore storage quota errors
  }
}

export function isManagerAccount(userId?: string, email?: string): boolean {
  if (email) {
    const lower = email.toLowerCase().trim();
    if (
      lower.includes("@manager.") ||
      lower.endsWith(".manager@pradeepclasses.in") ||
      lower.startsWith("manager@") ||
      lower.includes("+manager@") ||
      lower === "manager"
    ) {
      return true;
    }
  }
  if (!userId) return false;
  const managers = getRegisteredManagerIds();
  return managers.has(userId) || (email ? managers.has(email.toLowerCase()) : false);
}
