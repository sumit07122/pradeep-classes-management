import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { resolveInstituteId } from "../utils/tenantContext";
import { getQueryCache, setQueryCache, invalidateQueryCache } from "../utils/queryCache";
import {
  cleanSchoolDisplayName,
  normalizeSchoolKey,
  resolveCanonicalSchoolName,
  VERIFIED_SEED_SCHOOLS,
} from "../utils/schoolNormalizer";
import { extractExtendedProfile } from "../utils/studentMetadata";
import type { School } from "../types";

const LOCAL_SCHOOLS_STORAGE_PREFIX = "pc_schools_master_v1:";
const LOCAL_SCHOOLS_OVERRIDES_PREFIX = "pc_schools_overrides_v1:";
const LOCAL_SCHOOLS_DELETED_PREFIX = "pc_schools_deleted_v1:";

export type SchoolOverrideRecord = Partial<
  Pick<School, "name" | "board" | "district" | "school_type" | "medium" | "is_active">
> & {
  original_key?: string;
  updated_at?: string;
};

function readLocalSchools(instituteId: string): School[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) return [];
    const raw = window.localStorage.getItem(`${LOCAL_SCHOOLS_STORAGE_PREFIX}${instituteId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalSchools(instituteId: string, schools: School[]): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(
      `${LOCAL_SCHOOLS_STORAGE_PREFIX}${instituteId}`,
      JSON.stringify(schools)
    );
  } catch {
    // ignore quota errors
  }
}

function readSchoolOverrides(instituteId: string): Record<string, SchoolOverrideRecord> {
  try {
    if (typeof window === "undefined" || !window.localStorage) return {};
    const raw = window.localStorage.getItem(`${LOCAL_SCHOOLS_OVERRIDES_PREFIX}${instituteId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeSchoolOverrides(
  instituteId: string,
  overrides: Record<string, SchoolOverrideRecord>
): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(
      `${LOCAL_SCHOOLS_OVERRIDES_PREFIX}${instituteId}`,
      JSON.stringify(overrides)
    );
  } catch {
    // ignore quota errors
  }
}

