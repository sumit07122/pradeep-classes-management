import React, { useState, useEffect, useMemo } from "react";
import {
  Search,
  Plus,
  ArrowRightLeft,
  Edit2,
  Eye,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Trash2,
  FileText,
  Users,
  CheckCircle2,
  Layers,
  PhoneOff,
  Phone,
  LayoutList,
  FolderKanban,
  ArrowUpDown,
  X,
} from "lucide-react";
import { studentsService, type LiveBatchOption } from "../services/studentsService";
import {
  Button,
  Badge,
  EmptyState,
  LoadingSpinner,
  AlertNotice,
} from "../components/common";
import { AdmissionModal } from "../components/students/AdmissionModal";
import { StudentDetailDrawer } from "../components/students/StudentDetailDrawer";
import { BatchTransferModal } from "../components/students/BatchTransferModal";
import { StudentEditModal } from "../components/students/StudentEditModal";
import { StudentStatusModal } from "../components/students/StudentStatusModal";
import { StudentDeleteModal } from "../components/students/StudentDeleteModal";
import { printHtmlViaHiddenFrame } from "../utils/domHelpers";
import type { Student, StudentStatus } from "../types";

const STATUSES = [
  { id: "All", label: "All Students" },
  { id: "active", label: "Active" },
  { id: "on_hold", label: "On Hold" },
  { id: "alumni", label: "Alumni / Passed Out" },
  { id: "rusticated", label: "Rusticated / Suspended" },
  { id: "dropped_out", label: "Dropped Out" },
  { id: "archived", label: "Archived" },
] as const;

type SortOption =
  | "admission_asc"
  | "admission_desc"
  | "name_asc"
  | "class_asc"
  | "batch_asc"
  | "newest";

type ViewMode = "table" | "grouped";

function normalizeStatus(status?: string): string {
  const raw = (status || "active").toLowerCase().replace(/\s+/g, "_");
  return raw === "inactive" ? "archived" : raw;
}

function getClassRank(className?: string): number {
  const c = (className || "").trim().toLowerCase();
  if (!c) return 999;
  if (c.includes("nursery")) return -2;
  if (c.includes("lkg")) return -1;
  if (c.includes("ukg") || c === "kg") return 0;
  if (/^i(st)?\b/.test(c)) return 1;
  if (/^ii(nd)?\b/.test(c)) return 2;
  if (/^iii(rd)?\b/.test(c)) return 3;
  if (/^iv(th)?\b/.test(c)) return 4;
  if (/^v(th)?\b/.test(c)) return 5;
  if (/^vi(th)?\b/.test(c)) return 6;
  if (/^vii(th)?\b/.test(c)) return 7;
  if (/^viii(th)?\b/.test(c)) return 8;
  if (/^ix(th)?\b/.test(c)) return 9;
  if (/^x(th)?\b/.test(c)) return 10;
  if (/^xi(th)?\b/.test(c)) return 11;
  if (/^xii(th)?\b/.test(c)) return 12;
  const num = c.match(/\d+/);
  if (num) return parseInt(num[0], 10);
  if (c.includes("dropper") || c.includes("repeat")) return 13;
  return 500;
}

function getStatusBadgeProps(status?: string) {
  const norm = normalizeStatus(status);
  switch (norm) {
    case "active":
      return { variant: "success" as const, label: "Active" };
    case "on_hold":
      return { variant: "warning" as const, label: "On Hold" };
    case "alumni":
      return { variant: "blue" as const, label: "Alumni" };
    case "rusticated":
      return { variant: "red" as const, label: "Rusticated" };
    case "dropped_out":
      return { variant: "amber" as const, label: "Dropped Out" };
    case "archived":
    default:
      return { variant: "neutral" as const, label: "Archived" };
  }
}

