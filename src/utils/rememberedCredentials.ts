const REMEMBER_ID_STORAGE_KEY = "pc_remembered_login_id_v1";
const LEGACY_STORAGE_KEY = "pc_remembered_login_v1";

export interface RememberedLoginData {
  identifier: string;
  rememberMe: boolean;
}

/**
 * Stores ONLY the non-secret login identifier (never passwords)
 * and deletes any legacy v1 key that may have stored credentials.
 */
export function saveRememberedLogin(identifier: string): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    const cleaned = identifier.trim();
    if (!cleaned) {
      window.localStorage.removeItem(REMEMBER_ID_STORAGE_KEY);
      return;
    }
    const payload = JSON.stringify({
      identifier: cleaned,
      rememberMe: true,
      savedAt: Date.now(),
    });
    window.localStorage.setItem(REMEMBER_ID_STORAGE_KEY, payload);
  } catch {
    // Ignore storage quota errors
  }
}

export function getRememberedLogin(): RememberedLoginData {
  if (typeof window === "undefined" || !window.localStorage) {
    return { identifier: "", rememberMe: true };
  }
  try {
    // Purge legacy key that previously stored obfuscated passwords
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    const raw = window.localStorage.getItem(REMEMBER_ID_STORAGE_KEY);
    if (!raw) {
      return { identifier: "", rememberMe: false };
    }
    const parsed = JSON.parse(raw);
    return {
      identifier: typeof parsed?.identifier === "string" ? parsed.identifier : "",
      rememberMe: Boolean(parsed?.rememberMe ?? Boolean(parsed?.identifier)),
    };
  } catch {
    return { identifier: "", rememberMe: false };
  }
}

export function clearRememberedLogin(): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    window.localStorage.removeItem(REMEMBER_ID_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
