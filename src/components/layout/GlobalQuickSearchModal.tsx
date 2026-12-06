import React, { useEffect, useState } from "react";
import { useInRouterContext, useNavigate } from "react-router-dom";
import { Search, Users, Phone, ArrowRight, Sparkles } from "lucide-react";
import { Modal } from "../common";
import { supabase, isSupabaseConfigured } from "../../lib/supabase";
import { getQueryCache, setQueryCache } from "../../utils/queryCache";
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

const QUICK_SEARCH_CACHE_KEY = "quickSearch:activeStudents";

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
  const [students, setStudents] = useState<QuickStudentResult[]>(
    () => getQueryCache<QuickStudentResult[]>(QUICK_SEARCH_CACHE_KEY)?.data ?? []
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const client = supabase;
    if (!isOpen || !isSupabaseConfigured || !client) return;
    const cached = getQueryCache<QuickStudentResult[]>(QUICK_SEARCH_CACHE_KEY);
    if (cached) {
      setStudents(cached.data);
      if (cached.isFresh) return;
    }
    let active = true;
    const load = async () => {
      if (!cached) setLoading(true);
      try {
        const { data } = await client
          .from("students")
          .select("id, full_name, admission_no, phone, parent_phone, class_name, batches(name)")
          .eq("status", "active")
          .order("full_name", { ascending: true })
          .limit(200);
        if (!active) return;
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
        setQueryCache(QUICK_SEARCH_CACHE_KEY, mapped);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [isOpen]);

  const q = query.trim().toLowerCase();
  const matches = q
    ? students
        .filter(
          (s) =>
            s.full_name.toLowerCase().includes(q) ||
            s.admission_no.toLowerCase().includes(q) ||
            (s.phone && s.phone.includes(q)) ||
            (s.parent_phone && s.parent_phone.includes(q))
        )
        .slice(0, 8)
    : students.slice(0, 5);

  const destinationRoute =
    userRole === "accountant"
      ? "/fees"
      : userRole === "teacher"
      ? "/attendance"
      : "/students";

  const handleGoTo = (path: string) => {
    onClose();
    navigateTo(path);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Quick Student & Module Search"
      subtitle="Ctrl+K • Jump anywhere in 1 tap"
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
            placeholder="Search student name, Admission ID (PC-2026...), or mobile..."
            className="w-full text-xs sm:text-sm bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
          />
        </div>

        {/* Quick Module Shortcuts */}
        <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-bold">
          <button
            type="button"
            onClick={() => handleGoTo("/menu")}
            className="px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 inline-flex items-center gap-1"
          >
            <Sparkles size={11} /> All Modules
          </button>
          <button
            type="button"
            onClick={() => handleGoTo(destinationRoute)}
            className="px-2.5 py-1 rounded-full bg-blue-50 dark:bg-sky-950/60 text-blue-700 dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-sky-900/70 inline-flex items-center gap-1"
          >
            <Users size={11} /> {userRole === "accountant" ? "Fee Ledger" : userRole === "teacher" ? "Roll Call" : "Students"}
          </button>
          {(userRole === "owner" || userRole === "admin") && (
            <button
              type="button"
              onClick={() => handleGoTo("/enquiries")}
              className="px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/70"
            >
              Enquiries
            </button>
          )}
        </div>

        {/* Student Matches */}
        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto rounded-xl border border-slate-100 dark:border-slate-800">
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-400">Searching students...</div>
          ) : matches.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No active students matched "{query}".
            </div>
          ) : (
            matches.map((s) => {
              const phoneNum = s.phone || s.parent_phone;
              return (
                <div
                  key={s.id}
                  className="p-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                >
                  <button
                    type="button"
                    onClick={() => handleGoTo(destinationRoute)}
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
                      onClick={() => handleGoTo(destinationRoute)}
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
