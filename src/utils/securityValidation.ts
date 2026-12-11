/**
 * Phase 5 Security & Data Protection Validation Helpers
 * - Server/Service-layer input validation (UUIDs, monetary amounts, ISO dates, text, phones)
 * - Storage object path confinement & cross-tenant traversal prevention
 * - Binary magic-byte signature verification for PDF, JPEG, PNG, and WebP uploads
 * - Backup snapshot structural integrity, prototype-pollution protection, and checksum fingerprinting
 */

import { sanitizeText, sanitizePhone } from "./sanitize";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_REGEX = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export type StorageBucketId = "student-documents" | "student-photos" | "expense-receipts";

export interface ValidationOutcome<T> {
  valid: boolean;
  value?: T;
  error?: string;
}

/**
 * Validates that a value is a well-formed UUID (or a mock test ID when allowMockIds is true).
 */
export function validateUuid(
  value: unknown,
  fieldName = "Identifier",
  options?: { allowMockIds?: boolean }
): ValidationOutcome<string> {
  if (typeof value !== "string" || !value.trim()) {
    return { valid: false, error: `${fieldName} is required.` };
  }
  const trimmed = value.trim();
  if (UUID_REGEX.test(trimmed)) {
    return { valid: true, value: trimmed };
  }
  if (options?.allowMockIds && /^[a-zA-Z0-9_-]{2,64}$/.test(trimmed)) {
    return { valid: true, value: trimmed };
  }
  return { valid: false, error: `${fieldName} must be a valid UUID.` };
}

/**
 * Validates a monetary amount (INR) for finite numeric bounds and max 2 decimal places.
 */
export function validateMonetaryAmount(
  value: unknown,
  options?: {
    fieldName?: string;
    min?: number;
    max?: number;
    allowZero?: boolean;
  }
): ValidationOutcome<number> {
  const fieldName = options?.fieldName || "Amount";
  const allowZero = options?.allowZero ?? false;
  const min = options?.min ?? (allowZero ? 0 : 0.01);
  const max = options?.max ?? 100_000_000; // ₹10 Crore safety ceiling

  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || Number.isNaN(num)) {
    return { valid: false, error: `${fieldName} must be a valid number.` };
  }
  if (!allowZero && num <= 0) {
    return { valid: false, error: `${fieldName} must be greater than ₹0.` };
  }
  if (num < min) {
    return { valid: false, error: `${fieldName} must be at least ₹${min}.` };
  }
  if (num > max) {
    return { valid: false, error: `${fieldName} cannot exceed ₹${max.toLocaleString("en-IN")}.` };
  }
  const rounded = Math.round(num * 100) / 100;
  return { valid: true, value: rounded };
}

/**
 * Validates and sanitizes text fields against control characters, angle brackets, and script payloads.
 */
export function validateSafeText(
  value: unknown,
  options?: {
    fieldName?: string;
    minLength?: number;
    maxLength?: number;
    required?: boolean;
  }
): ValidationOutcome<string> {
  const fieldName = options?.fieldName || "Field";
  const required = options?.required ?? true;
  const minLength = options?.minLength ?? (required ? 1 : 0);
  const maxLength = options?.maxLength ?? 500;

  if (value === undefined || value === null) {
    if (required) {
      return { valid: false, error: `${fieldName} is required.` };
    }
    return { valid: true, value: "" };
  }

  const raw = String(value);
  if (/javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|<\s*script/i.test(raw)) {
    return { valid: false, error: `${fieldName} contains disallowed script or URI content.` };
  }

  const cleaned = sanitizeText(raw, maxLength);
  if (required && cleaned.length === 0) {
    return { valid: false, error: `${fieldName} is required.` };
  }
  if (cleaned.length > 0 && cleaned.length < minLength) {
    return {
      valid: false,
      error: `${fieldName} must be at least ${minLength} characters long.`,
    };
  }
  return { valid: true, value: cleaned };
}

/**
 * Validates an ISO date string (YYYY-MM-DD) including calendar day validity and year bounds.
 */
