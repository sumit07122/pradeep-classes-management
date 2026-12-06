/**
 * Persistent sliding-window & lockout rate limiter for authentication,
 * public form submissions, password mutations, and API dispatch actions.
 * Backed by sessionStorage + in-memory fallback so page reloads cannot
 * reset active brute-force lockouts.
 */

export interface RateLimitState {
  attempts: number[];
  lockoutUntil: number;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  remainingAttempts: number;
  retryAfterSeconds: number;
}

const memoryStore = new Map<string, RateLimitState>();
const STORAGE_PREFIX = "pc_rl_v1_";

function readState(key: string): RateLimitState {
  const storageKey = `${STORAGE_PREFIX}${key}`;
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      const raw = window.sessionStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.attempts)) {
          return {
            attempts: parsed.attempts.filter((n: any) => typeof n === "number"),
            lockoutUntil: typeof parsed.lockoutUntil === "number" ? parsed.lockoutUntil : 0,
          };
        }
      }
    }
  } catch {
    // Fall back to in-memory store
  }
  return memoryStore.get(storageKey) || { attempts: [], lockoutUntil: 0 };
}

function writeState(key: string, state: RateLimitState): void {
  const storageKey = `${STORAGE_PREFIX}${key}`;
  memoryStore.set(storageKey, state);
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.setItem(storageKey, JSON.stringify(state));
    }
  } catch {
    // Ignore quota errors
  }
}

export const rateLimiter = {
  /**
   * Check whether an action is currently locked out without recording a new attempt.
   */
  getStatus(
    key: string,
    maxAttempts = 5,
    windowMs = 60_000,
    now = Date.now()
  ): RateLimitCheckResult {
    const state = readState(key);
    if (state.lockoutUntil > now) {
      return {
        allowed: false,
        remainingAttempts: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((state.lockoutUntil - now) / 1000)),
      };
    }
    const recent = state.attempts.filter((ts) => now - ts < windowMs);
    return {
      allowed: recent.length < maxAttempts,
      remainingAttempts: Math.max(0, maxAttempts - recent.length),
      retryAfterSeconds: 0,
    };
  },

  /**
   * Record an attempt and enforce lockout if maxAttempts within windowMs is reached.
   */
  consume(
    key: string,
    options: { maxAttempts?: number; windowMs?: number; lockoutMs?: number; now?: number } = {}
  ): RateLimitCheckResult {
    const maxAttempts = options.maxAttempts ?? 5;
    const windowMs = options.windowMs ?? 60_000;
    const lockoutMs = options.lockoutMs ?? 30_000;
    const now = options.now ?? Date.now();

    const state = readState(key);
    if (state.lockoutUntil > now) {
      return {
        allowed: false,
        remainingAttempts: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((state.lockoutUntil - now) / 1000)),
      };
    }

    const recent = state.attempts.filter((ts) => now - ts < windowMs);
    if (recent.length >= maxAttempts) {
      const lockoutUntil = now + lockoutMs;
      writeState(key, { attempts: recent, lockoutUntil });
      return {
        allowed: false,
        remainingAttempts: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(lockoutMs / 1000)),
      };
    }

    const updated = [...recent, now];
    const isNowLocked = updated.length >= maxAttempts;
    const lockoutUntil = isNowLocked ? now + lockoutMs : 0;

    writeState(key, { attempts: updated, lockoutUntil });

    return {
      allowed: true,
      remainingAttempts: Math.max(0, maxAttempts - updated.length),
      retryAfterSeconds: isNowLocked ? Math.max(1, Math.ceil(lockoutMs / 1000)) : 0,
    };
  },

  /**
   * Reset rate-limit state for a key (e.g., after a successful sign-in).
   */
  reset(key: string): void {
    const storageKey = `${STORAGE_PREFIX}${key}`;
    memoryStore.delete(storageKey);
    try {
      if (typeof window !== "undefined" && window.sessionStorage) {
        window.sessionStorage.removeItem(storageKey);
      }
    } catch {
      // Ignore
    }
  },
};