function readDeletedSchoolKeys(instituteId: string): Set<string> {
  try {
    if (typeof window === "undefined" || !window.localStorage) return new Set();
    const raw = window.localStorage.getItem(`${LOCAL_SCHOOLS_DELETED_PREFIX}${instituteId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function writeDeletedSchoolKeys(instituteId: string, keys: Set<string>): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(
      `${LOCAL_SCHOOLS_DELETED_PREFIX}${instituteId}`,
      JSON.stringify(Array.from(keys))
    );
  } catch {
    // ignore quota errors
  }
}

function buildSeedSchools(instituteId?: string | null): School[] {
  return VERIFIED_SEED_SCHOOLS.map((s, idx) => ({
    id: `seed-${idx + 1}`,
    institute_id: instituteId || undefined,
    name: s.name,
    normalized_name: normalizeSchoolKey(s.name),
    board: s.board,
    district: s.district,
    school_type: s.school_type,
    medium: s.medium,
    is_active: true,
    is_local_fallback: true,
  }));
}

async function propagateSchoolRenameToStudentNotes(
  instituteId: string | null,
  oldKey: string,
  newName: string | null
): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !oldKey) return;
  try {
    let q = supabase.from("students").select("id, notes");
    if (instituteId) q = q.eq("institute_id", instituteId);
    const { data: studentRows } = await q;
    if (!studentRows || studentRows.length === 0) return;

    for (const row of studentRows as Array<{ id: string; notes?: string | null }>) {
      const ext = extractExtendedProfile(row.notes);
      const rawSchool = ext.school_name;
      if (!rawSchool) continue;
      if (normalizeSchoolKey(rawSchool) !== oldKey) continue;

      const rawNotes = String(row.notes || "");
      let updatedNotes = rawNotes;
      if (newName) {
        if (/School:\s*[^|\n]+/i.test(rawNotes)) {
          updatedNotes = rawNotes.replace(/School:\s*[^|\n]+/i, `School: ${newName}`);
        } else if (rawNotes.trim().startsWith("{")) {
          try {
            const parsed = JSON.parse(rawNotes);
            parsed.school_name = newName;
            updatedNotes = JSON.stringify(parsed);
          } catch {
            // keep existing
          }
        }
      } else {
        updatedNotes = rawNotes.replace(/\|?\s*School:\s*[^|\n]+/i, "").trim();
      }

      const updatePayload: Record<string, any> = { notes: updatedNotes };
      const { error } = await supabase
        .from("students")
        .update({ ...updatePayload, school_name: newName })
        .eq("id", row.id);
      if (error) {
        await supabase.from("students").update(updatePayload).eq("id", row.id);
      }
    }
  } catch {
    // non-fatal best-effort student notes sync
  }
}

export const schoolsService = {
  /**
   * Fetches all active schools in the institute's master list.
   * Gracefully merges verified seed schools + derived student schools + localStorage overrides
   * if the `public.schools` table has not yet been migrated.
   */
  async getSchools(forceRefresh = false): Promise<{
    data: School[];
    error: string | null;
    isLocalFallback: boolean;
  }> {
    const instituteId = await resolveInstituteId(supabase);
    const instKey = instituteId || "default";
    const cacheKey = `schools:list:${instKey}`;

    if (!forceRefresh) {
      const cached = getQueryCache<{
        data: School[];
        error: string | null;
        isLocalFallback: boolean;
      }>(cacheKey);
      if (cached?.data && cached.isFresh) {
        return cached.data;
      }
    }

    const byKey = new Map<string, School>();
    const overrides = readSchoolOverrides(instKey);
    const deletedKeys = readDeletedSchoolKeys(instKey);
    let dbTableAvailable = false;

    const addCandidate = (school: School) => {
      if (deletedKeys.has(school.id)) return;
      const canonicalName = resolveCanonicalSchoolName(school.name) || school.name;
      const baseKey = normalizeSchoolKey(canonicalName);
      if (!baseKey || deletedKeys.has(baseKey)) return;

      const override = overrides[school.id] || overrides[baseKey];
      const finalName =
        override?.name
          ? cleanSchoolDisplayName(override.name) || canonicalName
          : canonicalName;
      const finalKey = normalizeSchoolKey(finalName);
      if (!finalKey || deletedKeys.has(finalKey)) return;

      const resolvedSchool: School = {
        ...school,
        name: finalName,
        normalized_name: finalKey,
        board: override?.board !== undefined ? override.board : (school.board || "CBSE"),
        district: override?.district !== undefined ? override.district : (school.district || "Mathura"),
        school_type:
          override?.school_type !== undefined ? override.school_type : (school.school_type || "Private"),
        medium: override?.medium !== undefined ? override.medium : (school.medium || "English"),
        is_active: override?.is_active !== undefined ? override.is_active : school.is_active,
      };

      const existing = byKey.get(finalKey);
      if (!existing) {
        byKey.set(finalKey, resolvedSchool);
      } else if (existing.is_local_fallback && !resolvedSchool.is_local_fallback) {
        byKey.set(finalKey, resolvedSchool);
      }
    };

    // 1. Seed schools baseline
    for (const s of buildSeedSchools(instituteId)) {
      addCandidate(s);
    }

    // 2. LocalStorage saved schools
    for (const s of readLocalSchools(instKey)) {
      addCandidate(s);
    }

    if (isSupabaseConfigured && supabase) {
      // 3. Query `public.schools` table if available
      try {
        let q = supabase
          .from("schools")
          .select("*")
          .eq("is_active", true)
          .order("name", { ascending: true });
        if (instituteId) {
          q = q.eq("institute_id", instituteId);
        }
        const { data, error } = await q;
        if (!error && Array.isArray(data)) {
          dbTableAvailable = true;
          for (const row of data) {
            addCandidate({
              id: row.id,
              institute_id: row.institute_id,
              name: row.name,
              normalized_name: row.normalized_name || normalizeSchoolKey(row.name),
              board: row.board,
              district: row.district,
              school_type: row.school_type,
              medium: row.medium,
              is_active: row.is_active !== false,
              created_at: row.created_at,
              updated_at: row.updated_at,
              is_local_fallback: false,
            });
          }
        }
      } catch {
        // Table not yet created — continue with fallback
      }

      // 4. Derive unique schools from existing students records and normalize via canonical names
      try {
        let sq = supabase.from("students").select("id, notes");
        if (instituteId) {
          sq = sq.eq("institute_id", instituteId);
        }
        const { data: studentRows } = await sq;
        if (Array.isArray(studentRows)) {
          for (const row of studentRows) {
            const ext = extractExtendedProfile((row as any).notes);
            const canonicalName = resolveCanonicalSchoolName(ext.school_name);
            if (!canonicalName) continue;
            const key = normalizeSchoolKey(canonicalName);
            if (!key) continue;
            addCandidate({
              id: `derived-${key.replace(/\s+/g, "-")}`,
              institute_id: instituteId || undefined,
              name: canonicalName,
              normalized_name: key,
              board: "CBSE",
              district: "Mathura",
              school_type: "Private",
              medium: "English",
              is_active: true,
              is_local_fallback: true,
            });
          }
        }
      } catch {
        // ignore
      }
    }

    const list = Array.from(byKey.values())
      .filter((s) => s.is_active !== false)
      .sort((a, b) => a.name.localeCompare(b.name));
    const envelope = {
      data: list,
      error: null,
      isLocalFallback: !dbTableAvailable,
    };
    setQueryCache(cacheKey, envelope);
    return envelope;
  },

  /**
   * Creates or returns an existing school by normalized name.
   */
  async createSchool(input: {
    name: string;
    board?: string;
    district?: string;
    school_type?: string;
    medium?: string;
    address?: string;
    contact_phone?: string;
  }): Promise<{ data: School | null; error: string | null; persistedToDb: boolean }> {
    const cleanedName = cleanSchoolDisplayName(input.name);
    if (!cleanedName) {
      return { data: null, error: "Please enter a valid school name.", persistedToDb: false };
    }

    const normalized = normalizeSchoolKey(cleanedName);
    if (!normalized) {
      return { data: null, error: "School name cannot be empty.", persistedToDb: false };
    }

    const instituteId = await resolveInstituteId(supabase);
    const instKey = instituteId || "default";

    const deletedKeys = readDeletedSchoolKeys(instKey);
    if (deletedKeys.has(normalized)) {
      deletedKeys.delete(normalized);
      writeDeletedSchoolKeys(instKey, deletedKeys);
    }

    const existingRes = await this.getSchools();
    const duplicate = existingRes.data.find(
      (s) => (s.normalized_name || normalizeSchoolKey(s.name)) === normalized
    );
    if (duplicate) {
      return {
        data: duplicate,
        error: null,
        persistedToDb: !duplicate.is_local_fallback,
      };
    }

    const resolvedType = (input.school_type || "Private") as School["school_type"];
    const resolvedMedium = (input.medium || "English") as School["medium"];

    const newSchoolPayload = {
      ...(instituteId ? { institute_id: instituteId } : {}),
      name: cleanedName,
      normalized_name: normalized,
      board: input.board?.trim() || "CBSE",
      district: input.district?.trim() || "Mathura",
      school_type: resolvedType,
      medium: resolvedMedium,
      address: input.address?.trim() || undefined,
      contact_phone: input.contact_phone?.trim() || undefined,
      is_active: true,
    };

    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from("schools")
          .insert([newSchoolPayload])
          .select("*")
          .single();

        if (!error && data) {
          invalidateQueryCache("schools:");
          return {
            data: {
              id: data.id,
              institute_id: data.institute_id,
              name: data.name,
              normalized_name: data.normalized_name || normalized,
              board: data.board,
              district: data.district,
              school_type: data.school_type,
              medium: data.medium,
              is_active: true,
              is_local_fallback: false,
            },
            error: null,
            persistedToDb: true,
          };
        }
      } catch {
        // Fallback to localStorage below
      }
    }

    const localList = readLocalSchools(instKey);
    const localRecord: School = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      institute_id: instituteId || undefined,
      name: cleanedName,
      normalized_name: normalized,
      board: input.board?.trim() || "CBSE",
      district: input.district?.trim() || "Mathura",
      school_type: resolvedType,
      medium: resolvedMedium,
      is_active: true,
      is_local_fallback: true,
    };
    writeLocalSchools(instKey, [...localList, localRecord]);
    invalidateQueryCache("schools:");
    return { data: localRecord, error: null, persistedToDb: false };
  },

  /**
   * Updates an existing school record (supports both Master DB rows and Seed/Derived schools).
   */
  async updateSchool(
    schoolId: string,
    updates: Partial<Pick<School, "name" | "board" | "district" | "school_type" | "medium" | "is_active">>,
    previousName?: string
  ): Promise<{ success: boolean; error: string | null }> {
    const instituteId = await resolveInstituteId(supabase);
    const instKey = instituteId || "default";

    const cleanedName = updates.name ? cleanSchoolDisplayName(updates.name) : undefined;
    if (updates.name !== undefined && !cleanedName) {
      return { success: false, error: "School name cannot be empty." };
    }

    const oldKey = previousName ? normalizeSchoolKey(previousName) : "";
    const newKey = cleanedName ? normalizeSchoolKey(cleanedName) : oldKey;

    const overrides = readSchoolOverrides(instKey);
    const overrideEntry: SchoolOverrideRecord = {
      ...(overrides[schoolId] || {}),
      ...(oldKey ? overrides[oldKey] || {} : {}),
      ...(cleanedName ? { name: cleanedName } : {}),
      ...(updates.board !== undefined ? { board: updates.board } : {}),
      ...(updates.district !== undefined ? { district: updates.district } : {}),
      ...(updates.school_type !== undefined ? { school_type: updates.school_type } : {}),
      ...(updates.medium !== undefined ? { medium: updates.medium } : {}),
      ...(updates.is_active !== undefined ? { is_active: updates.is_active } : {}),
      original_key: oldKey || undefined,
      updated_at: new Date().toISOString(),
    };
    overrides[schoolId] = overrideEntry;
    if (oldKey) {
      overrides[oldKey] = overrideEntry;
    }
    if (newKey) {
      overrides[newKey] = overrideEntry;
    }
    writeSchoolOverrides(instKey, overrides);

    const localList = readLocalSchools(instKey);
    const idx = localList.findIndex(
      (s) => s.id === schoolId || (oldKey && normalizeSchoolKey(s.name) === oldKey)
    );
    if (idx !== -1) {
      localList[idx] = {
        ...localList[idx],
        ...updates,
        ...(cleanedName ? { name: cleanedName, normalized_name: newKey } : {}),
      };
      writeLocalSchools(instKey, localList);
    } else if (cleanedName) {
      writeLocalSchools(instKey, [
        ...localList,
        {
          id: schoolId,
          institute_id: instituteId || undefined,
          name: cleanedName,
          normalized_name: newKey,
          board: updates.board || "CBSE",
          district: updates.district || "Mathura",
          school_type: updates.school_type || "Private",
          medium: updates.medium || "English",
          is_active: updates.is_active !== false,
          is_local_fallback: true,
        },
      ]);
    }

    const isSyntheticId =
      schoolId.startsWith("local-") ||
      schoolId.startsWith("seed-") ||
      schoolId.startsWith("derived-");

    if (!isSyntheticId && isSupabaseConfigured && supabase) {
      try {
        const dbPayload: Record<string, any> = {
          updated_at: new Date().toISOString(),
        };
        if (cleanedName) {
          dbPayload.name = cleanedName;
          dbPayload.normalized_name = newKey;
        }
        if (updates.board !== undefined) dbPayload.board = updates.board;
        if (updates.district !== undefined) dbPayload.district = updates.district;
        if (updates.school_type !== undefined) dbPayload.school_type = updates.school_type;
        if (updates.medium !== undefined) dbPayload.medium = updates.medium;
        if (updates.is_active !== undefined) dbPayload.is_active = updates.is_active;

        let q = supabase.from("schools").update(dbPayload).eq("id", schoolId);
        if (instituteId) q = q.eq("institute_id", instituteId);
        await q;
      } catch {
        // Fallback handled via localStorage override above
      }
    }

    if (oldKey && cleanedName && oldKey !== newKey) {
      await propagateSchoolRenameToStudentNotes(instituteId, oldKey, cleanedName);
    }

    invalidateQueryCache("schools:");
    invalidateQueryCache("students:");
    return { success: true, error: null };
  },

  async deleteSchool(
    schoolOrId: Pick<School, "id" | "name"> | string
  ): Promise<{ success: boolean; error: string | null }> {
    const instituteId = await resolveInstituteId(supabase);
    const instKey = instituteId || "default";

    const schoolId = typeof schoolOrId === "string" ? schoolOrId : schoolOrId.id;
    const schoolName = typeof schoolOrId === "string" ? "" : schoolOrId.name;
    const normalizedKey = schoolName ? normalizeSchoolKey(schoolName) : "";

    const deletedKeys = readDeletedSchoolKeys(instKey);
    if (schoolId) deletedKeys.add(schoolId);
    if (normalizedKey) deletedKeys.add(normalizedKey);
    writeDeletedSchoolKeys(instKey, deletedKeys);

    const localList = readLocalSchools(instKey);
    const filtered = localList.filter(
      (s) =>
        s.id !== schoolId &&
        (!normalizedKey || normalizeSchoolKey(s.name) !== normalizedKey)
    );
    writeLocalSchools(instKey, filtered);

    const isSyntheticId =
      schoolId.startsWith("local-") ||
      schoolId.startsWith("seed-") ||
      schoolId.startsWith("derived-");

    if (!isSyntheticId && isSupabaseConfigured && supabase) {
      try {
        let q = supabase.from("schools").delete().eq("id", schoolId);
        if (instituteId) q = q.eq("institute_id", instituteId);
        const { error } = await q;
        if (error) {
          let softQ = supabase
            .from("schools")
            .update({ is_active: false, updated_at: new Date().toISOString() })
            .eq("id", schoolId);
          if (instituteId) softQ = softQ.eq("institute_id", instituteId);
          await softQ;
        }
      } catch {
        // Handled by local deleted set
      }
    }

    invalidateQueryCache("schools:");
    return { success: true, error: null };
  },

  async mergeDuplicateSchools(
    sourceSchoolId: string,
    targetSchoolId: string
  ): Promise<{ success: boolean; reassignedCount: number; error: string | null }> {
    if (!sourceSchoolId || !targetSchoolId || sourceSchoolId === targetSchoolId) {
      return {
        success: false,
        reassignedCount: 0,
        error: "Please select two different schools to merge.",
      };
    }

    const instituteId = await resolveInstituteId(supabase);
    const allSchoolsRes = await this.getSchools();
    const sourceSchool = allSchoolsRes.data.find((s) => s.id === sourceSchoolId);
    const targetSchool = allSchoolsRes.data.find((s) => s.id === targetSchoolId);

    if (!sourceSchool || !targetSchool) {
      return {
        success: false,
        reassignedCount: 0,
        error: "Selected schools could not be found.",
      };
    }

    let reassignedCount = 0;
    const isSourceSynthetic =
      sourceSchoolId.startsWith("local-") ||
      sourceSchoolId.startsWith("seed-") ||
      sourceSchoolId.startsWith("derived-");
    const isTargetSynthetic =
      targetSchoolId.startsWith("local-") ||
      targetSchoolId.startsWith("seed-") ||
      targetSchoolId.startsWith("derived-");

    if (!isSourceSynthetic && !isTargetSynthetic && isSupabaseConfigured && supabase) {
      try {
        const { data: rpcData, error: rpcErr } = await supabase.rpc("merge_duplicate_schools", {
          p_source_school_id: sourceSchoolId,
          p_target_school_id: targetSchoolId,
        });
        if (!rpcErr && rpcData && (rpcData as any).success) {
          reassignedCount = Number((rpcData as any).reassigned_students) || 0;
        }
      } catch {
        // Fallback below
      }
    }

    const sourceKey = normalizeSchoolKey(sourceSchool.name);
    await propagateSchoolRenameToStudentNotes(instituteId, sourceKey, targetSchool.name);

    await this.deleteSchool(sourceSchool);

    invalidateQueryCache("schools:");
    invalidateQueryCache("students:");
    return {
      success: true,
      reassignedCount,
      error: null,
    };
  },
};
