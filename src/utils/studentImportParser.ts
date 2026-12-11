import { findPotentialDuplicateStudents } from "./studentDeduplication";
import { cleanSchoolDisplayName, matchSchoolAgainstMaster } from "./schoolNormalizer";
import type { School, Student } from "../types";

export interface RawStudentImportRow {
  rowNumber: number;
  full_name: string;
  admission_no: string;
  joined_on: string;
  class_name: string;
  batch_name: string;
  school_name: string;
  school_board: string;
  medium: string;
  gender: string;
  date_of_birth: string;
  phone: string;
  email: string;
  father_name: string;
  mother_name: string;
  parent_name: string;
  parent_phone: string;
  address: string;
  city: string;
  father_phone?: string;
  mother_phone?: string;
  alternate_phone?: string;
  previous_school_name?: string;
  previous_class?: string;
  parent_relation?: string;
  school_type?: string;
  district?: string;
  state?: string;
  pincode?: string;
  subjects_enrolled?: string;
  admission_type?: string;
  academic_session?: string;
  notes?: string;
}

export interface StudentImportPreviewItem extends RawStudentImportRow {
  include: boolean;
  duplicateStatus: "none" | "exact_admission_no" | "possible_duplicate";
  duplicateReason?: string;
  schoolMatchStatus: "matched" | "new_school" | "not_provided";
  matchedSchoolId?: string;
  normalizedSchoolName: string;
  flags: string[];
}

export interface StudentImportPreviewSummary {
  extracted: number;
  readyToImport: number;
  matchedSchools: number;
  newSchoolsToAdd: string[];
  duplicatesSkipped: number;
  flaggedForReview: number;
}

export interface PdfExtractionResult {
  isScannedPdf: boolean;
  extractedTextLength: number;
  rows: RawStudentImportRow[];
  warning?: string;
}