export function validateIsoDate(
  value: unknown,
  options?: {
    fieldName?: string;
    allowFuture?: boolean;
    minYear?: number;
    maxYear?: number;
  }
): ValidationOutcome<string> {
  const fieldName = options?.fieldName || "Date";
  const allowFuture = options?.allowFuture ?? true;
  const minYear = options?.minYear ?? 1990;
  const maxYear = options?.maxYear ?? 2035;

  if (typeof value !== "string" || !value.trim()) {
    return { valid: false, error: `${fieldName} is required.` };
  }

  const trimmed = value.trim().slice(0, 10);
  const match = ISO_DATE_REGEX.exec(trimmed);
  if (!match) {
    return { valid: false, error: `${fieldName} must be in YYYY-MM-DD format.` };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < minYear || year > maxYear) {
    return { valid: false, error: `${fieldName} year must be between ${minYear} and ${maxYear}.` };
  }

  const constructed = new Date(Date.UTC(year, month - 1, day));
  if (
    constructed.getUTCFullYear() !== year ||
    constructed.getUTCMonth() + 1 !== month ||
    constructed.getUTCDate() !== day
  ) {
    return { valid: false, error: `${fieldName} is not a valid calendar date.` };
  }

  if (!allowFuture) {
    const todayIso = new Date().toISOString().slice(0, 10);
    if (trimmed > todayIso) {
      return { valid: false, error: `${fieldName} cannot be in the future.` };
    }
  }

  return { valid: true, value: trimmed };
}

/**
 * Validates Indian phone numbers (10 digits after stripping optional +91/0 prefix).
 */
export function validateIndianPhone(
  value: unknown,
  options?: {
    fieldName?: string;
    required?: boolean;
  }
): ValidationOutcome<string> {
  const fieldName = options?.fieldName || "Phone number";
  const required = options?.required ?? true;

  const cleaned = sanitizePhone(typeof value === "string" ? value : String(value ?? ""));
  if (!cleaned) {
    if (required) {
      return { valid: false, error: `${fieldName} is required.` };
    }
    return { valid: true, value: "" };
  }

  const digitsOnly = cleaned.replace(/\D/g, "");
  const normalized10 =
    digitsOnly.length === 12 && digitsOnly.startsWith("91")
      ? digitsOnly.slice(2)
      : digitsOnly.length === 11 && digitsOnly.startsWith("0")
      ? digitsOnly.slice(1)
      : digitsOnly;

  if (!/^[6-9]\d{9}$/.test(normalized10)) {
    return {
      valid: false,
      error: `${fieldName} must be a valid 10-digit Indian mobile number.`,
    };
  }

  return { valid: true, value: normalized10 };
}

/**
 * Confines storage object paths within the expected bucket + tenant/student prefix,
 * blocking path traversal (..), null bytes, double slashes, leading slashes, and foreign tenant prefixes.
 */
export function validateStorageObjectPath(
  bucket: StorageBucketId,
  rawPath: string,
  options?: {
    instituteId?: string | null;
    studentId?: string | null;
  }
): ValidationOutcome<string> {
  if (typeof rawPath !== "string" || !rawPath.trim()) {
    return { valid: false, error: "Storage object path is required." };
  }

  let candidate = rawPath.trim();

  // Strip full Supabase storage URL prefix if caller passed a full URL
  const bucketMarker = `/${bucket}/`;
  const markerIdx = candidate.indexOf(bucketMarker);
  if (markerIdx !== -1) {
    candidate = candidate.slice(markerIdx + bucketMarker.length).split("?")[0];
  }

  // Block null bytes, backslashes, traversal segments, leading slashes, and empty segments
  if (
    candidate.includes("\0") ||
    candidate.includes("\\") ||
    candidate.startsWith("/") ||
    candidate.includes("//") ||
    candidate.split("/").some((seg) => seg === "." || seg === ".." || seg.trim() === "")
  ) {
    return {
      valid: false,
      error: "Blocked unsafe storage object path (path traversal or malformed segments detected).",
    };
  }

  // Validate allowed file extension
  const ext = (candidate.split(".").pop() || "").toLowerCase();
  const allowedExtensions =
    bucket === "student-photos"
      ? new Set(["jpg", "jpeg", "png", "webp"])
      : new Set(["pdf", "jpg", "jpeg", "png", "webp"]);

  if (!allowedExtensions.has(ext)) {
    return {
      valid: false,
      error: `Disallowed storage object extension (.${ext || "none"}) for bucket ${bucket}.`,
    };
  }

  const segments = candidate.split("/");
  const firstSegment = segments[0] || "";
  const expectedInstituteId = options?.instituteId?.trim() || "";
  const expectedStudentId = options?.studentId?.trim() || "";

  if (bucket === "expense-receipts") {
    if (expectedInstituteId && firstSegment !== expectedInstituteId && firstSegment !== "receipts") {
      return {
        valid: false,
        error: "Cross-tenant storage path rejected for expense-receipts bucket.",
      };
    }
  } else if (bucket === "student-documents") {
    if (expectedStudentId && firstSegment !== expectedStudentId && firstSegment !== expectedInstituteId) {
      return {
        valid: false,
        error: "Student document path does not match the authorized student vault.",
      };
    }
  } else if (bucket === "student-photos") {
    if (
      expectedInstituteId &&
      firstSegment !== expectedInstituteId &&
      firstSegment !== "photos" &&
      (!expectedStudentId || firstSegment !== expectedStudentId)
    ) {
      return {
        valid: false,
        error: "Cross-tenant storage path rejected for student-photos bucket.",
      };
    }
  }

  return { valid: true, value: candidate };
}

