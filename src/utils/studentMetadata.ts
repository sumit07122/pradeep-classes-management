import type { Student } from "../types";
import { resolveCanonicalSchoolName } from "./schoolNormalizer";

export interface ExtractedStudentDetails {
  school_name?: string;
  school_board?: string;
  medium?: string;
  parent_occupation?: string;
  previous_percentage?: string;
  clean_notes?: string;
}

const TOKEN_LABELS = {
  school_name: "School",
  school_board: "Board",
  medium: "Medium",
  parent_occupation: "Parent Occ",
  previous_percentage: "Prev Score",
} as const;

function cleanValue(raw?: string | null): string | undefined {
  const trimmed = (raw || "").trim();
  if (!trimmed) return undefined;
  if (/^(n\/?a|none|null|undefined|-|—)$/i.test(trimmed)) return undefined;
  return trimmed;
}

/**
 * Extracts structured school & parent details from legacy `students.notes`
 * (e.g. `School: St. Paul's School | Parent Occ: Business | Board: CBSE | Medium: English`)
 * while preserving any free-form remarks separately.
 */
export function parseStudentMetadataFromNotes(notes?: string | null): ExtractedStudentDetails {
  const raw = (notes || "").trim();
  if (!raw) return {};

  const extracted: ExtractedStudentDetails = {};
  const remainingParts: string[] = [];

  for (const part of raw.split("|")) {
    const segment = part.trim();
    if (!segment) continue;

    const match = segment.match(
      /^(School|School Name|Board|School Board|Medium|Parent Occ|Parent Occupation|Guardian Occ|Prev Score|Prev %|Previous Marks|Previous %)\s*:\s*(.+)$/i
    );

    if (!match) {
      remainingParts.push(segment);
      continue;
    }

    const label = match[1].toLowerCase();
    const val = cleanValue(match[2]);

    if (label === "school" || label === "school name") {
      if (val) extracted.school_name = resolveCanonicalSchoolName(val) || val;
    } else if (label === "board" || label === "school board") {
      if (val) extracted.school_board = val;
    } else if (label === "medium") {
      if (val) extracted.medium = val;
    } else if (
      label === "parent occ" ||
      label === "parent occupation" ||
      label === "guardian occ"
    ) {
      if (val) extracted.parent_occupation = val;
    } else if (
      label === "prev score" ||
      label === "prev %" ||
      label === "previous marks" ||
      label === "previous %"
    ) {
      if (val) extracted.previous_percentage = val;
    }
  }

  if (remainingParts.length > 0) {
    extracted.clean_notes = remainingParts.join(" | ");
  }

  return extracted;
}

export const extractExtendedProfile = parseStudentMetadataFromNotes;

/**
 * Resolves a student's effective school name, board, medium, parent occupation,
 * and previous marks by prioritizing dedicated database columns and falling back
 * to structured fields stored inside `students.notes`.
 */
export function resolveStudentExtendedDetails(
  student: Partial<Student>
): ExtractedStudentDetails {
  const parsed = parseStudentMetadataFromNotes(student.notes);
  const rawSchool = cleanValue(student.school_name) || parsed.school_name;
  return {
    school_name: (rawSchool ? resolveCanonicalSchoolName(rawSchool) || rawSchool : undefined),
    school_board: cleanValue(student.school_board) || parsed.school_board,
    medium: cleanValue(student.medium) || parsed.medium,
    parent_occupation: cleanValue(student.parent_occupation) || parsed.parent_occupation,
    previous_percentage: cleanValue(student.previous_percentage) || parsed.previous_percentage,
    clean_notes: parsed.clean_notes,
  };
}

/**
 * Serializes extended details alongside free-form remarks into `notes`
 * so updates remain 100% lossless even before Migration 0042 columns exist on a live DB.
 */
export function composeStructuredStudentNotes(fields: {
  school_name?: string | null;
  school_board?: string | null;
  medium?: string | null;
  parent_occupation?: string | null;
  previous_percentage?: string | null;
  notes?: string | null;
}): string | null {
  const parsedNotes = parseStudentMetadataFromNotes(fields.notes);
  const parts: string[] = [];

  const school = cleanValue(fields.school_name);
  const board = cleanValue(fields.school_board);
  const medium = cleanValue(fields.medium);
  const occ = cleanValue(fields.parent_occupation);
  const prev = cleanValue(fields.previous_percentage);
  const remarks = cleanValue(parsedNotes.clean_notes);

  if (school) parts.push(`${TOKEN_LABELS.school_name}: ${school}`);
  if (board) parts.push(`${TOKEN_LABELS.school_board}: ${board}`);
  if (medium) parts.push(`${TOKEN_LABELS.medium}: ${medium}`);
  if (occ) parts.push(`${TOKEN_LABELS.parent_occupation}: ${occ}`);
  if (prev) parts.push(`${TOKEN_LABELS.previous_percentage}: ${prev}`);
  if (remarks) parts.push(remarks);

  return parts.length > 0 ? parts.join(" | ") : null;
}

/**
 * Formats an ISO YYYY-MM-DD date into readable Indian format (e.g. "01 Oct 2024").
 */
export function formatAdmitDate(iso?: string | null): string {
  const raw = (iso || "").trim();
  if (!raw) return "—";
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return raw;
  const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(dt.getTime())) return raw;
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