const HEADER_ALIASES: Record<string, keyof Omit<RawStudentImportRow, "rowNumber">> = {
  full_name: "full_name",
  student_name: "full_name",
  name: "full_name",
  admission_no: "admission_no",
  admission_number: "admission_no",
  student_id: "admission_no",
  joined_on: "joined_on",
  admission_date: "joined_on",
  admit_date: "joined_on",
  date_of_admission: "joined_on",
  registration_date: "joined_on",
  reg_date: "joined_on",
  date_of_registration: "joined_on",
  form_date: "joined_on",
  class_name: "class_name",
  class: "class_name",
  grade: "class_name",
  batch_name: "batch_name",
  batch: "batch_name",
  school_name: "school_name",
  school: "school_name",
  current_school: "school_name",
  school_board: "school_board",
  board: "school_board",
  school_type: "school_type",
  medium: "medium",
  gender: "gender",
  sex: "gender",
  date_of_birth: "date_of_birth",
  dob: "date_of_birth",
  phone: "phone",
  mobile: "phone",
  mobile_number: "phone",
  student_mobile: "phone",
  alternate_phone: "alternate_phone",
  alternate_mobile: "alternate_phone",
  alt_phone: "alternate_phone",
  email: "email",
  father_name: "father_name",
  father: "father_name",
  father_phone: "father_phone",
  father_mobile: "father_phone",
  mother_name: "mother_name",
  mother: "mother_name",
  mother_phone: "mother_phone",
  mother_mobile: "mother_phone",
  parent_name: "parent_name",
  guardian_name: "parent_name",
  parent_phone: "parent_phone",
  guardian_phone: "parent_phone",
  parent_relation: "parent_relation",
  guardian_relation: "parent_relation",
  previous_school: "previous_school_name",
  previous_school_name: "previous_school_name",
  previous_class: "previous_class",
  address: "address",
  residential_address: "address",
  city: "city",
  town: "city",
  district: "district",
  state: "state",
  pincode: "pincode",
  pin_code: "pincode",
  subjects: "subjects_enrolled",
  subjects_enrolled: "subjects_enrolled",
  admission_type: "admission_type",
  academic_session: "academic_session",
  session: "academic_session",
  notes: "notes",
  remarks: "notes",
};

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let c = 0; c < line.length; c++) {
    const ch = line[c];
    if (ch === '"') {
      if (inQuotes && line[c + 1] === '"') {
        current += '"';
        c++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function normalizeIsoDateInput(raw?: string): string {
  const val = (raw || "").trim();
  if (!val) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
  const dmy = val.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, "0");
    const mm = dmy[2].padStart(2, "0");
    const yyyy = dmy[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  return "";
}

export function parseCsvStudentRows(csvText: string): {
  headers: string[];
  rows: RawStudentImportRow[];
} {
  const lines = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r\n|\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { headers: [], rows: [] };
  }

  const rawHeaders = parseCsvLine(lines[0]).map((h) =>
    h.replace(/^"|"$/g, "").trim().toLowerCase().replace(/\s+/g, "_")
  );

  const rows: RawStudentImportRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]);
    const record: RawStudentImportRow = {
      rowNumber: i + 1,
      full_name: "",
      admission_no: "",
      joined_on: "",
      class_name: "",
      batch_name: "",
      school_name: "",
      school_board: "",
      medium: "",
      gender: "",
      date_of_birth: "",
      phone: "",
      email: "",
      father_name: "",
      mother_name: "",
      parent_name: "",
      parent_phone: "",
      address: "",
      city: "",
      father_phone: "",
      mother_phone: "",
      alternate_phone: "",
      previous_school_name: "",
      previous_class: "",
      parent_relation: "",
      school_type: "",
      district: "",
      state: "",
      pincode: "",
      subjects_enrolled: "",
      admission_type: "",
      academic_session: "",
      notes: "",
    };

    rawHeaders.forEach((h, idx) => {
      const mapped = HEADER_ALIASES[h];
      if (mapped && !record[mapped]) {
        record[mapped] = (cells[idx] ?? "").trim();
      }
    });

    if (record.joined_on) {
      record.joined_on = normalizeIsoDateInput(record.joined_on) || record.joined_on;
    }
    if (record.date_of_birth) {
      record.date_of_birth = normalizeIsoDateInput(record.date_of_birth) || record.date_of_birth;
    }
    if (!record.parent_phone) {
      record.parent_phone = record.father_phone || record.mother_phone || "";
    }
    if (!record.parent_name) {
      record.parent_name = record.father_name || record.mother_name || "";
    }

    if (record.full_name || record.admission_no || record.phone || record.school_name) {
      rows.push(record);
    }
  }

  return { headers: rawHeaders, rows };
}

function unescapePdfLiteral(str: string): string {
  return str
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, " ")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\");
}

/**
 * Inspects a PDF binary buffer for selectable text tokens.
 * Never fabricates rows: if the PDF is scanned/image-only (no extractable text),
 * returns `isScannedPdf: true` with explicit guidance to use OCR or structured CSV.
 */
