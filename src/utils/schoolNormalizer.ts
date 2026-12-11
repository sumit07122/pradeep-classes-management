import type { School } from "../types";

/**
 * Verified canonical seed schools in Mathura district so that fresh institutes
 * immediately have clean, deduplicated school records before importing.
 */
export const VERIFIED_SEED_SCHOOLS: Array<{
  name: string;
  board: string;
  district: string;
  school_type: "Private" | "Government" | "Semi-Government" | "Other";
  medium: "English" | "Hindi" | "Both";
}> = [
  {
    name: "Seth M.R. Jaipuria School",
    board: "CBSE",
    district: "Mathura",
    school_type: "Private",
    medium: "English",
  },
  {
    name: "Kanha Makhan Public School (K.M.P.S. Main Branch)",
    board: "CBSE",
    district: "Mathura",
    school_type: "Private",
    medium: "English",
  },
  {
    name: "Baba Pati Ram Vidhya Mandir",
    board: "CBSE",
    district: "Mathura",
    school_type: "Private",
    medium: "Both",
  },
  {
    name: "MPSM Grace Convent School",
    board: "CBSE",
    district: "Mathura",
    school_type: "Private",
    medium: "English",
  },
  {
    name: "J.V.G. International School",
    board: "CBSE",
    district: "Mathura",
    school_type: "Private",
    medium: "English",
  },
  {
    name: "Ratan Lal School",
    board: "CBSE",
    district: "Mathura",
    school_type: "Private",
    medium: "Both",
  },
  {
    name: "Delhi Public School (DPS Mathura Refinery)",
    board: "CBSE",
    district: "Mathura",
    school_type: "Private",
    medium: "English",
  },
  {
    name: "Sacred Heart Convent Higher Secondary School",
    board: "ICSE",
    district: "Mathura",
    school_type: "Private",
    medium: "English",
  },
];

const MISSING_TOKENS = new Set([
  "",
  "-",
  "--",
  "na",
  "n/a",
  "nil",
  "none",
  "null",
  "undefined",
  "not provided",
  "not available",
  "unassigned",
  "unknown",
]);

/**
 * Known shorthand aliases mapped to canonical normalized keys.
 */
const KNOWN_SCHOOL_ALIASES: Record<string, string> = {
  // Kanha Makhan Public School
  "kmps": "kanha makhan public school kmps main branch",
  "kmps main branch": "kanha makhan public school kmps main branch",
  "kanha makhan public school": "kanha makhan public school kmps main branch",
  "kanha makhan": "kanha makhan public school kmps main branch",

  // Seth M.R. Jaipuria School
  "seth mr jaipuria": "seth mr jaipuria school",
  "seth mr jaipuria school": "seth mr jaipuria school",
  "jaipuria school": "seth mr jaipuria school",

  // Baba Pati Ram Vidhya Mandir (all variants merged to canonical)
  "baba pati ram": "baba pati ram vidhya mandir",
  "babapati ram": "baba pati ram vidhya mandir",
  "baba patiram": "baba pati ram vidhya mandir",
  "babapatiram": "baba pati ram vidhya mandir",
  "baba pati ram school": "baba pati ram vidhya mandir",
  "baba pati ram vidhya mandir": "baba pati ram vidhya mandir",
  "baba pati ram vidya mandir": "baba pati ram vidhya mandir",
  "babapati ram vidhya mandir": "baba pati ram vidhya mandir",
  "babapati ram vidya mandir": "baba pati ram vidhya mandir",
  "baba pati ram vidhyamandir": "baba pati ram vidhya mandir",
  "baba pati ram vidyamandir": "baba pati ram vidhya mandir",

  // MPSM Grace Convent School (all Grace Convent variants merged to canonical)
  "grace convent": "mpsm grace convent school",
  "grace convent school": "mpsm grace convent school",
  "grace convent senior secondary": "mpsm grace convent school",
  "grace convent senior secondary school": "mpsm grace convent school",
  "grace convent sr sec school": "mpsm grace convent school",
  "mpsm grace convent": "mpsm grace convent school",
  "mpsm grace convent school": "mpsm grace convent school",
  "mpsm grace convent senior secondary": "mpsm grace convent school",
  "mpsm grace convent senior secondary school": "mpsm grace convent school",

  // J.V.G. International School (JVG and J.V.G International School merged)
  "jvg": "jvg international school",
  "jvg school": "jvg international school",
  "jvg international": "jvg international school",
  "jvg international school": "jvg international school",
  "j v g": "jvg international school",
  "j v g international school": "jvg international school",

  // Ratan Lal School (xR.L / R.L / Ratan Lal variants merged)
  "xrl": "ratan lal school",
  "x r l": "ratan lal school",
  "xrl school": "ratan lal school",
  "rl": "ratan lal school",
  "r l": "ratan lal school",
  "rl school": "ratan lal school",
  "r l school": "ratan lal school",
  "ratan lal": "ratan lal school",
  "ratanlal": "ratan lal school",
  "ratan lal school": "ratan lal school",
  "ratanlal school": "ratan lal school",
  "ratan lal vidhya mandir": "ratan lal school",
};

/**
 * Canonical human-friendly display names for normalized keys so every
 * duplicate variant displays under a single authoritative school title.
 */
