import React, { useEffect, useMemo, useState } from "react";
import { Search, Plus, Check, Building2, X } from "lucide-react";
import { schoolsService } from "../../services/schoolsService";
import type { School } from "../../types";

interface SchoolSelectorProps {
  value: string;
  schoolId?: string;
  onSelect: (school: {
    school_id?: string;
    school_name: string;
    board?: string;
    school_type?: string;
    medium?: string;
    district?: string;
    address?: string;
    contact_phone?: string;
  }) => void;
  allowCreate?: boolean;
  label?: string;
  placeholder?: string;
}

export const SchoolSelector: React.FC<SchoolSelectorProps> = ({
  value,
  schoolId,
  onSelect,
  allowCreate = true,
  label = "Current School Name",
  placeholder = "Search or select school from master list...",
}) => {
  const [schools, setSchools] = useState<School[]>([]);
  const [query, setQuery] = useState(value || "");
  const [isOpen, setIsOpen] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newBoard, setNewBoard] = useState("CBSE");
  const [newType, setNewType] = useState("private");
  const [newDistrict, setNewDistrict] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [isSavingNew, setIsSavingNew] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    setQuery(value || "");
  }, [value]);

  useEffect(() => {
    let active = true;
    schoolsService.getSchools().then((res) => {
      if (active) setSchools(res.data || []);
    });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter((s) =>
      [s.name, s.board || "", s.district || "", s.location || ""]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [schools, query]);

  const handleChoose = (s: School) => {
    setQuery(s.name);
    setIsOpen(false);
    setShowAddForm(false);
    onSelect({
      school_id: s.is_local_fallback ? undefined : s.id,
      school_name: s.name,
      board: s.board || undefined,
      school_type: s.school_type || undefined,
      medium: s.medium || undefined,
      district: s.district || undefined,
      address: s.address || undefined,
      contact_phone: s.contact_phone || undefined,
    });
  };

  const handleQuickAdd = async () => {
    const candidate = (newName || query).trim();
    if (candidate.length < 2) {
      setAddError("Enter a school name (minimum 2 characters).");
      return;
    }
    setIsSavingNew(true);
    setAddError(null);
    try {
      const res = await schoolsService.createSchool({
        name: candidate,
        board: newBoard,
        school_type: newType,
        district: newDistrict,
        address: newAddress,
      });
      if (!res.data) {
        setAddError(res.error || "Could not add school.");
        return;
      }
      setSchools((prev) => {
        const exists = prev.some((item) => item.id === res.data!.id);
        return exists ? prev : [...prev, res.data!].sort((a, b) => a.name.localeCompare(b.name));
      });
      handleChoose(res.data);
      setNewName("");
      setNewAddress("");
    } finally {
      setIsSavingNew(false);
    }
  };

  return (
    <div className="space-y-1.5 relative">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-slate-700">{label}</label>
        {allowCreate && (
          <button
            type="button"
            onClick={() => {
              setNewName(query.trim());
              setShowAddForm((v) => !v);
              setIsOpen(false);
            }}
            className="text-[11px] font-bold text-[#16466f] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus size={12} />
            {showAddForm ? "Cancel Add" : "Add New School"}
          </button>
        )}
      </div>

      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            const next = e.target.value;
            setQuery(next);
            setIsOpen(true);
            onSelect({ school_id: undefined, school_name: next });
          }}
          placeholder={placeholder}
          className="w-full pl-8 pr-8 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-[#16466f]"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              onSelect({ school_id: undefined, school_name: "" });
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            aria-label="Clear school selection"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {isOpen && !showAddForm && (
        <div className="absolute z-30 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-lg max-h-52 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="p-3 text-xs text-slate-500 flex items-center justify-between gap-2">
              <span>No matching school found.</span>
              {allowCreate && query.trim().length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    setNewName(query.trim());
                    setShowAddForm(true);
                    setIsOpen(false);
                  }}
                  className="px-2 py-1 rounded-md bg-[#16466f] text-white text-[11px] font-bold cursor-pointer"
                >
                  + Add "{query.trim()}"
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((s) => {
                const isSelected =
                  (schoolId && s.id === schoolId) ||
                  s.name.toLowerCase() === query.trim().toLowerCase();
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleChoose(s)}
                    className={`w-full text-left px-3 py-2 text-xs hover:bg-blue-50/70 flex items-center justify-between gap-2 cursor-pointer ${
                      isSelected ? "bg-blue-50 text-[#102f50] font-bold" : "text-slate-700"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate flex items-center gap-1.5">
                        <Building2 size={12} className="text-slate-400 shrink-0" />
                        <span className="truncate">{s.name}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 pl-4">
                        {[s.board, s.school_type, s.district].filter(Boolean).join(" · ") ||
                          "Verified School Master"}
                      </div>
                    </div>
                    {isSelected && <Check size={14} className="text-emerald-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
          <div className="border-t border-slate-100 p-1.5 bg-slate-50 flex justify-end">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 px-2 py-0.5 cursor-pointer"
            >
              Close list
            </button>
          </div>
        </div>
      )}

      {showAddForm && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3 space-y-2.5 text-xs">
          <div className="font-bold text-[#102f50] text-[11px] uppercase tracking-wider">
            Add Verified School to Master List
          </div>
          {addError && <p className="text-[11px] text-rose-700 font-semibold">{addError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Official school name *"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
            />
            <input
              type="text"
              value={newDistrict}
              onChange={(e) => setNewDistrict(e.target.value)}
              placeholder="District / City (e.g. Mathura)"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
            />
            <select
              value={newBoard}
              onChange={(e) => setNewBoard(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
            >
              <option value="CBSE">CBSE</option>
              <option value="ICSE">ICSE</option>
              <option value="UP Board">UP Board</option>
              <option value="State Board">State Board</option>
              <option value="IB">IB</option>
              <option value="Navodaya / Sainik">Navodaya / Sainik</option>
              <option value="Other">Other</option>
            </select>
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
            >
              <option value="private">Private</option>
              <option value="government">Government</option>
              <option value="aided">Aided</option>
              <option value="other">Other</option>
            </select>
          </div>
          <input
            type="text"
            value={newAddress}
            onChange={(e) => setNewAddress(e.target.value)}
            placeholder="School address / landmark (optional)"
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-600 font-semibold text-[11px] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSavingNew}
              onClick={handleQuickAdd}
              className="px-3 py-1 rounded-lg bg-[#16466f] hover:bg-[#102f50] text-white font-bold text-[11px] cursor-pointer disabled:opacity-60"
            >
              {isSavingNew ? "Saving..." : "Save & Select School"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