export function extractTextFromPdfBuffer(bytes: Uint8Array): PdfExtractionResult {
  if (!bytes || bytes.length < 8) {
    return {
      isScannedPdf: true,
      extractedTextLength: 0,
      rows: [],
      warning: "The uploaded file is empty or not a valid PDF document.",
    };
  }

  // Decode Latin-1 byte representation to inspect PDF text streams safely
  let raw = "";
  const chunkSize = 16384;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    raw += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }

  if (!raw.startsWith("%PDF-")) {
    return {
      isScannedPdf: true,
      extractedTextLength: 0,
      rows: [],
      warning: "File header does not match a valid PDF document (%PDF-).",
    };
  }

  const textChunks: string[] = [];
  const btBlocks = raw.match(/BT[\s\S]*?ET/g) || [];
  for (const block of btBlocks) {
    const tjMatches = block.match(/\((?:\\.|[^\\()])*\)\s*Tj/g) || [];
    for (const m of tjMatches) {
      const inner = m.replace(/\)\s*Tj$/, "").replace(/^\(/, "");
      const decoded = unescapePdfLiteral(inner).trim();
      if (decoded) textChunks.push(decoded);
    }
    const tjArrayMatches = block.match(/\[[\s\S]*?\]\s*TJ/g) || [];
    for (const arr of tjArrayMatches) {
      const parts = arr.match(/\((?:\\.|[^\\()])*\)/g) || [];
      const joined = parts
        .map((p) => unescapePdfLiteral(p.slice(1, -1)))
        .join("")
        .trim();
      if (joined) textChunks.push(joined);
    }
  }

  const fullText = textChunks.join("\n").replace(/[ \t]+/g, " ").trim();
  const hasImageXObjects = /\/Subtype\s*\/Image/i.test(raw);
  const alphaChars = (fullText.match(/[A-Za-z0-9]/g) || []).length;

  if (alphaChars < 20) {
    return {
      isScannedPdf: true,
      extractedTextLength: alphaChars,
      rows: [],
      warning: hasImageXObjects
        ? "This PDF contains scanned page images without embedded text. Please run OCR or export the student register to CSV using the official template so every student name, school, and phone number can be verified accurately."
        : "No selectable student text was found inside this PDF (streams may be compressed or scanned). Export to UTF-8 CSV or run OCR before importing.",
    };
  }

  // Attempt structured key:value student card extraction (e.g., Name: ... / School: ... / Class: ... / Phone: ...)
  const rows: RawStudentImportRow[] = [];
  const lines = fullText
    .split(/\r\n|\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let current: RawStudentImportRow | null = null;
  const flushCurrent = () => {
    if (current && (current.full_name || current.phone)) {
      if (!current.parent_phone) {
        current.parent_phone = current.father_phone || current.mother_phone || "";
      }
      if (!current.parent_name) {
        current.parent_name = current.father_name || current.mother_name || "";
      }
      rows.push(current);
    }
    current = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const nameMatch = line.match(/^(?:student\s*name|full\s*name|name)\s*[:\-]\s*(.+)$/i);
    if (nameMatch) {
      flushCurrent();
      current = {
        rowNumber: rows.length + 1,
        full_name: nameMatch[1].trim(),
        admission_no: "",
        joined_on: "",
        class_name: "",
        batch_name: "",
        school_name: "",
        school_board: "",
        medium: "",
        gender: "",
        date_of_birth: "",
        phone: "",
        email: "",
        father_name: "",
        mother_name: "",
        parent_name: "",
        parent_phone: "",
        address: "",
        city: "",
        father_phone: "",
        mother_phone: "",
        alternate_phone: "",
        previous_school_name: "",
        previous_class: "",
        parent_relation: "",
        school_type: "",
        district: "",
        state: "",
        pincode: "",
        subjects_enrolled: "",
        admission_type: "",
        academic_session: "",
        notes: "",
      };
      continue;
    }

    if (!current) continue;
    const admNoMatch = line.match(/^(?:admission\s*(?:no|number|id)|reg(?:istration)?\s*no)\s*[:\-]\s*(.+)$/i);
    const schoolMatch = line.match(/^(?:school\s*name|school)\s*[:\-]\s*(.+)$/i);
    const prevSchoolMatch = line.match(/^(?:previous\s*school)\s*[:\-]\s*(.+)$/i);
    const boardMatch = line.match(/^(?:board|school\s*board)\s*[:\-]\s*(.+)$/i);
    const mediumMatch = line.match(/^(?:medium)\s*[:\-]\s*(.+)$/i);
    const classMatch = line.match(/^(?:class|grade)\s*[:\-]\s*(.+)$/i);
    const batchMatch = line.match(/^(?:batch(?:\s*name)?)\s*[:\-]\s*(.+)$/i);
    const dobMatch = line.match(/^(?:date\s*of\s*birth|dob)\s*[:\-]\s*(.+)$/i);
    const phoneMatch = line.match(/^(?:mobile|phone|contact|student\s*mobile)\s*[:\-]\s*(.+)$/i);
    const fatherPhoneMatch = line.match(/^(?:father(?:'s)?\s*(?:mobile|phone))\s*[:\-]\s*(.+)$/i);
    const motherPhoneMatch = line.match(/^(?:mother(?:'s)?\s*(?:mobile|phone))\s*[:\-]\s*(.+)$/i);
    const parentPhoneMatch = line.match(/^(?:parent|guardian)\s*(?:mobile|phone)\s*[:\-]\s*(.+)$/i);
    const fatherMatch = line.match(/^(?:father(?:'s)?\s*name|father)\s*[:\-]\s*(.+)$/i);
    const motherMatch = line.match(/^(?:mother(?:'s)?\s*name|mother)\s*[:\-]\s*(.+)$/i);
    const admitMatch = line.match(
      /^(?:registration\s*date|reg\.?\s*date|date\s*of\s*registration|admission\s*date|admit\s*date|date\s*of\s*admission|date)\s*[:\-]\s*(.+)$/i
    );
    const addressMatch = line.match(/^(?:address|residential\s*address)\s*[:\-]\s*(.+)$/i);
    const cityMatch = line.match(/^(?:city|town)\s*[:\-]\s*(.+)$/i);
    const districtMatch = line.match(/^(?:district)\s*[:\-]\s*(.+)$/i);

    if (admNoMatch) current.admission_no = admNoMatch[1].trim();
    else if (prevSchoolMatch) current.previous_school_name = prevSchoolMatch[1].trim();
    else if (schoolMatch) current.school_name = schoolMatch[1].trim();
    else if (boardMatch) current.school_board = boardMatch[1].trim();
    else if (mediumMatch) current.medium = mediumMatch[1].trim();
    else if (classMatch) current.class_name = classMatch[1].trim();
    else if (batchMatch) current.batch_name = batchMatch[1].trim();
    else if (dobMatch) current.date_of_birth = normalizeIsoDateInput(dobMatch[1].trim()) || dobMatch[1].trim();
    else if (fatherPhoneMatch) current.father_phone = fatherPhoneMatch[1].trim();
    else if (motherPhoneMatch) current.mother_phone = motherPhoneMatch[1].trim();
    else if (parentPhoneMatch) current.parent_phone = parentPhoneMatch[1].trim();
    else if (phoneMatch) current.phone = phoneMatch[1].trim();
    else if (fatherMatch) current.father_name = fatherMatch[1].trim();
    else if (motherMatch) current.mother_name = motherMatch[1].trim();
    else if (admitMatch)
      current.joined_on = normalizeIsoDateInput(admitMatch[1].trim()) || admitMatch[1].trim();
    else if (addressMatch) current.address = addressMatch[1].trim();
    else if (cityMatch) current.city = cityMatch[1].trim();
    else if (districtMatch) current.district = districtMatch[1].trim();
  }
  flushCurrent();

  if (rows.length === 0) {
    return {
      isScannedPdf: false,
      extractedTextLength: alphaChars,
      rows: [],
      warning:
        "Selectable text was detected in this PDF, but it does not match a structured Student Name / School / Class layout. Please review and import via the CSV template to avoid mis-mapped fields.",
    };
  }

  return {
    isScannedPdf: false,
    extractedTextLength: alphaChars,
    rows,
  };
}

export function buildStudentImportPreview(
  rawRows: RawStudentImportRow[],
  existingStudents: Student[],
  masterSchools: School[]
): {
  items: StudentImportPreviewItem[];
  summary: StudentImportPreviewSummary;
} {
  const existingAdmSet = new Set(
    existingStudents.map((s) => (s.admission_no || "").trim().toLowerCase()).filter(Boolean)
  );
  const seenBatchAdms = new Set<string>();
  const seenBatchStudents: Student[] = [];
  const newSchoolsSet = new Set<string>();

  let matchedSchools = 0;
  let duplicatesSkipped = 0;
  let flaggedForReview = 0;
  let readyToImport = 0;

  const items: StudentImportPreviewItem[] = rawRows.map((row) => {
    const flags: string[] = [];
    const cleanName = row.full_name.trim();
    const cleanAdm = row.admission_no.trim();
    const cleanPhone = row.phone.trim();
    const effectiveParentPhone =
      row.parent_phone.trim() || row.father_phone?.trim() || row.mother_phone?.trim() || "";

    if (!cleanName) flags.push("Missing student name");
    if (cleanPhone.replace(/\D/g, "").length < 7 && effectiveParentPhone.replace(/\D/g, "").length < 7) {
      flags.push("Missing valid mobile number");
    }
    if (!row.class_name.trim()) flags.push("Class not specified");
    if (!row.joined_on.trim()) flags.push("Admission/Reg. date missing (defaults to today)");

    // School matching against master list
    const cleanedSchool = cleanSchoolDisplayName(row.school_name);
    let schoolMatchStatus: "matched" | "new_school" | "not_provided" = "not_provided";
    let matchedSchoolId: string | undefined;
    let normalizedSchoolName = "";

    if (!cleanedSchool) {
      flags.push("School name not provided — verify manually");
    } else {
      const matchRes = matchSchoolAgainstMaster(cleanedSchool, masterSchools);
      if (matchRes.status === "matched" && matchRes.matched) {
        schoolMatchStatus = "matched";
        matchedSchoolId = matchRes.matched.is_local_fallback ? undefined : matchRes.matched.id;
        normalizedSchoolName = matchRes.matched.name;
        matchedSchools++;
      } else {
        schoolMatchStatus = "new_school";
        normalizedSchoolName = cleanedSchool;
        newSchoolsSet.add(cleanedSchool);
      }
    }

    // Duplicate detection — never silently overwrite existing students, and respect shared-phone siblings
    let duplicateStatus: "none" | "exact_admission_no" | "possible_duplicate" = "none";
    let duplicateReason: string | undefined;

    const candidateIdentity = {
      full_name: cleanName,
      phone: cleanPhone,
      parent_phone: effectiveParentPhone,
      alternate_phone: row.alternate_phone,
      father_phone: row.father_phone,
      mother_phone: row.mother_phone,
      father_name: row.father_name,
      date_of_birth: row.date_of_birth,
      school_name: normalizedSchoolName || cleanedSchool || undefined,
      class_name: row.class_name,
    };

    if (cleanAdm && (existingAdmSet.has(cleanAdm.toLowerCase()) || seenBatchAdms.has(cleanAdm.toLowerCase()))) {
      duplicateStatus = "exact_admission_no";
      duplicateReason = `Admission No "${cleanAdm}" already exists`;
    } else if (cleanName) {
      const potentialExisting = findPotentialDuplicateStudents(candidateIdentity, existingStudents);
      if (potentialExisting.length > 0) {
        duplicateStatus = "possible_duplicate";
        duplicateReason = `Matches ${potentialExisting[0].full_name} (${potentialExisting[0].admission_no})`;
      } else {
        const potentialIntraBatch = findPotentialDuplicateStudents(candidateIdentity, seenBatchStudents);
        if (potentialIntraBatch.length > 0) {
          duplicateStatus = "possible_duplicate";
          duplicateReason = `Duplicate of Row #${potentialIntraBatch[0].admission_no.replace("ROW-", "")} in this file`;
        }
      }
    }

    if (cleanAdm) seenBatchAdms.add(cleanAdm.toLowerCase());
    if (cleanName && duplicateStatus === "none") {
      seenBatchStudents.push({
        id: `batch-row-${row.rowNumber}`,
        admission_no: cleanAdm || `ROW-${row.rowNumber}`,
        full_name: cleanName,
        class_name: row.class_name,
        batch_name: row.batch_name || "",
        phone: cleanPhone,
        parent_phone: effectiveParentPhone,
        father_phone: row.father_phone,
        mother_phone: row.mother_phone,
        alternate_phone: row.alternate_phone,
        father_name: row.father_name,
        date_of_birth: row.date_of_birth,
        school_name: normalizedSchoolName || cleanedSchool || undefined,
        status: "active",
      });
    }

    const include = duplicateStatus === "none" && Boolean(cleanName);
    if (duplicateStatus !== "none") duplicatesSkipped++;
    if (flags.length > 0) flaggedForReview++;
    if (include) readyToImport++;

    return {
      ...row,
      parent_phone: effectiveParentPhone,
      include,
      duplicateStatus,
      duplicateReason,
      schoolMatchStatus,
      matchedSchoolId,
      normalizedSchoolName,
      flags,
    };
  });

  return {
    items,
    summary: {
      extracted: rawRows.length,
      readyToImport,
      matchedSchools,
      newSchoolsToAdd: Array.from(newSchoolsSet).sort((a, b) => a.localeCompare(b)),
      duplicatesSkipped,
      flaggedForReview,
    },
  };
}