export const CANONICAL_SCHOOL_DISPLAY_NAMES: Record<string, string> = {
  "seth mr jaipuria school": "Seth M.R. Jaipuria School",
  "kanha makhan public school kmps main branch": "Kanha Makhan Public School (K.M.P.S. Main Branch)",
  "baba pati ram vidhya mandir": "Baba Pati Ram Vidhya Mandir",
  "mpsm grace convent school": "MPSM Grace Convent School",
  "jvg international school": "J.V.G. International School",
  "ratan lal school": "Ratan Lal School",
  "delhi public school dps mathura refinery": "Delhi Public School (DPS Mathura Refinery)",
  "sacred heart convent higher secondary school": "Sacred Heart Convent Higher Secondary School",
};

/**
 * Returns true if the input represents an empty / unprovided school name.
 */
export function isMissingSchoolValue(raw: string | null | undefined): boolean {
  if (!raw) return true;
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, " ");
  return MISSING_TOKENS.has(cleaned);
}

/**
 * Cleans up display formatting of a school name (trims extra whitespace, strips
 * trailing punctuation) without destroying proper acronyms like K.M.P.S. or M.R.
 */
export function cleanSchoolDisplayName(raw: string | null | undefined): string | null {
  if (isMissingSchoolValue(raw)) return null;
  const collapsed = String(raw)
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^[,;:\-\s]+|[,;:\-\s]+$/g, "");
  return collapsed || null;
}

/**
 * Produces a canonical lowercase comparison key for deduplication and matching.
 * Strips periods, parentheses, and special punctuation.
 */
export function normalizeSchoolKey(raw: string | null | undefined): string {
  if (isMissingSchoolValue(raw)) return "";
  const base = String(raw)
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!base) return "";
  if (KNOWN_SCHOOL_ALIASES[base]) {
    return KNOWN_SCHOOL_ALIASES[base];
  }

  // Fuzzy prefix/substring canonical resolution for known Mathura schools
  if (
    base.includes("baba pati ram") ||
    base.includes("babapati ram") ||
    base.includes("babapatiram")
  ) {
    return "baba pati ram vidhya mandir";
  }
  if (base.includes("grace convent")) {
    return "mpsm grace convent school";
  }
  if (base === "jvg" || base.startsWith("jvg ") || base.startsWith("j v g")) {
    return "jvg international school";
  }
  if (
    base === "xrl" ||
    base === "rl" ||
    base.startsWith("xrl ") ||
    base.startsWith("ratan lal") ||
    base.startsWith("ratanlal")
  ) {
    return "ratan lal school";
  }

  return base;
}

/**
 * Resolves any raw school string (such as "Babapati Ram", "Grace convent school",
 * "JVG", or "xR.L") to its canonical display title if known, or cleaned display name.
 */
export function resolveCanonicalSchoolName(raw: string | null | undefined): string | null {
  const cleaned = cleanSchoolDisplayName(raw);
  if (!cleaned) return null;
  const key = normalizeSchoolKey(cleaned);
  if (!key) return null;
  return CANONICAL_SCHOOL_DISPLAY_NAMES[key] || cleaned;
}

/**
 * Deduplicates an array of raw school name strings into unique canonical display names.
 */
export function deduplicateSchoolNames(rawNames: Array<string | null | undefined>): {
  schools: string[];
  duplicatesMerged: number;
  unprovidedCount: number;
} {
  const byKey = new Map<string, string>();
  let duplicatesMerged = 0;
  let unprovidedCount = 0;

  for (const raw of rawNames) {
    const canonical = resolveCanonicalSchoolName(raw);
    if (!canonical) {
      unprovidedCount++;
      continue;
    }
    const key = normalizeSchoolKey(canonical);
    if (!key) {
      unprovidedCount++;
      continue;
    }
    if (byKey.has(key)) {
      duplicatesMerged++;
      const existing = byKey.get(key)!;
      if (CANONICAL_SCHOOL_DISPLAY_NAMES[key]) {
        byKey.set(key, CANONICAL_SCHOOL_DISPLAY_NAMES[key]);
      } else if (canonical.length > existing.length) {
        byKey.set(key, canonical);
      }
    } else {
      byKey.set(key, CANONICAL_SCHOOL_DISPLAY_NAMES[key] || canonical);
    }
  }

  return {
    schools: Array.from(byKey.values()).sort((a, b) => a.localeCompare(b)),
    duplicatesMerged,
    unprovidedCount,
  };
}

/**
 * Matches a raw school name from an import file or form against the master list.
 */
export function matchSchoolAgainstMaster(
  rawSchoolName: string | null | undefined,
  masterSchools: School[]
): {
  status: "matched" | "unmatched" | "missing";
  matched: School | null;
  cleanedName: string | null;
} {
  const cleanedName = resolveCanonicalSchoolName(rawSchoolName);
  if (!cleanedName) {
    return { status: "missing", matched: null, cleanedName: null };
  }

  const key = normalizeSchoolKey(cleanedName);
  if (!key) {
    return { status: "missing", matched: null, cleanedName: null };
  }

  // 1. Exact normalized match
  for (const school of masterSchools) {
    const sKey = school.normalized_name || normalizeSchoolKey(school.name);
    if (sKey === key) {
      return { status: "matched", matched: school, cleanedName };
    }
  }

  // 2. Substring / acronym containment match for long names
  if (key.length >= 4) {
    for (const school of masterSchools) {
      const sKey = school.normalized_name || normalizeSchoolKey(school.name);
      if (sKey.includes(key) || key.includes(sKey)) {
        return { status: "matched", matched: school, cleanedName };
      }
    }
  }

  return { status: "unmatched", matched: null, cleanedName };
}
