import React, { useEffect, useMemo, useState } from "react";
import { useInRouterContext, useNavigate } from "react-router-dom";
import { Search, Users, Phone, ArrowRight, Compass } from "lucide-react";
import { Modal } from "../common";
import { supabase, isSupabaseConfigured } from "../../lib/supabase";
import { getQueryCache, setQueryCache } from "../../utils/queryCache";
import { getActiveInstituteId } from "../../utils/tenantContext";
import { getQuickJumpModulesForRole } from "../../utils/navigationHelpers";
import type { UserRole } from "../../types";

export interface GlobalQuickSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  userRole: UserRole;
}

interface QuickStudentResult {
  id: string;
  full_name: string;
  admission_no: string;
  phone?: string | null;
  parent_phone?: string | null;
  class_name?: string | null;
  batch_name?: string | null;
}

function getQuickSearchCacheKey(): string {
  return `quickSearch:activeStudents:${getActiveInstituteId() || "default"}`;
}

interface GlobalQuickSearchModalInnerProps extends GlobalQuickSearchModalProps {
  navigateTo: (path: string) => void;
}

const GlobalQuickSearchModalInner: React.FC<GlobalQuickSearchModalInnerProps> = ({
  isOpen,
  onClose,
  userRole,
  navigateTo,
}) => {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const isStaff = userRole !== "student";
  const cacheKey = getQuickSearchCacheKey();
  const [students, setStudents] = useState<QuickStudentResult[]>(
    () => (isStaff ? getQueryCache<QuickStudentResult[]>(cacheKey)?.data ?? [] : [])
  );
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!isOpen || !isStaff || !isSupabaseConfigured || !client) return;
    const currentCacheKey = getQuickSearchCacheKey();
    const cached = getQueryCache<QuickStudentResult[]>(currentCacheKey);
    if (cached) {
      setStudents(cached.data);
      setSearchError(null);
      if (cached.isFresh) return;
    } else {
      setStudents([]);
    }
    let active = true;
    const load = async () => {
      if (!cached) setLoading(true);
      setSearchError(null);
      try {
        const instId = getActiveInstituteId();
        let queryBuilder = client
          .from("students")
          .select("id, full_name, admission_no, phone, parent_phone, class_name, batches(name)")
          .eq("status", "active")
          .order("full_name", { ascending: true })
          .limit(200);
        if (instId) {
          queryBuilder = queryBuilder.eq("institute_id", instId);
        }
        const { data, error } = await queryBuilder;
        if (!active) return;
        if (error) {
          setSearchError(error.message || "Unable to load students for quick search.");
          return;
        }
        const mapped: QuickStudentResult[] = (data || []).map((s: any) => ({
          id: s.id,
          full_name: s.full_name,
          admission_no: s.admission_no,
          phone: s.phone,
          parent_phone: s.parent_phone,
          class_name: s.class_name,
          batch_name: s.batches?.name || null,
        }));
        setStudents(mapped);
        setQueryCache(currentCacheKey, mapped);
      } catch (err: any) {
        if (active) {
          setSearchError(err?.message || "Unable to load students for quick search.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [isOpen, isStaff, cacheKey]);

  const q = query.trim().toLowerCase();
  const [remoteStudents, setRemoteStudents] = useState<QuickStudentResult[] | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!isOpen || !isStaff || !isSupabaseConfigured || !client) return;
    const clean = query
      .trim()
      .replace(/[(),*%"'\\]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (clean.length < 2) {
      setRemoteStudents(null);
      return;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const instId = getActiveInstituteId();
        const pattern = `%${clean}%`;
        let qb = client
          .from("students")
          .select("id, full_name, admission_no, phone, parent_phone, class_name, batches(name)")
          .or(
            `full_name.ilike.${pattern},admission_no.ilike.${pattern},phone.ilike.${pattern},parent_phone.ilike.${pattern}`
          )
          .order("full_name", { ascending: true })
          .limit(12);
        if (instId) {
          qb = qb.eq("institute_id", instId);
        }
        const { data, error } = await qb;
        if (!active || error) return;
        setRemoteStudents(
          (data || []).map((s: any) => ({
            id: s.id,
            full_name: s.full_name,
            admission_no: s.admission_no,
            phone: s.phone,
            parent_phone: s.parent_phone,
            class_name: s.class_name,
            batch_name: s.batches?.name || null,
          }))
        );
      } catch {
        // Fallback to local cached pool
      }
    }, 200);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, isOpen, isStaff]);

  const moduleMatches = useMemo(
    () => getQuickJumpModulesForRole(userRole, query).slice(0, q ? 6 : 5),
    [userRole, query, q]
  );

  const studentMatches = useMemo(() => {
    if (!isStaff) return [];
    if (!q) return students.slice(0, 4);
    const localFiltered = students
      .filter(
        (s) =>
          s.full_name.toLowerCase().includes(q) ||
          s.admission_no.toLowerCase().includes(q) ||
          (s.phone && s.phone.includes(q)) ||
          (s.parent_phone && s.parent_phone.includes(q))
      )
      .slice(0, 6);
    if (!remoteStudents || remoteStudents.length === 0) return localFiltered;
    const mergedMap = new Map<string, QuickStudentResult>();
    for (const s of [...localFiltered, ...remoteStudents]) {
      mergedMap.set(s.id, s);
    }
    return Array.from(mergedMap.values()).slice(0, 6);
  }, [isStaff, students, remoteStudents, q]);

  const studentBaseRoute =
    userRole === "accountant"
      ? "/fees"
      : userRole === "teacher"
      ? "/attendance"
      : "/students";

  const buildStudentTarget = (s: QuickStudentResult) => {
    if (studentBaseRoute === "/students") {
      return `/students?q=${encodeURIComponent(s.admission_no || s.full_name)}`;
    }
    return studentBaseRoute;
  };

  const flattenedTargets = useMemo(
    () => [
      ...moduleMatches.map((m) => m.path),
      ...studentMatches.map((s) => buildStudentTarget(s)),
    ],
    [moduleMatches, studentMatches, studentBaseRoute]
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query, isOpen]);

  const handleGoTo = (path: string) => {
    onClose();
    navigateTo(path);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (flattenedTargets.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flattenedTargets.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flattenedTargets.length) % flattenedTargets.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = flattenedTargets[activeIndex] ?? flattenedTargets[0];
      if (target) handleGoTo(target);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Quick Jump & Search"
      subtitle="Use ↑ ↓ and Enter to open any page or student record"
      maxWidth="lg"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:border-[#16466f] dark:focus-within:border-sky-400 transition">
          <Search size={16} className="text-slate-400 shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder={
              isStaff
                ? "Search pages, student names, Admission ID, or mobile..."
                : "Search portal pages (fees, exams, timetable, homework)..."
            }
            className="w-full text-sm bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 px-2 py-1 rounded-lg bg-slate-200/70 dark:bg-slate-800"
            >
              Clear
            </button>
          )}
        </div>

        {/* Workspace Pages & Modules */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
              <Compass size={12} /> Pages &amp; Modules
            </span>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {moduleMatches.length} shown
            </span>
          </div>

          {moduleMatches.length === 0 ? (
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 text-xs text-slate-500 dark:text-slate-400">
              No pages matched "{query}".
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {moduleMatches.map((mod, idx) => {
                const isSelected = activeIndex === idx;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => handleGoTo(mod.path)}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`p-2.5 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
                      isSelected
                        ? "border-[#16466f] bg-blue-50/70 dark:border-sky-500 dark:bg-sky-950/40"
                        : "border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111c2e] hover:border-slate-300 dark:hover:border-slate-700"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                        {mod.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {mod.section} · {mod.subtitle}
                      </div>
                    </div>
                    <ArrowRight size={14} className="text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Student Matches (Staff only) */}
        {isStaff && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <Users size={12} /> Active Students
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {studentMatches.length} matched
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
              {loading ? (
                <div className="p-5 text-center text-xs text-slate-400">Searching students...</div>
              ) : searchError ? (
                <div className="p-5 text-center text-xs text-rose-600 font-medium">{searchError}</div>
              ) : studentMatches.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-400">
                  No active students matched "{query}".
                </div>
              ) : (
                studentMatches.map((s, idx) => {
                  const flatIdx = moduleMatches.length + idx;
                  const isSelected = activeIndex === flatIdx;
                  const phoneNum = s.phone || s.parent_phone;
                  const target = buildStudentTarget(s);
                  return (
                    <div
                      key={s.id}
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      className={`p-3 flex items-center justify-between gap-3 transition ${
                        isSelected
                          ? "bg-blue-50/70 dark:bg-sky-950/40"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleGoTo(target)}
                        className="min-w-0 text-left flex-1"
                      >
                        <div className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-slate-100 truncate">
                          {s.full_name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                          {s.admission_no} • {s.batch_name || s.class_name || "Assigned"}
                        </div>
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {phoneNum && (
                          <a
                            href={`tel:${phoneNum.replace(/[^+\d]/g, "")}`}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[#16466f] dark:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title={`Call ${phoneNum}`}
                          >
                            <Phone size={13} />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleGoTo(target)}
                          className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-sky-950/60 hover:text-blue-700 dark:hover:text-sky-300"
                          title="Open in workspace"
                        >
                          <ArrowRight size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

const GlobalQuickSearchModalWithRouter: React.FC<GlobalQuickSearchModalProps> = (props) => {
  const navigate = useNavigate();
  return <GlobalQuickSearchModalInner {...props} navigateTo={(path) => navigate(path)} />;
};

export const GlobalQuickSearchModal: React.FC<GlobalQuickSearchModalProps> = (props) => {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return <GlobalQuickSearchModalWithRouter {...props} />;
  }
  return (
    <GlobalQuickSearchModalInner
      {...props}
      navigateTo={(path) => {
        if (typeof window !== "undefined") {
          window.location.assign(path);
        }
      }}
    />
  );
};
