/**
 * Manager Account Registry & Detection Utility
 * Allows seamless provisioning and recognition of "Manager (Coaching Operations)" accounts
 * even when the underlying PostgreSQL database restricts public.app_role enum.
 */

export const MANAGER_DOMAIN = "manager.pradeepclasses.in";
const MANAGER_REGISTRY_KEY = "pc_registered_managers_v1";

const memoryManagerRegistry = new Set<string>();

export function clearManagerRegistry(): void {
  memoryManagerRegistry.clear();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(MANAGER_REGISTRY_KEY);
    } catch {
      // ignore
    }
  }
}

export function getRegisteredManagerIds(): Set<string> {
  const result = new Set<string>(memoryManagerRegistry);
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(MANAGER_REGISTRY_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          arr.forEach((id) => result.add(id));
        }
      }
    } catch {
      // ignore
    }
  }
  return result;
}

export function registerManagerUser(userId: string, email?: string): void {
  if (!userId) return;
  memoryManagerRegistry.add(userId);
  if (email) memoryManagerRegistry.add(email.toLowerCase());
  if (typeof window !== "undefined") {
    try {
      const current = getRegisteredManagerIds();
      window.localStorage.setItem(MANAGER_REGISTRY_KEY, JSON.stringify(Array.from(current)));
    } catch {
      // Ignore storage quota errors
    }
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