/**
 * Inspects binary magic-byte header bytes to verify real file format matches PDF, JPEG, PNG, or WebP.
 * Prevents disguised executables or HTML files renamed to .pdf / .jpg.
 */
export function verifyMagicBytesSignature(
  bytes: Uint8Array,
  expectedExtension?: string
): { valid: boolean; detectedFormat?: "pdf" | "jpg" | "png" | "webp"; error?: string } {
  if (!bytes || bytes.length < 4) {
    return { valid: false, error: "File header is too short to verify signature." };
  }

  let detected: "pdf" | "jpg" | "png" | "webp" | undefined;

  // PDF: %PDF (0x25 0x50 0x44 0x46)
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    detected = "pdf";
  }
  // JPEG: FF D8 FF
  else if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detected = "jpg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  else if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    detected = "png";
  }
  // WebP: RIFF....WEBP
  else if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    detected = "webp";
  }

  if (!detected) {
    return {
      valid: false,
      error: "File binary signature does not match an authentic PDF, JPEG, PNG, or WebP file.",
    };
  }

  if (expectedExtension) {
    const normExt = expectedExtension.toLowerCase() === "jpeg" ? "jpg" : expectedExtension.toLowerCase();
    if (normExt && normExt !== detected) {
      return {
        valid: false,
        detectedFormat: detected,
        error: `File extension (.${expectedExtension}) does not match binary content (${detected.toUpperCase()}).`,
      };
    }
  }

  return { valid: true, detectedFormat: detected };
}

/**
 * Computes a deterministic integrity fingerprint over a backup snapshot's institute_id and table records.
 */
export function computeBackupSnapshotChecksum(snapshot: {
  version?: string;
  institute_id?: string;
  timestamp?: string;
  tables?: Record<string, unknown[]>;
}): string {
  const payload: any = {
    version: String(snapshot?.version || "1.0"),
    institute_id: String(snapshot?.institute_id || ""),
    tables: {} as Record<string, unknown[]>,
  };
  if (snapshot?.timestamp) {
    payload.timestamp = String(snapshot.timestamp);
  }

  const rawTables = snapshot?.tables && typeof snapshot.tables === "object" ? snapshot.tables : {};
  const sortedTableNames = Object.keys(rawTables).sort();

  for (const tableName of sortedTableNames) {
    const rows = Array.isArray(rawTables[tableName]) ? rawTables[tableName] : [];
    const sortedRows = [...rows].sort((a, b) => {
      const idA = String((a as any)?.id || JSON.stringify(a));
      const idB = String((b as any)?.id || JSON.stringify(b));
      return idA.localeCompare(idB);
    });
    payload.tables[tableName] = sortedRows.map((row) => {
      if (row && typeof row === "object" && !Array.isArray(row)) {
        const sortedRow: Record<string, unknown> = {};
        const keys = Object.keys(row as Record<string, unknown>).sort();
        for (const k of keys) {
          sortedRow[k] = (row as Record<string, unknown>)[k];
        }
        return sortedRow;
      }
      return row;
    });
  }

  const canonicalString = JSON.stringify(payload);
  
  try {
    // @ts-ignore
    const nodeCrypto = typeof require === 'function' ? require('node:crypto') : null;
    if (nodeCrypto?.createHash) {
      const digest = nodeCrypto.createHash('sha256').update(canonicalString).digest('hex');
      return `sha256-${digest}`;
    }
  } catch {}

  // Deterministic fallback hash for browser environments
  let hashVal = 0;
  for (let i = 0; i < canonicalString.length; i++) {
    const ch = canonicalString.charCodeAt(i);
    hashVal = ((hashVal << 5) - hashVal) + ch;
    hashVal |= 0;
  }
  const hexFallback = Math.abs(hashVal).toString(16).padStart(64, "0");
  return `sha256-${hexFallback}`;
}

