import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Filter,
  RefreshCw,
  Search,
  ChevronDown,
  ChevronUp,
  UserCheck,
  Clock,
  Download,
} from "lucide-react";
import { AlertNotice, Badge, Button, LoadingSpinner } from "../common";
import { backupService } from "../../services/backupService";
import { supabase } from "../../lib/supabase";
import { sanitizeCsvCell } from "../../utils/sanitize";

interface AuditLogRow {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  previous_state: any;
  new_state: any;
  is_reverted: boolean;
  performed_at: string;
  performed_by: string | null;
}

interface ActorProfile {
  id: string;
  full_name: string | null;
  role: string | null;
  phone?: string | null;
}

function summarizeRecord(state: any): string {
  if (!state || typeof state !== "object") return "—";
  const keys = [
    "full_name",
    "student_name",
    "name",
    "title",
    "receipt_no",
    "admission_no",
    "category",
    "source_type",
    "amount",
    "paid_amount",
    "status",
    "payroll_month",
    "topic_covered",
    "session_date",
  ];
  const parts: string[] = [];
  for (const k of keys) {
    if (state[k] !== undefined && state[k] !== null && String(state[k]).trim() !== "") {
      parts.push(`${k.replace(/_/g, " ")}: ${state[k]}`);
    }
    if (parts.length >= 3) break;
  }
  if (parts.length > 0) return parts.join(" · ");
  const fallbackKeys = Object.keys(state).slice(0, 3);
  return fallbackKeys.length
    ? fallbackKeys.map((k) => `${k}: ${String(state[k])}`).join(" · ")
    : "—";
}

function actionBadgeVariant(action: string): "success" | "info" | "danger" | "warning" | "neutral" {
  const a = (action || "").toLowerCase();
  if (a.includes("create") || a.includes("insert") || a.includes("add") || a.includes("disburse")) {
    return "success";
  }
  if (a.includes("delete") || a.includes("remove") || a.includes("purge") || a.includes("revers")) {
    return "danger";
  }
  if (a.includes("update") || a.includes("edit") || a.includes("collect") || a.includes("pay")) {
    return "info";
  }
  if (a.includes("restore") || a.includes("undo")) {
    return "warning";
  }
  return "neutral";
}