export const Students: React.FC = () => {
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ message: string; type: "success" | "error" } | null>(null);

  // Filters, Sorting & View Mode
  const [query, setQuery] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState("All");
  const [selectedClass, setSelectedClass] = useState("All");
  const [selectedStatus, setSelectedStatus] = useState<StudentStatus | "All">("All");
  const [missingPhoneOnly, setMissingPhoneOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>("admission_asc");
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [collapsedBatches, setCollapsedBatches] = useState<Record<string, boolean>>({});

  // Pagination (Table View)
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);

  // Batches for filter
  const [batches, setBatches] = useState<LiveBatchOption[]>([]);

  // Modals & Drawers
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedStudentForDrawer, setSelectedStudentForDrawer] = useState<Student | null>(null);
  const [selectedStudentForTransfer, setSelectedStudentForTransfer] = useState<Student | null>(null);
  const [selectedStudentForEdit, setSelectedStudentForEdit] = useState<Student | null>(null);
  const [selectedStudentForStatus, setSelectedStudentForStatus] = useState<Student | null>(null);
  const [selectedStudentForDelete, setSelectedStudentForDelete] = useState<Student | null>(null);

  useEffect(() => {
    async function fetchBatches() {
      const list = await studentsService.getLiveBatches();
      setBatches(list);
    }
    fetchBatches();
  }, []);

  const loadStudents = async () => {
    setLoading(true);
    try {
      const res = await studentsService.getStudents({});
      if (res.error) {
        setNotice({ message: res.error, type: "error" });
      }
      setAllStudents(res.data);
    } catch (err: any) {
      setNotice({ message: err?.message || "Failed to load students.", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStudents();
  }, []);

  // Derived stats & dynamic class list
  const stats = useMemo(() => {
    const statusCounts: Record<string, number> = { All: allStudents.length };
    let missingPhoneCount = 0;
    const batchSet = new Set<string>();
    const classSet = new Set<string>();

    allStudents.forEach((s) => {
      const norm = normalizeStatus(s.status);
      statusCounts[norm] = (statusCounts[norm] || 0) + 1;
      if (!s.phone?.trim() && !s.parent_phone?.trim()) {
        missingPhoneCount += 1;
      }
      if (s.batch_id) batchSet.add(s.batch_id);
      if (s.class_name?.trim()) classSet.add(s.class_name.trim());
    });

    const dynamicClasses = Array.from(classSet).sort((a, b) => {
      const diff = getClassRank(a) - getClassRank(b);
      return diff !== 0 ? diff : a.localeCompare(b);
    });

    return {
      statusCounts,
      activeCount: statusCounts["active"] || 0,
      missingPhoneCount,
      batchesCovered: batchSet.size,
      dynamicClasses,
    };
  }, [allStudents]);

  // Filtered + Sorted list
  const filteredStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = allStudents.filter((s) => {
      if (selectedStatus !== "All" && normalizeStatus(s.status) !== selectedStatus) {
        return false;
      }
      if (selectedBatchId !== "All" && s.batch_id !== selectedBatchId) {
        return false;
      }
      if (selectedClass !== "All" && (s.class_name || "").trim() !== selectedClass) {
        return false;
      }
      if (missingPhoneOnly && (s.phone?.trim() || s.parent_phone?.trim())) {
        return false;
      }
      if (q) {
        const hay = `${s.full_name} ${s.admission_no} ${s.phone || ""} ${s.parent_name || ""} ${s.batch_name || ""} ${s.class_name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "admission_asc":
          return (a.admission_no || "").localeCompare(b.admission_no || "");
        case "admission_desc":
          return (b.admission_no || "").localeCompare(a.admission_no || "");
        case "name_asc":
          return (a.full_name || "").localeCompare(b.full_name || "");
        case "class_asc": {
          const diff = getClassRank(a.class_name) - getClassRank(b.class_name);
          return diff !== 0 ? diff : (a.full_name || "").localeCompare(b.full_name || "");
        }
        case "batch_asc": {
          const cmp = (a.batch_name || "Unassigned").localeCompare(b.batch_name || "Unassigned");
          return cmp !== 0 ? cmp : (a.admission_no || "").localeCompare(b.admission_no || "");
        }
        case "newest":
        default:
          return (b.created_at || "").localeCompare(a.created_at || "");
      }
    });
  }, [allStudents, query, selectedBatchId, selectedClass, selectedStatus, missingPhoneOnly, sortBy]);

  // Paginated slice (Table View)
  const effectivePageSize = pageSize === -1 ? Math.max(1, filteredStudents.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / effectivePageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedStudents = useMemo(() => {
    const start = (safePage - 1) * effectivePageSize;
    return filteredStudents.slice(start, start + effectivePageSize);
  }, [filteredStudents, safePage, effectivePageSize]);

  // Grouped by Batch (Grouped View)
  const groupedByBatch = useMemo(() => {
    const groups: Record<string, { batchName: string; students: Student[] }> = {};
    filteredStudents.forEach((s) => {
      const key = s.batch_name || "Unassigned";
      if (!groups[key]) {
        groups[key] = { batchName: key, students: [] };
      }
      groups[key].students.push(s);
    });
    return Object.values(groups).sort((a, b) => a.batchName.localeCompare(b.batchName));
  }, [filteredStudents]);

  const hasActiveFilters =
    Boolean(query.trim()) ||
    selectedBatchId !== "All" ||
    selectedClass !== "All" ||
    selectedStatus !== "All" ||
    missingPhoneOnly;

  const clearAllFilters = () => {
    setQuery("");
    setSelectedBatchId("All");
    setSelectedClass("All");
    setSelectedStatus("All");
    setMissingPhoneOnly(false);
    setPage(1);
  };

  const handleStudentAdded = (
    newStudent: Student,
    options?: { credentialsProvisioned?: boolean }
  ) => {
    const credsText = options?.credentialsProvisioned
      ? " Portal login credentials created and ready for dispatch."
      : "";
    setNotice({
      message: `Student ${newStudent.full_name} enrolled successfully with Admission ID ${newStudent.admission_no}.${credsText}`,
      type: "success",
    });
    setPage(1);
    loadStudents();
  };

  const handleStudentUpdated = (updated: Student) => {
    setNotice({
      message: `Student ${updated.full_name} updated successfully.`,
      type: "success",
    });
    setAllStudents((prev) =>
      prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s))
    );
    if (selectedStudentForDrawer?.id === updated.id) {
      setSelectedStudentForDrawer((prev) =>
        prev ? { ...prev, ...updated } : updated
      );
    }
    loadStudents();
  };

  const handleTransferSuccess = () => {
    setNotice({
      message: "Batch transfer completed and recorded in audit history.",
      type: "success",
    });
    loadStudents();
  };

  const handlePrintCredentialsRoster = () => {
    const esc = (v?: string | null) =>
      String(v || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    const grouped: Record<string, Student[]> = {};
    [...allStudents]
      .sort((a, b) => (a.admission_no || "").localeCompare(b.admission_no || ""))
      .forEach((s) => {
        const key = s.batch_name || "Unassigned Batch";
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push(s);
      });

    const sections = Object.entries(grouped)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([batch, list]) => `
        <div class="batch-block">
          <h3>${esc(batch)} (${list.length} Students)</h3>
          <table>
            <thead>
              <tr><th>#</th><th>Admission ID</th><th>Student Name</th><th>Class</th><th>Portal Status</th><th>Mobile</th></tr>
            </thead>
            <tbody>
              ${list
                .map(
                  (s, i) =>
                    `<tr><td>${i + 1}</td><td class="mono">${esc(s.admission_no)}</td><td><b>${esc(s.full_name)}</b></td><td>${esc(s.class_name || "—")}</td><td class="mono">${s.profile_id ? "Provisioned" : "Pending Setup"}</td><td class="mono">${esc(s.phone || s.parent_phone || "—")}</td></tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>`
      )
      .join("");

    const html = `<!doctype html><html><head><title>Pradeep Classes — Student Credentials Roster</title>
      <style>
        body{font-family:system-ui,-apple-system,sans-serif;color:#1e293b;padding:24px;font-size:12px}
        h1{margin:0;color:#102f50;font-size:20px} .sub{color:#64748b;margin:4px 0 18px}
        .batch-block{margin-bottom:24px;page-break-inside:avoid}
        h3{background:#102f50;color:#fff;padding:8px 12px;border-radius:6px 6px 0 0;margin:0;font-size:13px}
        table{width:100%;border-collapse:collapse;border:1px solid #cbd5e1}
        th,td{border:1px solid #e2e8f0;padding:6px 8px;text-align:left}
        th{background:#f8fafc;font-size:11px;text-transform:uppercase;color:#475569}
        .mono{font-family:ui-monospace,monospace}
        @media print{.no-print{display:none}}
      </style></head><body>
      <h1>Pradeep Classes — Official Student Portal Credentials Roster</h1>
      <div class="sub">Total Students: ${allStudents.length} · Portal: ${esc(window.location.origin)}/login · Generated: ${new Date().toLocaleDateString("en-IN")}</div>
      ${sections}
      </body></html>`;

    const ok = printHtmlViaHiddenFrame(html);
    if (!ok) {
      setNotice({ message: "Unable to open print preview for the Credentials Roster.", type: "error" });
    }
  };

  const toggleBatchCollapse = (batchName: string) => {
    setCollapsedBatches((prev) => ({ ...prev, [batchName]: !prev[batchName] }));
  };

  const renderStudentRow = (s: Student, index: number) => {
    const bp = getStatusBadgeProps(s.status);
    const displayPhone = s.phone?.trim() || s.parent_phone?.trim();

    return (
      <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
        <td className="text-xs font-mono text-slate-400 w-10">{index}</td>
        <td>
          <div
            className="student-cell cursor-pointer"
            onClick={() => setSelectedStudentForDrawer(s)}
          >
            <div className="student-avatar">
              {s.full_name
                .split(" ")
                .filter(Boolean)
                .map((x) => x[0])
                .slice(0, 2)
                .join("")
                .toUpperCase()}
            </div>
            <div>
              <b className="hover:text-[#16466f] transition-colors">{s.full_name}</b>
              {s.parent_name && (
                <small className="block text-[10px] text-slate-400">
                  Guardian: {s.parent_name}
                </small>
              )}
            </div>
          </div>
        </td>

        <td className="font-mono text-xs font-semibold text-slate-700">
          {s.admission_no}
        </td>

        <td>
          <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-semibold">
            {s.class_name || "—"}
          </span>
        </td>

        <td>
          <span className="font-bold text-xs text-[#16466f] bg-[#16466f]/10 px-2.5 py-1 rounded-md inline-block">
            {s.batch_name || "Unassigned"}
          </span>
        </td>

        <td className="text-xs">
          {displayPhone ? (
            <span className="inline-flex items-center gap-1 text-slate-700 font-mono">
              <Phone size={12} className="text-slate-400" />
              {displayPhone}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setSelectedStudentForEdit(s)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 px-2 py-0.5 rounded transition-colors cursor-pointer"
              title="Click to add mobile number"
            >
              + Add mobile
            </button>
          )}
        </td>

        <td>
          <button
            type="button"
            onClick={() => setSelectedStudentForStatus(s)}
            className="cursor-pointer"
            title="Click to update student status"
          >
            <Badge variant={bp.variant} size="sm" showDot>
              {bp.label}
            </Badge>
          </button>
        </td>

        <td>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setSelectedStudentForDrawer(s)}
              className="p-1.5 text-slate-400 hover:text-[#16466f] hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
              title="View Profile"
            >
              <Eye size={15} />
            </button>
            <button
              onClick={() => setSelectedStudentForTransfer(s)}
              className="p-1.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
              title="Transfer Batch"
            >
              <ArrowRightLeft size={15} />
            </button>
            <button
              onClick={() => setSelectedStudentForEdit(s)}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
              title="Edit Student"
            >
              <Edit2 size={15} />
            </button>
            <button
              onClick={() => setSelectedStudentForDelete(s)}
              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
              title="Archive or Delete Student"
            >
              <Trash2 size={15} />
            </button>
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="space-y-5">
      {/* Notice Banner */}
      {notice && (
        <AlertNotice
          type={notice.type}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Header */}
      <div className="welcome-row">
        <div>
          <div className="eyebrow">STUDENT DIRECTORY</div>
          <h1>Student Management</h1>
          <p>
            Manage student admissions, batch allocations, academic details, and transfer histories.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={handlePrintCredentialsRoster}
            icon={<FileText size={15} className="text-[#16466f]" />}
          >
            Credentials PDF ({allStudents.length} Students)
          </Button>
          <Button
            variant="primary"
            onClick={() => setShowAddModal(true)}
            icon={<Plus size={16} />}
          >
            New Admission
          </Button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200/90 dark:border-slate-800 p-3.5 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-lg bg-[#16466f]/10 dark:bg-blue-950/60 text-[#16466f] dark:text-blue-400 flex items-center justify-center shrink-0">
            <Users size={18} />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Total Enrolled
            </div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">{allStudents.length}</div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200/90 dark:border-slate-800 p-3.5 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 size={18} />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Active Students
            </div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">{stats.activeCount}</div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200/90 dark:border-slate-800 p-3.5 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Layers size={18} />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Active Batches
            </div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">{stats.batchesCovered}</div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setMissingPhoneOnly((v) => !v);
            setPage(1);
          }}
          className={`text-left rounded-xl border p-3.5 flex items-center gap-3 shadow-sm transition cursor-pointer ${
            missingPhoneOnly
              ? "bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 ring-2 ring-amber-200 dark:ring-amber-900"
              : "bg-white dark:bg-[#111c2e] border-slate-200/90 dark:border-slate-800 hover:border-amber-300"
          }`}
          title="Click to filter students missing a mobile number"
        >
          <div className="w-10 h-10 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
            <PhoneOff size={18} />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Missing Mobile
            </div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {stats.missingPhoneCount}
            </div>
          </div>
        </button>
      </div>

      {/* 6-Category Lifecycle Tabs with Live Counts */}
      <div className="flex border-b border-slate-200 gap-5 text-xs font-semibold overflow-x-auto pb-1">
        {STATUSES.map((st) => {
          const cnt = stats.statusCounts[st.id] || 0;
          const isActive = selectedStatus === st.id;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => {
                setSelectedStatus(st.id as any);
                setPage(1);
              }}
              className={`pb-2.5 transition border-b-2 cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                isActive
                  ? "border-[#16466f] text-[#16466f] font-bold"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <span>{st.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                  isActive
                    ? "bg-[#16466f] text-white"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {cnt}
              </span>
            </button>
          );
        })}
      </div>

      {/* Directory Filter & Organization Toolbar */}
      <section className="panel directory-panel p-4 space-y-4">
        <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="search-box flex-1 min-w-[260px]">
            <Search size={16} />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search by student name, admission ID, mobile, or guardian..."
            />
          </div>

          {/* Filters + Sort + View Mode */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Live Batch Filter */}
            <select
              value={selectedBatchId}
              onChange={(e) => {
                setSelectedBatchId(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-100 bg-white dark:bg-[#0f1a2c] outline-none focus:border-[#16466f]"
              aria-label="Filter by Batch"
            >
              <option value="All">All Batches ({batches.length})</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            {/* Dynamic Class Filter */}
            <select
              value={selectedClass}
              onChange={(e) => {
                setSelectedClass(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-100 bg-white dark:bg-[#0f1a2c] outline-none focus:border-[#16466f]"
              aria-label="Filter by Class"
            >
              <option value="All">All Classes ({stats.dynamicClasses.length})</option>
              {stats.dynamicClasses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {/* Sort By */}
            <div className="inline-flex items-center h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] gap-1.5">
              <ArrowUpDown size={13} className="text-slate-400" />
              <select
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as SortOption);
                  setPage(1);
                }}
                className="text-xs text-slate-700 dark:text-slate-100 bg-transparent outline-none font-medium"
                aria-label="Sort Students"
              >
                <option value="admission_asc">Admission ID (A → Z)</option>
                <option value="admission_desc">Admission ID (Z → A)</option>
                <option value="name_asc">Name (A → Z)</option>
                <option value="class_asc">Class (UKG → 12th)</option>
                <option value="batch_asc">Batch Name</option>
                <option value="newest">Newest Added</option>
              </select>
            </div>

            {/* View Mode Switcher */}
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                  viewMode === "table"
                    ? "bg-white dark:bg-[#111c2e] text-[#16466f] dark:text-blue-400 shadow-sm"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <LayoutList size={14} />
                List
              </button>
              <button
                type="button"
                onClick={() => setViewMode("grouped")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                  viewMode === "grouped"
                    ? "bg-white dark:bg-[#111c2e] text-[#16466f] dark:text-blue-400 shadow-sm"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <FolderKanban size={14} />
                By Batch
              </button>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1 h-9 px-2.5 rounded-lg text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 transition cursor-pointer"
              >
                <X size={13} />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Content Area */}
        {loading ? (
          <LoadingSpinner label="Loading student records from Supabase..." />
        ) : filteredStudents.length === 0 ? (
          <EmptyState
            title="No students match criteria"
            description={
              hasActiveFilters
                ? "No student records found matching the applied search filters. Try clearing or adjusting filters."
                : "No students are currently enrolled. Click New Admission to register a student."
            }
            actionLabel={hasActiveFilters ? "Clear Filters" : "New Admission"}
            onAction={hasActiveFilters ? clearAllFilters : () => setShowAddModal(true)}
          />
        ) : viewMode === "grouped" ? (
          <div className="space-y-3">
            {groupedByBatch.map((group) => {
              const isCollapsed = Boolean(collapsedBatches[group.batchName]);
              return (
                <div
                  key={group.batchName}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#111c2e]"
                >
                  <button
                    type="button"
                    onClick={() => toggleBatchCollapse(group.batchName)}
                    className="w-full flex items-center justify-between px-4 py-3 bg-slate-50/90 dark:bg-slate-800/70 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors cursor-pointer border-b border-slate-200/70 dark:border-slate-700"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-bold text-sm text-[#16466f] dark:text-blue-400">
                        {group.batchName}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#16466f]/10 dark:bg-blue-950/60 text-[#16466f] dark:text-blue-300 tabular-nums">
                        {group.students.length} Students
                      </span>
                    </div>
                    {isCollapsed ? (
                      <ChevronDown size={16} className="text-slate-500" />
                    ) : (
                      <ChevronUp size={16} className="text-slate-500" />
                    )}
                  </button>

                  {!isCollapsed && (
                    <>
                      <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                        {group.students.map((s) => {
                          const bp = getStatusBadgeProps(s.status);
                          const phoneVal = s.phone?.trim() || s.parent_phone?.trim();
                          return (
                            <div
                              key={s.id}
                              onClick={() => setSelectedStudentForDrawer(s)}
                              className="p-3.5 flex items-center justify-between gap-3 active:bg-slate-50 dark:active:bg-slate-800/50 cursor-pointer"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="font-extrabold text-sm text-slate-900 dark:text-slate-100 truncate">{s.full_name}</div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                  {s.admission_no} • {s.class_name || "Class"}
                                </div>
                                {phoneVal && (
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">{phoneVal}</div>
                                )}
                              </div>
                              <Badge variant={bp.variant} size="sm" showDot>
                                {bp.label}
                              </Badge>
                            </div>
                          );
                        })}
                      </div>
                      <div className="table-wrap hidden md:block max-h-[60vh] overflow-auto">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>STUDENT</th>
                            <th>ADMISSION ID</th>
                            <th>CLASS</th>
                            <th>ASSIGNED BATCH</th>
                            <th>MOBILE NO.</th>
                            <th>STATUS</th>
                            <th>ACTIONS</th>
                          </tr>
                        </thead>
                        <tbody>
                          {group.students.map((s, idx) => renderStudentRow(s, idx + 1))}
                        </tbody>
                      </table>
                    </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <>
            {/* Mobile Student Bento Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedStudents.map((s) => {
                const bp = getStatusBadgeProps(s.status);
                const phoneVal = s.phone?.trim() || s.parent_phone?.trim();
                return (
                  <div
                    key={s.id}
                    onClick={() => setSelectedStudentForDrawer(s)}
                    className="p-3.5 flex items-center justify-between gap-3 active:bg-slate-50 dark:active:bg-slate-800/50 cursor-pointer"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-extrabold text-sm text-slate-900 dark:text-slate-100 truncate">{s.full_name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {s.admission_no} • {s.batch_name || "Unassigned"}
                      </div>
                      {phoneVal && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">{phoneVal}</div>
                      )}
                    </div>
                    <Badge variant={bp.variant} size="sm" showDot>
                      {bp.label}
                    </Badge>
                  </div>
                );
              })}
            </div>

            <div className="table-wrap hidden md:block max-h-[65vh] overflow-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>STUDENT</th>
                    <th>ADMISSION ID</th>
                    <th>CLASS</th>
                    <th>ASSIGNED BATCH</th>
                    <th>MOBILE NO.</th>
                    <th>STATUS</th>
                    <th>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedStudents.map((s, idx) =>
                    renderStudentRow(s, (safePage - 1) * effectivePageSize + idx + 1)
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
              <div className="flex items-center gap-3">
                <span>
                  Showing {(safePage - 1) * effectivePageSize + 1} to{" "}
                  {Math.min(safePage * effectivePageSize, filteredStudents.length)} of{" "}
                  {filteredStudents.length} students
                </span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="h-7 px-2 rounded border border-slate-200 bg-white text-xs text-slate-700 outline-none"
                  aria-label="Rows per page"
                >
                  <option value={15}>15 / page</option>
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={-1}>Show All</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<ChevronLeft size={14} />}
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="font-semibold text-slate-700">
                  Page {safePage} of {totalPages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<ChevronRight size={14} />}
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* New Admission Modal */}
      <AdmissionModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onSuccess={handleStudentAdded}
      />

      {/* Student Detail Drawer */}
      <StudentDetailDrawer
        isOpen={Boolean(selectedStudentForDrawer)}
        onClose={() => setSelectedStudentForDrawer(null)}
        student={selectedStudentForDrawer}
        onEdit={(st) => setSelectedStudentForEdit(st)}
        onTransfer={(st) => setSelectedStudentForTransfer(st)}
        onArchived={loadStudents}
      />

      {/* Batch Transfer Modal */}
      <BatchTransferModal
        isOpen={Boolean(selectedStudentForTransfer)}
        onClose={() => setSelectedStudentForTransfer(null)}
        student={selectedStudentForTransfer}
        onSuccess={handleTransferSuccess}
      />

      {/* Student Edit Modal */}
      <StudentEditModal
        isOpen={Boolean(selectedStudentForEdit)}
        onClose={() => setSelectedStudentForEdit(null)}
        student={selectedStudentForEdit}
        onSuccess={handleStudentUpdated}
      />

      {/* Student Lifecycle Status Modal */}
      <StudentStatusModal
        isOpen={Boolean(selectedStudentForStatus)}
        onClose={() => setSelectedStudentForStatus(null)}
        student={selectedStudentForStatus}
        onSuccess={(msg) => {
          setNotice({ message: msg, type: "success" });
          loadStudents();
        }}
      />

      {/* Student Deletion & Archive Modal */}
      <StudentDeleteModal
        isOpen={Boolean(selectedStudentForDelete)}
        onClose={() => setSelectedStudentForDelete(null)}
        student={selectedStudentForDelete}
        onSuccess={(msg) => {
          setNotice({ message: msg, type: "success" });
          loadStudents();
        }}
      />
    </div>
  );
};