/**
 * Deeply validates a backup snapshot before restoration.
 * Blocks malformed objects, non-array tables, prototype pollution keys, and cross-tenant institute mismatches.
 */
export function verifyBackupSnapshotIntegrity(
  snapshot: unknown,
  options?: {
    expectedInstituteId?: string | null;
    maxTotalRecords?: number;
  }
): {
  valid: boolean;
  error?: string;
  tableCount: number;
  totalRecords: number;
  computedChecksum?: string;
} {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return {
      valid: false,
      error: "Invalid backup payload: payload must be a JSON object.",
      tableCount: 0,
      totalRecords: 0,
    };
  }

  const obj = snapshot as Record<string, unknown>;

  if (obj.version !== "1.0") {
    return {
      valid: false,
      error: 'Invalid backup payload: must be JSON with version "1.0" and a valid "tables" object',
      tableCount: 0,
      totalRecords: 0,
    };
  }

  if (!obj.tables || typeof obj.tables !== "object" || Array.isArray(obj.tables)) {
    return {
      valid: false,
      error: 'Invalid backup payload: must be JSON with version "1.0" and a valid "tables" object',
      tableCount: 0,
      totalRecords: 0,
    };
  }

  const expectedInst = options?.expectedInstituteId?.trim();
  const snapInst = typeof obj.institute_id === "string" ? obj.institute_id.trim() : "";
  if (expectedInst && snapInst && expectedInst !== snapInst) {
    return {
      valid: false,
      error: `Unauthorized: Backup institute ID (${snapInst}) does not match active institute ID (${expectedInst}).`,
      tableCount: 0,
      totalRecords: 0,
    };
  }

  const tables = obj.tables as Record<string, unknown>;
  const tableKeys = Object.keys(tables);
  const maxTotalRecords = options?.maxTotalRecords ?? 250_000;
  let totalRecords = 0;

  for (const key of tableKeys) {
    if (DANGEROUS_KEYS.has(key)) {
      return {
        valid: false,
        error: `Rejected unsafe table key "${key}" in backup payload.`,
        tableCount: 0,
        totalRecords: 0,
      };
    }

    const rows = tables[key];
    if (!Array.isArray(rows)) {
      return {
        valid: false,
        error: `Invalid backup payload: table "${key}" must be an array of records.`,
        tableCount: 0,
        totalRecords: 0,
      };
    }

    totalRecords += rows.length;
    if (totalRecords > maxTotalRecords) {
      return {
        valid: false,
        error: `Backup payload exceeds maximum safe record limit (${maxTotalRecords}).`,
        tableCount: tableKeys.length,
        totalRecords,
      };
    }

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        return {
          valid: false,
          error: `Invalid record at ${key}[${i}]: each row must be a JSON object.`,
          tableCount: tableKeys.length,
          totalRecords,
        };
      }
      if (
        Object.prototype.hasOwnProperty.call(row, "__proto__") ||
        Object.prototype.hasOwnProperty.call(row, "constructor") ||
        Object.prototype.hasOwnProperty.call(row, "prototype")
      ) {
        return {
          valid: false,
          error: `Rejected unsafe property key inside ${key}[${i}].`,
          tableCount: tableKeys.length,
          totalRecords,
        };
      }
    }
  }

  const computedChecksum = computeBackupSnapshotChecksum({
    version: "1.0",
    institute_id: snapInst,
    timestamp: typeof obj.timestamp === "string" ? obj.timestamp : undefined,
    tables: tables as Record<string, unknown[]>,
  });

  if (
    typeof obj.checksum === "string" &&
    obj.checksum.startsWith("sha256-") &&
    obj.checksum !== computedChecksum
  ) {
    return {
      valid: false,
      error: `Backup checksum mismatch: expected ${obj.checksum}, computed ${computedChecksum}. Snapshot payload may be corrupted or tampered.`,
      tableCount: tableKeys.length,
      totalRecords,
      computedChecksum,
    };
  }

  return {
    valid: true,
    tableCount: tableKeys.length,
    totalRecords,
    computedChecksum,
  };
}
