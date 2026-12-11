/**
 * Phase 7 — Production-Grade Client Error Monitoring & Sanitization Engine
 *
 * Captures uncaught runtime errors, unhandled promise rejections, and React
 * ErrorBoundary exceptions with:
 * - Deterministic fingerprinting and duplicate suppression
 * - Strict PII & credential redaction (JWTs, Bearer tokens, API keys, passwords)
 * - Bounded in-memory + sessionStorage ring buffer (max 50 entries)
 * - Non-blocking optional sink callback (e.g., security audit log reporting)
 */

export type ErrorSeverity = "fatal" | "error" | "warning";

export type ErrorSource =
  | "error_boundary"
  | "window_error"
  | "unhandled_rejection"
  | "service_layer"
  | "manual";

export interface MonitoredErrorEvent {
  id: string;
  fingerprint: string;
  timestamp: string;
  severity: ErrorSeverity;
  source: ErrorSource;
  message: string;
  stack?: string;
  componentStack?: string;
  route?: string;
  occurrenceCount: number;
  context?: Record<string, unknown>;
}

export interface RecordErrorOptions {
  severity?: ErrorSeverity;
  source?: ErrorSource;
  componentStack?: string;
  route?: string;
  context?: Record<string, unknown>;
}

const MAX_ERROR_BUFFER = 50;
const SESSION_STORAGE_KEY = "pc_error_monitor_buffer_v1";

let errorBuffer: MonitoredErrorEvent[] = [];
let globalListenersAttached = false;
let externalErrorSink: ((event: MonitoredErrorEvent) => void | Promise<void>) | null = null;

/**
 * Redacts sensitive tokens, JWTs, API keys, and passwords from error strings or stack traces.
 */
export function sanitizeErrorText(input: unknown): string {
  if (input === null || input === undefined) return "";
  const raw = typeof input === "string" ? input : String(input);

  return raw
    // Redact Bearer tokens
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED_TOKEN]")
    // Redact JWT strings (eyJ...)
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "[REDACTED_JWT]")
    // Redact Supabase service_role / anon key assignments or query params
    .replace(/(apikey|token|password|secret|authorization)\s*[:=]\s*["']?[^"'\s&]+["']?/gi, "$1=[REDACTED]")
    // Limit excessive length
    .slice(0, 2000);
}

/**
 * Recursively sanitizes a context object so secrets are never persisted in error logs.
 */
export function sanitizeErrorContext(
  context?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!context || typeof context !== "object") return undefined;
  const sanitized: Record<string, unknown> = {};
  const sensitiveKeyPattern = /password|secret|token|apikey|authorization|cookie|session/i;

  for (const [key, value] of Object.entries(context)) {
    if (sensitiveKeyPattern.test(key)) {
      sanitized[key] = "[REDACTED]";
    } else if (typeof value === "string") {
      sanitized[key] = sanitizeErrorText(value);
    } else if (typeof value === "number" || typeof value === "boolean" || value === null) {
      sanitized[key] = value;
    } else if (Array.isArray(value)) {
      sanitized[key] = value.slice(0, 20).map((item) =>
        typeof item === "string" ? sanitizeErrorText(item) : item
      );
    } else if (typeof value === "object") {
      sanitized[key] = sanitizeErrorContext(value as Record<string, unknown>);
    }
  }
  return sanitized;
}

/**
 * Computes a deterministic, collision-resistant fingerprint for deduplicating repeated errors.
 */
