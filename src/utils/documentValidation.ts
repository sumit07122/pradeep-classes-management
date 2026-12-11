import {
  validateStorageObjectPath,
  verifyMagicBytesSignature,
  type StorageBucketId,
} from "./securityValidation";

export const MAX_STUDENT_DOCUMENT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_STUDENT_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB

export const ALLOWED_DOCUMENT_EXTENSIONS = new Set([
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "webp",
]);

export const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const ALLOWED_PHOTO_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);
export const ALLOWED_PHOTO_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export const STUDENT_DOCUMENT_TYPES = [
  { value: "photo", label: "Student Photograph" },
  { value: "marksheet", label: "Previous School Marksheet" },
  { value: "transfer_certificate", label: "Transfer Certificate (TC)" },
  { value: "birth_certificate", label: "Birth Certificate" },
  { value: "id_proof", label: "Identity Proof (Aadhaar / School ID)" },
  { value: "address_proof", label: "Address Proof" },
  { value: "other", label: "Other Supporting Document" },
] as const;

export interface DocumentValidationResult {
  valid: boolean;
  error?: string;
  extension?: string;
}

export function validateStudentDocumentFile(file: {
  name: string;
  size: number;
  type?: string;
}): DocumentValidationResult {
  if (!file || !file.name) {
    return { valid: false, error: "Please select a valid document file." };
  }

  const cleanName = file.name.trim();
  if (cleanName.includes("\0") || cleanName.includes("..") || /[\\/]/.test(cleanName)) {
    return {
      valid: false,
      error: "File name contains invalid path characters.",
    };
  }

  const parts = cleanName.toLowerCase().split(".");
  const ext = parts.length > 1 ? parts[parts.length - 1].trim() : "";

  if (!ext || !ALLOWED_DOCUMENT_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: "Unsupported file format. Only PDF, JPG, JPEG, PNG, and WEBP files are allowed.",
    };
  }

  // Block double extensions trying to masquerade executable content (e.g., report.html.pdf or doc.exe.jpg)
  if (parts.length > 2) {
    const penultimate = parts[parts.length - 2].trim();
    if (["exe", "bat", "cmd", "sh", "js", "mjs", "html", "htm", "svg", "php"].includes(penultimate)) {
      return {
        valid: false,
        error: "Blocked suspicious double file extension.",
      };
    }
  }

  const mime = (file.type || "").toLowerCase().trim();
  if (mime && !ALLOWED_DOCUMENT_MIME_TYPES.has(mime)) {
    return {
      valid: false,
      error: `Blocked file content type (${mime}). Upload a PDF or standard image file.`,
    };
  }

  if (typeof file.size !== "number" || file.size <= 0) {
    return { valid: false, error: "Selected file is empty." };
  }

  if (file.size > MAX_STUDENT_DOCUMENT_BYTES) {
    return {
      valid: false,
      error: "File exceeds the 5 MB security size limit. Please compress the file and retry.",
    };
  }

  return { valid: true, extension: ext };
}

export function validateStudentPhotoFile(file: {
  name?: string;
  size: number;
  type?: string;
}): DocumentValidationResult {
  if (!file) {
    return { valid: false, error: "Please select a valid passport photo file." };
  }

  const name = (file.name || "").trim();
  if (name && (name.includes("\0") || name.includes("..") || /[\\/]/.test(name))) {
    return {
      valid: false,
      error: "Photo file name contains invalid path characters.",
    };
  }

  const parts = name.toLowerCase().split(".");
  const ext = parts.length > 1 ? parts[parts.length - 1].trim() : "";

  if (name && (!ext || !ALLOWED_PHOTO_EXTENSIONS.has(ext))) {
    return {
      valid: false,
      error: "Only JPG, PNG, or WebP images are allowed.",
    };
  }

  const mime = (file.type || "").toLowerCase().trim();
  if (mime && !ALLOWED_PHOTO_MIME_TYPES.has(mime)) {
    return {
      valid: false,
      error: "Only JPG, PNG, or WebP images are allowed.",
    };
  }

  if (typeof file.size !== "number" || file.size <= 0) {
    return { valid: false, error: "Selected photo file is empty." };
  }

  if (file.size > MAX_STUDENT_PHOTO_BYTES) {
    return {
      valid: false,
      error: "Photo file size must be 2 MB or smaller.",
    };
  }

  return {
    valid: true,
    extension: ext || (mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg"),
  };
}

/**
 * Inspects binary header bytes when File.slice().arrayBuffer() is available.
 */
export async function validateDocumentBinarySignature(
  file: Blob & { name?: string; size: number },
  expectedExtension?: string
): Promise<DocumentValidationResult> {
  try {
    if (!file || typeof file.slice !== "function" || file.size < 12) {
      return { valid: true, extension: expectedExtension };
    }
    const headerBlob = file.slice(0, 12);
    if (typeof headerBlob.arrayBuffer !== "function") {
      return { valid: true, extension: expectedExtension };
    }
    const buffer = await headerBlob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const sigRes = verifyMagicBytesSignature(bytes, expectedExtension);
    if (!sigRes.valid) {
      return { valid: false, error: sigRes.error };
    }
    return { valid: true, extension: expectedExtension || sigRes.detectedFormat };
  } catch {
    return { valid: true, extension: expectedExtension };
  }
}

export function buildSafeStudentDocumentPath(studentId: string, extension: string): string {
  const safeStudentId = studentId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeExt = extension.toLowerCase().replace(/[^a-z0-9]/g, "");
  const suffix = Math.random().toString(36).slice(2, 9);
  return `${safeStudentId}/${Date.now()}_${suffix}.${safeExt}`;
}

export function extractSafeStorageObjectPath(
  bucket: StorageBucketId,
  rawPathOrUrl: string,
  options?: { instituteId?: string | null; studentId?: string | null }
): { valid: boolean; path?: string; error?: string } {
  const res = validateStorageObjectPath(bucket, rawPathOrUrl, options);
  return {
    valid: res.valid,
    path: res.value,
    error: res.error,
  };
}
