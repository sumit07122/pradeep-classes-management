import React, { useEffect, useMemo, useState, useRef } from "react";
import {
  UserPlus,
  TrendingUp,
  Phone,
  MessageSquare,
  Plus,
  BookOpen,
  GraduationCap,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import { AlertNotice, Badge, Button, LoadingSpinner } from "../common";
import {
  enquiryService,
  type AdmissionEnquiry,
  type EnquiryStatus,
} from "../../services/enquiryService";
import type { InstituteIncome } from "../../types/finance";

interface SalesAndLeadsPanelProps {
  incomes: InstituteIncome[];
  onOpenIncomeModal: () => void;
}

const STATUS_BADGE: Record<EnquiryStatus, "info" | "warning" | "amber" | "success" | "neutral"> = {
  new: "info",
  contacted: "warning",
  demo_scheduled: "amber",
  enrolled: "success",
  closed: "neutral",
};

export const SalesAndLeadsPanel: React.FC<SalesAndLeadsPanelProps> = ({
  incomes,
  onOpenIncomeModal,
}) => {
  const [leads, setLeads] = useState<AdmissionEnquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<"all" | EnquiryStatus>("all");

  // Quick Walk-in / Phone Lead Form Toggle
  const [showAddForm, setShowAddForm] = useState(false);
  const [studentName, setStudentName] = useState("");
  const [parentName, setParentName] = useState("");
  const [phone, setPhone] = useState("");
  const [classLevel, setClassLevel] = useState("9th");
  const [preferredBatch, setPreferredBatch] = useState("");
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const requestSeqRef = useRef(0);

  const loadLeads = async () => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await enquiryService.listEnquiries();
      if (reqId !== requestSeqRef.current) return;
      if (res.error) setError(res.error);
      setLeads(res.data || []);
    } catch (err: any) {
      if (reqId !== requestSeqRef.current) return;
      setError(err?.message || "Failed to load leads.");
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadLeads();
  }, []);

  const stats = useMemo(() => {
    const activeIncomes = incomes.filter((i) => i.status !== "reversed");
    const admissionSales = activeIncomes
      .filter((i) => i.source_type === "admission_fee")
      .reduce((s, i) => s + Number(i.amount || 0), 0);
    const materialSales = activeIncomes
      .filter((i) => i.source_type === "study_material")
      .reduce((s, i) => s + Number(i.amount || 0), 0);

    const newCount = leads.filter((l) => l.status === "new").length;
    const demoCount = leads.filter((l) => l.status === "demo_scheduled").length;
    const enrolledCount = leads.filter((l) => l.status === "enrolled").length;
    const conversionPct = leads.length > 0 ? Math.round((enrolledCount / leads.length) * 100) : 0;

    return {
      admissionSales,
      materialSales,
      totalLeads: leads.length,
      newCount,
      demoCount,
      enrolledCount,
      conversionPct,
    };
  }, [incomes, leads]);

  const filteredLeads = useMemo(
    () => (filterStatus === "all" ? leads : leads.filter((l) => l.status === filterStatus)),
    [leads, filterStatus]
  );

  const handleCreateWalkInLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName.trim() || !phone.trim()) return;
    setIsSaving(true);
    setError(null);
    try {
      const res = await enquiryService.createManualEnquiry({
        student_name: studentName,
        parent_name: parentName,
        phone,
        class_level: classLevel,
        preferred_batch: preferredBatch,
        message: notes || "Walk-in / Phone enquiry logged at Finance Desk",
        source_page: "/finance",
      });
      if (!res.success) {
        setError(res.error || "Failed to add walk-in lead.");
        return;
      }
      setNotice(`Added lead for ${studentName}.`);
      setStudentName("");
      setParentName("");
      setPhone("");
      setPreferredBatch("");
      setNotes("");
      setShowAddForm(false);
      await loadLeads();
    } catch (err: any) {
      setError(err?.message || "Failed to add walk-in lead.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: EnquiryStatus) => {
    try {
      const res = await enquiryService.updateEnquiry(id, { status });
      if (!res.success) {
        setError(res.error || "Failed to update lead status.");
        return;
      }
      setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, status } : l)));
      setNotice("Lead stage updated.");
    } catch (err: any) {
      setError(err?.message || "Failed to update lead status.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-[#102f50] font-['Manrope'] flex items-center gap-2">
            <TrendingUp size={18} className="text-[#16466f]" />
            Pradeep Classes — Sales &amp; Admission Leads Pipeline
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track website &amp; walk-in enquiries, demo classes, admission registrations, and study-material sales.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={loadLeads}
            icon={<RefreshCw size={14} />}
          >
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onOpenIncomeModal}
            icon={<BookOpen size={14} className="text-emerald-600" />}
          >
            Record Admission / Book Sale
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowAddForm((v) => !v)}
            icon={<Plus size={14} />}
          >
            {showAddForm ? "Close Lead Form" : "Add Walk-in Lead"}
          </Button>
        </div>
      </div>

      {error && <AlertNotice type="error" message={error} onDismiss={() => setError(null)} />}
      {notice && <AlertNotice type="success" message={notice} onDismiss={() => setNotice(null)} />}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Admission Leads
            </span>
            <UserPlus size={18} className="text-[#16466f]" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
            {stats.totalLeads}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {stats.newCount} new · {stats.demoCount} demo scheduled
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Lead Conversion Rate
            </span>
            <CheckCircle2 size={18} className="text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 tabular-nums">
            {stats.conversionPct}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {stats.enrolledCount} lead(s) converted to admissions
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Admission / Registration Sales
            </span>
            <GraduationCap size={18} className="text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
            ₹{stats.admissionSales.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            New student registration &amp; prospectus fees
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Books &amp; Study Material Sales
            </span>
            <BookOpen size={18} className="text-indigo-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
            ₹{stats.materialSales.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Notes, Navodaya sets, ID kits &amp; test booklets
          </div>
        </div>
      </div>

      {/* Inline Walk-In / Phone Lead Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateWalkInLead}
          className="bg-slate-50 rounded-2xl border border-slate-200 p-5 space-y-4"
        >
          <div className="font-bold text-sm text-[#102f50]">
            Log Walk-In / Phone Admission Lead
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              placeholder="Student Name *"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              className="text-xs rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <input
              type="text"
              placeholder="Parent / Guardian Name"
              value={parentName}
              onChange={(e) => setParentName(e.target.value)}
              className="text-xs rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <input
              type="tel"
              required
              placeholder="Mobile / WhatsApp *"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="text-xs rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <select
              value={classLevel}
              onChange={(e) => setClassLevel(e.target.value)}
              className="text-xs rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              {["UKG", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th", "Navodaya / Sainik"].map(
                (c) => (
                  <option key={c} value={c}>
                    Class: {c}
                  </option>
                )
              )}
            </select>
            <input
              type="text"
              placeholder="Interested Batch (e.g. Batch 9th)"
              value={preferredBatch}
              onChange={(e) => setPreferredBatch(e.target.value)}
              className="text-xs rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <input
              type="text"
              placeholder="Notes / Demo date"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="text-xs rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="sm" isLoading={isSaving}>
              Save Lead to Pipeline
            </Button>
          </div>
        </form>
      )}

      {/* Leads Funnel Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
            {(["all", "new", "contacted", "demo_scheduled", "enrolled", "closed"] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilterStatus(st)}
                  className={`px-3 py-1.5 rounded-lg capitalize cursor-pointer transition ${
                    filterStatus === st
                      ? "bg-[#102f50] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {st.replace("_", " ")}
                </button>
              )
            )}
          </div>
        </div>

        {loading ? (
          <div className="py-12">
            <LoadingSpinner label="Loading admission leads..." />
          </div>
        ) : filteredLeads.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No leads in this stage yet. Public website enquiries and walk-in leads appear here automatically.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Date &amp; Source</th>
                  <th className="py-3 px-4">Student &amp; Parent</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4">Class / Batch</th>
                  <th className="py-3 px-4">Stage</th>
                  <th className="py-3 px-4 text-right">Follow-Up</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeads.map((l) => {
                  const digits = l.phone.replace(/[^0-9]/g, "");
                  const waPhone = digits.length === 10 ? `91${digits}` : digits;
                  return (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 whitespace-nowrap text-slate-500">
                        <div className="font-mono text-[11px]">
                          {new Date(l.created_at).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                          })}
                        </div>
                        <span className="text-[10px] text-slate-400">
                          {l.source_page === "/finance" ? "Walk-in / Desk" : "Website"}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{l.student_name}</div>
                        {l.parent_name && (
                          <div className="text-[11px] text-slate-500">{l.parent_name}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-700 whitespace-nowrap">
                        {l.phone}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-800">
                          {l.class_level || "General"}
                        </span>
                        {l.preferred_batch && (
                          <div className="text-[11px] text-[#16466f]">{l.preferred_batch}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <Badge variant={STATUS_BADGE[l.status]} size="sm">
                            {l.status.replace("_", " ")}
                          </Badge>
                          <select
                            value={l.status}
                            onChange={(e) =>
                              handleStatusChange(l.id, e.target.value as EnquiryStatus)
                            }
                            className="text-[11px] rounded border border-slate-200 bg-white px-1.5 py-1"
                          >
                            <option value="new">New</option>
                            <option value="contacted">Contacted</option>
                            <option value="demo_scheduled">Demo Scheduled</option>
                            <option value="enrolled">Enrolled</option>
                            <option value="closed">Closed</option>
                          </select>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={`tel:${digits}`}
                            className="p-1.5 rounded-md border border-slate-200 text-[#16466f] hover:bg-slate-100"
                            title="Call"
                          >
                            <Phone size={13} />
                          </a>
                          <a
                            href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
                              `Namaste ${l.parent_name || ""}, following up on ${l.student_name}'s demo/admission enquiry at Pradeep Classes, Mathura.`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-md border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                            title="WhatsApp Follow-up"
                          >
                            <MessageSquare size={13} />
                          </a>
                        </div>
                      </td>
                    </tr>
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