export function computeErrorFingerprint(
  message: string,
  source: ErrorSource = "manual",
  stack?: string
): string {
  const cleanMsg = sanitizeErrorText(message).trim();
  const rawStackLine = stack
    ? sanitizeErrorText(stack)
        .split("\n")
        .map((l) => l.trim())
        .find((l) => l.startsWith("at ")) || ""
    : "";
  // Normalize line:col numbers so repeated errors from the same module/caller share a fingerprint
  const firstStackLine = rawStackLine.replace(/:\d+:\d+(\)?)$/, "$1");
  const raw = `${source}|${cleanMsg}|${firstStackLine}`;

  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `err_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function persistBufferToSession(): void {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(errorBuffer));
    }
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function loadBufferFromSession(): void {
  try {
    if (typeof window !== "undefined" && window.sessionStorage && errorBuffer.length === 0) {
      const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          errorBuffer = parsed.slice(0, MAX_ERROR_BUFFER);
        }
      }
    }
  } catch {
    // Ignore parse errors
  }
}

/**
 * Registers an optional sink callback invoked when new fatal/error events occur.
 */
export function setExternalErrorSink(
  sink: ((event: MonitoredErrorEvent) => void | Promise<void>) | null
): void {
  externalErrorSink = sink;
}

/**
 * Records an error into the monitored ring buffer with deduplication and sanitization.
 */
export function recordMonitoredError(
  errorOrMessage: unknown,
  options: RecordErrorOptions = {}
): MonitoredErrorEvent {
  loadBufferFromSession();

  const rawMessage =
    errorOrMessage instanceof Error
      ? errorOrMessage.message
      : typeof errorOrMessage === "string"
      ? errorOrMessage
      : (errorOrMessage as any)?.message || String(errorOrMessage || "Unknown application error");

  const rawStack =
    errorOrMessage instanceof Error
      ? errorOrMessage.stack
      : typeof (errorOrMessage as any)?.stack === "string"
      ? (errorOrMessage as any).stack
      : undefined;

  const source: ErrorSource = options.source || "manual";
  const severity: ErrorSeverity =
    options.severity || (source === "error_boundary" ? "fatal" : "error");
  const message = sanitizeErrorText(rawMessage) || "Unknown application error";
  const stack = rawStack ? sanitizeErrorText(rawStack) : undefined;
  const componentStack = options.componentStack
    ? sanitizeErrorText(options.componentStack)
    : undefined;
  const route =
    options.route ||
    (typeof window !== "undefined" && window.location ? window.location.pathname : "/");

  const fingerprint = computeErrorFingerprint(message, source, stack);
  const nowIso = new Date().toISOString();

  // Deduplicate if the same fingerprint already exists in the buffer
  const existingIndex = errorBuffer.findIndex((item) => item.fingerprint === fingerprint);
  if (existingIndex !== -1) {
    const existing = errorBuffer[existingIndex];
    const updated: MonitoredErrorEvent = {
      ...existing,
      timestamp: nowIso,
      occurrenceCount: existing.occurrenceCount + 1,
      route,
      context: sanitizeErrorContext(options.context) ?? existing.context,
    };
    errorBuffer.splice(existingIndex, 1);
    errorBuffer.unshift(updated);
    persistBufferToSession();
    return updated;
  }

  const event: MonitoredErrorEvent = {
    id: `${fingerprint}_${Date.now().toString(36)}`,
    fingerprint,
    timestamp: nowIso,
    severity,
    source,
    message,
    stack,
    componentStack,
    route,
    occurrenceCount: 1,
    context: sanitizeErrorContext(options.context),
  };

  errorBuffer.unshift(event);
  if (errorBuffer.length > MAX_ERROR_BUFFER) {
    errorBuffer = errorBuffer.slice(0, MAX_ERROR_BUFFER);
  }
  persistBufferToSession();

  if (externalErrorSink) {
    try {
      Promise.resolve(externalErrorSink(event)).catch(() => {});
    } catch {
      // Never throw inside error monitor
    }
  }

  return event;
}

/**
 * Returns a snapshot of the current monitored error buffer (most recent first).
 */
export function getMonitoredErrors(): MonitoredErrorEvent[] {
  loadBufferFromSession();
  return [...errorBuffer];
}

/**
 * Clears all monitored errors from memory and sessionStorage.
 */
export function clearMonitoredErrors(): void {
  errorBuffer = [];
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

/**
 * Returns health metrics summarized from the error monitoring buffer.
 */
export function getErrorMonitoringSummary(): {
  totalUniqueErrors: number;
  totalOccurrences: number;
  fatalCount: number;
  lastErrorAt: string | null;
  healthy: boolean;
} {
  loadBufferFromSession();
  const totalUniqueErrors = errorBuffer.length;
  const totalOccurrences = errorBuffer.reduce((sum, e) => sum + e.occurrenceCount, 0);
  const fatalCount = errorBuffer.filter((e) => e.severity === "fatal").length;
  const lastErrorAt = errorBuffer[0]?.timestamp || null;
  return {
    totalUniqueErrors,
    totalOccurrences,
    fatalCount,
    lastErrorAt,
    healthy: fatalCount === 0,
  };
}

/**
 * Attaches global window `error` and `unhandledrejection` listeners once per session.
 * Ignores benign browser noise (ResizeObserver loop, blocked WebSocket HMR in sandbox).
 */
export function initGlobalErrorMonitoring(): void {
  if (globalListenersAttached || typeof window === "undefined") {
    return;
  }
  globalListenersAttached = true;
  loadBufferFromSession();

  const isBenignBrowserNoise = (msg: string): boolean => {
    const lower = msg.toLowerCase();
    return (
      lower.includes("resizeobserver loop") ||
      lower.includes("websocket") ||
      lower.includes("vite") ||
      lower.includes("favicon.ico")
    );
  };

  window.addEventListener("error", (event: ErrorEvent) => {
    const msg = event?.error?.message || event?.message || "";
    if (!msg || isBenignBrowserNoise(msg)) return;
    recordMonitoredError(event.error || msg, {
      source: "window_error",
      severity: "error",
      context: {
        filename: event.filename || undefined,
        lineno: event.lineno || undefined,
        colno: event.colno || undefined,
      },
    });
  });

  window.addEventListener("unhandledrejection", (event: PromiseRejectionEvent) => {
    const reason = event?.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === "string"
        ? reason
        : reason?.message || String(reason || "");
    if (!msg || isBenignBrowserNoise(msg)) return;
    recordMonitoredError(reason || msg, {
      source: "unhandled_rejection",
      severity: "error",
    });
  });
}
