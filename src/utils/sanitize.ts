/**
 * Shared input, URL, HTML, and CSV sanitization helpers to prevent XSS,
 * unsafe URI schemes, and spreadsheet formula injection.
 */

export function sanitizeText(value?: string | null, maxLength = 500): string {
  if (!value) return "";
  // Strip ASCII control chars (keep newlines/tabs cleanly) and angle brackets
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, maxLength);
}

export function sanitizePhone(value?: string | null): string {
  if (!value) return "";
  return String(value).replace(/[^\d+\-\s()]/g, "").trim().slice(0, 25);
}

export function sanitizeSafeUrl(url?: string | null): string {
  if (!url) return "#";
  const trimmed = String(url).trim();
  if (!trimmed) return "#";
  // Allow safe relative paths
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return "#";
  }
  return "#";
}

export function escapeHtml(value?: string | null): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Neutralizes CSV/Excel formula injection (cells starting with =, +, -, @, tab, CR)
 */
export function sanitizeCsvCell(value?: string | number | boolean | null): string {
  if (value === undefined || value === null) return '""';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}
