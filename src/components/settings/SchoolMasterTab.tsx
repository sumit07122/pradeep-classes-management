import React, { useEffect, useState } from "react";
import {
  Building2,
  Plus,
  Search,
  Check,
  Pencil,
  Trash2,
  GitMerge,
  RefreshCw,
  X,
} from "lucide-react";
import { Button, Input, Badge, AlertNotice, LoadingSpinner, confirmAction } from "../common";
import { schoolsService } from "../../services/schoolsService";
import type { School } from "../../types";

export const SchoolMasterTab: React.FC = () => {
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [notice, setNotice] = useState<{ type: "success" | "error" | "info"; message: string } | null>(
    null
  );

  // Add new school form state
  const [newName, setNewName] = useState("");
  const [newBoard, setNewBoard] = useState("CBSE");
  const [newDistrict, setNewDistrict] = useState("Mathura");
  const [isAdding, setIsAdding] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingOriginalName, setEditingOriginalName] = useState<string>("");
  const [editName, setEditName] = useState("");
  const [editBoard, setEditBoard] = useState("");
  const [editDistrict, setEditDistrict] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Merge duplicates state
  const [mergeSourceId, setMergeSourceId] = useState("");
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [isMerging, setIsMerging] = useState(false);

  const loadSchools = async (force = false) => {
    setLoading(true);
    try {
      const res = await schoolsService.getSchools(force);
      setSchools(res.data);
    } catch (err: any) {
      setNotice({
        type: "error",
        message: err?.message || "Failed to load School Master list.",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSchools();
  }, []);

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setNotice({ type: "error", message: "Please enter a school name." });
      return;
    }

    setIsAdding(true);
    setNotice(null);
    try {
      const res = await schoolsService.createSchool({
        name: newName,
        board: newBoard,
        district: newDistrict,
        school_type: "Private",
        medium: "English",
      });

      if (res.error || !res.data) {
        setNotice({ type: "error", message: res.error || "Failed to add school." });
      } else {
        setNotice({
          type: "success",
          message: `School "${res.data.name}" added to master directory.`,
        });
        setNewName("");
        await loadSchools(true);
      }
    } finally {
      setIsAdding(false);
    }
  };

  const startEdit = (s: School) => {
    setEditingId(s.id);
    setEditingOriginalName(s.name);
    setEditName(s.name);
    setEditBoard(s.board || "CBSE");
    setEditDistrict(s.district || "Mathura");
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;
    if (!editName.trim()) {
      setNotice({ type: "error", message: "School name cannot be empty." });
      return;
    }
    setIsSavingEdit(true);
    setNotice(null);
    try {
      const res = await schoolsService.updateSchool(
        editingId,
        {
          name: editName.trim(),
          board: editBoard.trim() || "CBSE",
          district: editDistrict.trim() || "Mathura",
        },
        editingOriginalName
      );
      if (!res.success) {
        setNotice({ type: "error", message: res.error || "Failed to update school." });
      } else {
        setNotice({
          type: "success",
          message: `School updated to "${editName.trim()}".`,
        });
        setEditingId(null);
        setEditingOriginalName("");
        await loadSchools(true);
      }
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteSchool = async (s: School) => {
    const confirmed = await confirmAction(
      `Remove "${s.name}" from the School Master directory?`
    );
    if (!confirmed) return;

    setDeletingId(s.id);
    setNotice(null);
    try {
      const res = await schoolsService.deleteSchool(s);
      if (!res.success) {
        setNotice({ type: "error", message: res.error || "Failed to delete school." });
      } else {
        setNotice({
          type: "success",
          message: `School "${s.name}" removed from master list.`,
        });
        if (editingId === s.id) {
          setEditingId(null);
        }
        await loadSchools(true);
      }
    } finally {
      setDeletingId(null);
    }
  };

  const handleMergeSchools = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId) {
      setNotice({
        type: "error",
        message: "Please select two different schools to merge.",
      });
      return;
    }

    setIsMerging(true);
    setNotice(null);
    try {
      const res = await schoolsService.mergeDuplicateSchools(mergeSourceId, mergeTargetId);
      if (!res.success) {
        setNotice({ type: "error", message: res.error || "Failed to merge schools." });
      } else {
        setNotice({
          type: "success",
          message: `Duplicate school merged cleanly into canonical record.`,
        });
        setMergeSourceId("");
        setMergeTargetId("");
        await loadSchools(true);
      }
    } finally {
      setIsMerging(false);
    }
  };

  const filteredSchools = schools.filter((s) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      (s.board || "").toLowerCase().includes(q) ||
      (s.district || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {notice && (
        <AlertNotice
          type={notice.type}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Header & Quick Add Form */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Building2 size={18} className="text-[#16466f] dark:text-blue-400" />
              <span>Institute School Master Directory</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Canonical school records used across student admissions, edits, and bulk imports. You can edit or delete any school below.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw size={13} />}
            onClick={() => loadSchools(true)}
          >
            Refresh List
          </Button>
        </div>

        <form
          onSubmit={handleCreateSchool}
          className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 items-end"
        >
          <div className="sm:col-span-5">
            <Input
              label="School Name *"
              placeholder="e.g., Baba Pati Ram Vidhya Mandir"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Board
            </label>
            <select
              value={newBoard}
              onChange={(e) => setNewBoard(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:border-[#16466f] dark:focus:border-blue-500"
            >
              <option value="CBSE">CBSE</option>
              <option value="ICSE">ICSE</option>
              <option value="UP Board">UP Board</option>
              <option value="State Board">State Board</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <Input
              label="District / City"
              placeholder="Mathura"
              value={newDistrict}
              onChange={(e) => setNewDistrict(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              icon={<Plus size={14} />}
              isLoading={isAdding}
            >
              Add School
            </Button>
          </div>
        </form>
      </div>

      {/* Directory Table */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Active Schools ({filteredSchools.length})
            </span>
            <Badge variant="blue" size="sm">
              Canonical Deduped
            </Badge>
          </div>
          <div className="relative w-full sm:w-72">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search school, board, or city..."
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-[#16466f] dark:focus:border-blue-500"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-10 flex justify-center">
            <LoadingSpinner />
          </div>
        ) : filteredSchools.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">
            No matching schools found. Add a school above to register it in the master list.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-100 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#162338] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                  <th className="py-2.5 px-3 font-bold">SCHOOL NAME</th>
                  <th className="py-2.5 px-3 font-bold">BOARD</th>
                  <th className="py-2.5 px-3 font-bold">DISTRICT</th>
                  <th className="py-2.5 px-3 font-bold">STATUS</th>
                  <th className="py-2.5 px-3 font-bold text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredSchools.map((s) => {
                  const isEditing = editingId === s.id;
                  const isDeleting = deletingId === s.id;
                  return (
                    <tr
                      key={s.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-100">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 text-xs outline-none focus:border-[#16466f] dark:focus:border-blue-400"
                            aria-label="Edit school name"
                          />
                        ) : (
                          s.name
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        {isEditing ? (
                          <select
                            value={editBoard}
                            onChange={(e) => setEditBoard(e.target.value)}
                            className="w-28 h-8 px-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 text-xs outline-none"
                            aria-label="Edit school board"
                          >
                            <option value="CBSE">CBSE</option>
                            <option value="ICSE">ICSE</option>
                            <option value="UP Board">UP Board</option>
                            <option value="State Board">State Board</option>
                            <option value="Other">Other</option>
                          </select>
                        ) : (
                          s.board || "CBSE"
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editDistrict}
                            onChange={(e) => setEditDistrict(e.target.value)}
                            className="w-28 h-8 px-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 text-xs outline-none"
                            aria-label="Edit school district"
                          />
                        ) : (
                          s.district || "Mathura"
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge variant={s.is_local_fallback ? "blue" : "green"} size="sm">
                          {s.is_local_fallback ? "Canonical / Synced" : "Master DB"}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="primary"
                              icon={<Check size={12} />}
                              onClick={handleSaveEdit}
                              isLoading={isSavingEdit}
                            >
                              Save
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={<X size={12} />}
                              onClick={() => setEditingId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(s)}
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#16466f] dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition cursor-pointer"
                              title={`Edit ${s.name}`}
                              aria-label={`Edit ${s.name}`}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSchool(s)}
                              disabled={isDeleting}
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition cursor-pointer disabled:opacity-50"
                              title={`Delete ${s.name}`}
                              aria-label={`Delete ${s.name}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Duplicate School Merger */}
      {schools.length >= 2 && (
        <div className="bg-slate-50 dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <GitMerge size={16} className="text-[#16466f] dark:text-blue-400" />
              <span>Merge Duplicate School Records</span>
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Reassign all students from a duplicate school spelling into the canonical school record and remove the duplicate entry.
            </p>
          </div>

          <form
            onSubmit={handleMergeSchools}
            className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Duplicate School (Will be merged &amp; removed)
              </label>
              <select
                value={mergeSourceId}
                onChange={(e) => setMergeSourceId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs text-slate-800 dark:text-slate-100 outline-none"
              >
                <option value="">Select duplicate school...</option>
                {schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Canonical Target School (Keep)
              </label>
              <select
                value={mergeTargetId}
                onChange={(e) => setMergeTargetId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs text-slate-800 dark:text-slate-100 outline-none"
              >
                <option value="">Select canonical school...</option>
                {schools
                  .filter((s) => s.id !== mergeSourceId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <Button
                type="submit"
                variant="secondary"
                className="w-full"
                icon={<GitMerge size={14} />}
                isLoading={isMerging}
                disabled={!mergeSourceId || !mergeTargetId}
              >
                Merge
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
