const REMEMBER_STORAGE_KEY = "pc_remembered_login_v1";
const OBFS_KEY = "PradeepClassesMathuraERP2026";

export interface RememberedLoginData {
  identifier: string;
  password: string;
  rememberMe: boolean;
}

function xorTransform(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i) ^ OBFS_KEY.charCodeAt(i % OBFS_KEY.length);
    out += String.fromCharCode(code);
  }
  return out;
}

function encodePayload(raw: string): string {
  try {
    const xored = xorTransform(raw);
    return btoa(encodeURIComponent(xored));
  } catch {
    return "";
  }
}

function decodePayload(encoded: string): string {
  try {
    const xored = decodeURIComponent(atob(encoded));
    return xorTransform(xored);
  } catch {
    return "";
  }
}

export function saveRememberedLogin(identifier: string, password: string): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const payload = JSON.stringify({
      identifier: identifier.trim(),
      password,
      rememberMe: true,
      savedAt: Date.now(),
    });
    window.localStorage.setItem(REMEMBER_STORAGE_KEY, encodePayload(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function getRememberedLogin(): RememberedLoginData {
  if (typeof window === "undefined" || !window.localStorage) {
    return { identifier: "", password: "", rememberMe: true };
  }
  try {
    const raw = window.localStorage.getItem(REMEMBER_STORAGE_KEY);
    if (!raw) {
      return { identifier: "", password: "", rememberMe: true };
    }
    const decoded = decodePayload(raw);
    if (!decoded) {
      return { identifier: "", password: "", rememberMe: true };
    }
    const parsed = JSON.parse(decoded);
    return {
      identifier: typeof parsed?.identifier === "string" ? parsed.identifier : "",
      password: typeof parsed?.password === "string" ? parsed.password : "",
      rememberMe: Boolean(parsed?.rememberMe ?? true),
    };
  } catch {
    return { identifier: "", password: "", rememberMe: true };
  }
}

export function clearRememberedLogin(): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.removeItem(REMEMBER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
