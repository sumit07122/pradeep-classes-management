import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, Users, Phone, ArrowRight, Sparkles } from "lucide-react";
import { Modal } from "../common";
import { supabase, isSupabaseConfigured } from "../../lib/supabase";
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

export const GlobalQuickSearchModal: React.FC<GlobalQuickSearchModalProps> = ({
  isOpen,
  onClose,
  userRole,
}) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [students, setStudents] = useState<QuickStudentResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const client = supabase;
    if (!isOpen || !isSupabaseConfigured || !client) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const { data } = await client
          .from("students")
          .select("id, full_name, admission_no, phone, parent_phone, class_name, batches(name)")
          .eq("status", "active")
          .order("full_name", { ascending: true })
          .limit(200);
        if (!active) return;
        setStudents(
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
    navigate(path);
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
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus-within:bg-white focus-within:border-[#16466f] transition">
          <Search size={16} className="text-slate-400 shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search student name, Admission ID (PC-2026...), or mobile..."
            className="w-full text-xs sm:text-sm bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
        </div>

        {/* Quick Module Shortcuts */}
        <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-bold">
          <button
            type="button"
            onClick={() => handleGoTo("/menu")}
            className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 hover:bg-indigo-100 inline-flex items-center gap-1"
          >
            <Sparkles size={11} /> All Modules
          </button>
          <button
            type="button"
            onClick={() => handleGoTo(destinationRoute)}
            className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-100 inline-flex items-center gap-1"
          >
            <Users size={11} /> {userRole === "accountant" ? "Fee Ledger" : userRole === "teacher" ? "Roll Call" : "Students"}
          </button>
          {(userRole === "owner" || userRole === "admin" || userRole === "super_admin") && (
            <button
              type="button"
              onClick={() => handleGoTo("/enquiries")}
              className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 hover:bg-amber-100"
            >
              Enquiries
            </button>
          )}
        </div>

        {/* Student Matches */}
        <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto rounded-xl border border-slate-100">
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
                  className="p-3 flex items-center justify-between gap-3 hover:bg-slate-50 transition"
                >
                  <button
                    type="button"
                    onClick={() => handleGoTo(destinationRoute)}
                    className="min-w-0 text-left flex-1"
                  >
                    <div className="font-extrabold text-xs sm:text-sm text-slate-900 truncate">
                      {s.full_name}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      {s.admission_no} • {s.batch_name || s.class_name || "Assigned"}
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {phoneNum && (
                      <a
                        href={`tel:${phoneNum.replace(/[^+\d]/g, "")}`}
                        className="p-1.5 rounded-lg border border-slate-200 text-[#16466f] hover:bg-slate-100"
                        title={`Call ${phoneNum}`}
                      >
                        <Phone size={13} />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleGoTo(destinationRoute)}
                      className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-blue-700"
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