export const OwnerActivityLogTab: React.FC = () => {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [actors, setActors] = useState<Record<string, ActorProfile>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [entityFilter, setEntityFilter] = useState("all");
  const [actionFilter, setActionFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState<"all" | "today" | "since_launch">("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await backupService.listAuditLogs(250);
      if (res.error) {
        setError(res.error);
        setLogs([]);
        return;
      }

      const rows = (res.data || []) as AuditLogRow[];
      setLogs(rows);

      const actorIds = Array.from(
        new Set(rows.map((r) => r.performed_by).filter((id): id is string => Boolean(id)))
      );

      if (actorIds.length > 0 && supabase) {
        const { data: profData } = await supabase
          .from("profiles")
          .select("id, full_name, role, phone")
          .in("id", actorIds);
        if (profData) {
          const map: Record<string, ActorProfile> = {};
          (profData as ActorProfile[]).forEach((p) => {
            map[p.id] = p;
          });
          setActors(map);
        }
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load activity & audit logs.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const entityTypes = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((l) => {
      if (l.entity_type) set.add(l.entity_type);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [logs]);

  const actionTypes = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((l) => {
      if (l.action) set.add(l.action);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [logs]);

  const todayStr = new Date().toLocaleDateString("en-CA");

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (entityFilter !== "all" && log.entity_type !== entityFilter) return false;
      if (actionFilter !== "all" && log.action !== actionFilter) return false;

      if (dateFilter === "today") {
        const logDate = log.performed_at
          ? new Date(log.performed_at).toLocaleDateString("en-CA")
          : "";
        if (logDate !== todayStr) return false;
      } else if (dateFilter === "since_launch") {
        const d30 = new Date();
        d30.setDate(d30.getDate() - 30);
        const cutoff = d30.toLocaleDateString("en-CA");
        const logDate = log.performed_at
          ? new Date(log.performed_at).toLocaleDateString("en-CA")
          : "";
        if (logDate < cutoff) return false;
      }

      if (!q) return true;
      const actor = log.performed_by ? actors[log.performed_by] : undefined;
      const haystack = [
        log.action,
        log.entity_type,
        log.entity_id || "",
        actor?.full_name || "",
        actor?.role || "",
        actor?.phone || "",
        summarizeRecord(log.new_state),
        summarizeRecord(log.previous_state),
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [logs, actors, search, entityFilter, actionFilter, dateFilter, todayStr]);

  const todayCount = useMemo(
    () =>
      logs.filter(
        (l) => l.performed_at && new Date(l.performed_at).toLocaleDateString("en-CA") === todayStr
      ).length,
    [logs, todayStr]
  );

  const handleExportAuditCsv = () => {
    if (filteredLogs.length === 0 || typeof window === "undefined") return;
    const headers = [
      "Timestamp",
      "Actor Name",
      "Actor Role",
      "Action",
      "Module",
      "Record ID",
      "Reverted",
      "Change Summary",
    ];
    const rows = filteredLogs.map((log) => {
      const actor = log.performed_by ? actors[log.performed_by] : undefined;
      return [
        sanitizeCsvCell(log.performed_at || ""),
        sanitizeCsvCell(actor?.full_name || (log.performed_by ? "Staff User" : "System")),
        sanitizeCsvCell(actor?.role || ""),
        sanitizeCsvCell(log.action || ""),
        sanitizeCsvCell(log.entity_type || ""),
        sanitizeCsvCell(log.entity_id || ""),
        sanitizeCsvCell(log.is_reverted ? "Yes" : "No"),
        sanitizeCsvCell(summarizeRecord(log.new_state || log.previous_state)),
      ].join(",");
    });
    const csvContent = [headers.map((h) => sanitizeCsvCell(h)).join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pradeep_classes_security_audit_log_${todayStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 100);
  };

  if (loading) {
    return <LoadingSpinner label="Loading activity & audit trail..." size="md" />;
  }

  return (
    <div className="space-y-5">
      {error && (
        <AlertNotice
          type="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      )}

      {/* Header & Summary Strip */}
      <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-[#102f50]/10 dark:bg-blue-950/60 text-[#102f50] dark:text-blue-300 shrink-0">
            <Activity size={20} />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
              Owner Activity &amp; Security Audit Log
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Immutable ledger of staff, finance, and academic changes across Pradeep Classes ({logs.length} total · {todayCount} today).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportAuditCsv}
            disabled={filteredLogs.length === 0}
            icon={<Download size={14} />}
          >
            Export CSV
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadLogs}
            icon={<RefreshCw size={14} />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by actor, module, student, fee receipt, or action..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-[#16466f] focus:outline-none focus:ring-1 focus:ring-[#16466f]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-slate-500 font-semibold">
            <Filter size={13} />
          </div>
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as any)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 focus:outline-none"
          >
            <option value="all">All Recorded History</option>
            <option value="since_launch">Since Launch (2 Dec+)</option>
            <option value="today">Today Only</option>
          </select>

          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 focus:outline-none"
          >
            <option value="all">All Modules ({entityTypes.length})</option>
            {entityTypes.map((et) => (
              <option key={et} value={et}>
                {et}
              </option>
            ))}
          </select>

          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 focus:outline-none"
          >
            <option value="all">All Actions</option>
            {actionTypes.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No audit events match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Performed By</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Module</th>
                  <th className="py-3 px-4">Change Summary</th>
                  <th className="py-3 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.map((log) => {
                  const actor = log.performed_by ? actors[log.performed_by] : undefined;
                  const isExpanded = expandedId === log.id;
                  const summary = summarizeRecord(log.new_state || log.previous_state);

                  return (
                    <React.Fragment key={log.id}>
                      <tr className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                          <div className="flex items-center gap-1.5">
                            <Clock size={12} className="text-slate-400" />
                            {log.performed_at
                              ? new Date(log.performed_at).toLocaleString("en-IN", {
                                  day: "2-digit",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : "—"}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            <UserCheck size={13} className="text-[#16466f] shrink-0" />
                            <div>
                              <div className="font-semibold text-slate-800">
                                {actor?.full_name || (log.performed_by ? "Staff User" : "System")}
                              </div>
                              {actor?.role && (
                                <span className="text-[10px] uppercase font-bold text-slate-400">
                                  {actor.role}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <Badge variant={actionBadgeVariant(log.action)} size="sm">
                            {log.action?.replace(/_/g, " ") || "EVENT"}
                          </Badge>
                          {log.is_reverted && (
                            <span className="ml-1.5 text-[10px] font-bold text-slate-400">
                              (Reverted)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-mono bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-[11px]">
                            {log.entity_type}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600 max-w-xs truncate" title={summary}>
                          {summary}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : log.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            {isExpanded ? (
                              <>
                                Hide <ChevronUp size={12} />
                              </>
                            ) : (
                              <>
                                Inspect <ChevronDown size={12} />
                              </>
                            )}
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/90">
                          <td colSpan={6} className="p-4 border-t border-slate-200">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                              <div className="bg-white rounded-lg border border-slate-200 p-3">
                                <div className="font-bold text-slate-500 uppercase mb-1.5">
                                  Previous State
                                </div>
                                <pre className="text-slate-700 overflow-x-auto max-h-48 whitespace-pre-wrap font-mono">
                                  {log.previous_state
                                    ? JSON.stringify(log.previous_state, null, 2)
                                    : "None (New Record)"}
                                </pre>
                              </div>
                              <div className="bg-white rounded-lg border border-slate-200 p-3">
                                <div className="font-bold text-slate-500 uppercase mb-1.5">
                                  New / Recorded State
                                </div>
                                <pre className="text-slate-700 overflow-x-auto max-h-48 whitespace-pre-wrap font-mono">
                                  {log.new_state
                                    ? JSON.stringify(log.new_state, null, 2)
                                    : "None (Deleted / Action Only)"}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

