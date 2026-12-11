import React, { useEffect, useMemo, useState, useRef } from "react";
import {
  Phone,
  MessageSquare,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Clock,
  Plus,
  UserCheck,
  Gauge,
  Printer,
  TrendingUp,
  Calendar,
  MapPin,
  School,
  Eye,
  GraduationCap,
  Building,
} from "lucide-react";
import { AlertNotice, Badge, Button, FormSection, Input, LoadingSpinner, Modal, Select, confirmAction } from "../components/common";
import { AdmissionModal } from "../components/students/AdmissionModal";
import {
  enquiryService,
  type AdmissionEnquiry,
  type EnquiryStatus,
} from "../services/enquiryService";
import {
  decisionsService,
  type EnquiryDecisionSummary,
} from "../services/decisionsService";
import { whatsappAutomationService } from "../services/whatsappAutomationService";
import { computeEnquiryFunnelAnalytics } from "../utils/phase6Analytics";
import { printEnquiryFunnelReportPdf } from "../utils/pdfReportGenerator";
import {
  getEnquirySourceMeta,
  parseEnquiryMeta,
  buildStructuredLeadMessage,
  LEAD_SOURCE_CHANNELS,
  type LeadSourceCategory,
} from "../utils/enquiryHelpers";

const STATUS_BADGE: Record<EnquiryStatus, "info" | "warning" | "amber" | "success" | "neutral"> = {
  new: "info",
  contacted: "warning",
  demo_scheduled: "amber",
  enrolled: "success",
  closed: "neutral",
};

export const Enquiries: React.FC = () => {
  const [enquiries, setEnquiries] = useState<AdmissionEnquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | EnquiryStatus>("all");
  const [sourceFilter, setSourceFilter] = useState<LeadSourceCategory>("all");
  const [search, setSearch] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Manual Lead Modal State - Full Detailed Intake
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [manualStudentName, setManualStudentName] = useState("");
  const [manualParentName, setManualParentName] = useState("");
  const [manualRelation, setManualRelation] = useState("Father");
  const [manualPhone, setManualPhone] = useState("");
  const [manualWhatsApp, setManualWhatsApp] = useState("");
  const [manualSameAsPhone, setManualSameAsPhone] = useState(true);
  const [manualAltPhone, setManualAltPhone] = useState("");
  const [manualClass, setManualClass] = useState("9th");
  const [manualBoard, setManualBoard] = useState("CBSE");
  const [manualSchool, setManualSchool] = useState("");
  const [manualSubjects, setManualSubjects] = useState("");
  const [manualBatch, setManualBatch] = useState("");
  const [manualLocality, setManualLocality] = useState("");
  const [manualSource, setManualSource] = useState("Walk-in / Campus Visit");
  const [manualReferrer, setManualReferrer] = useState("");
  const [manualPriority, setManualPriority] = useState<"High" | "Medium" | "Low">("High");
  const [manualScheduleDemo, setManualScheduleDemo] = useState(false);
  const [manualDemoDate, setManualDemoDate] = useState("");
  const [manualDemoTime, setManualDemoTime] = useState("04:30 PM");
  const [manualDemoSubject, setManualDemoSubject] = useState("");
  const [manualNotes, setManualNotes] = useState("");
  const [isSavingManual, setIsSavingManual] = useState(false);

  // Lead Details View Modal State
  const [selectedDetailLead, setSelectedDetailLead] = useState<AdmissionEnquiry | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingNotesLead, setEditingNotesLead] = useState<AdmissionEnquiry | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [convertingLead, setConvertingLead] = useState<AdmissionEnquiry | null>(null);
  const [triageById, setTriageById] = useState<Record<string, EnquiryDecisionSummary>>({});
  const [scoringId, setScoringId] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const loadData = async () => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await enquiryService.listEnquiries();
      if (reqId !== requestSeqRef.current) return;
      if (res.error) setError(res.error);
      setEnquiries(res.data || []);
    } catch (err: any) {
      if (reqId !== requestSeqRef.current) return;
      setError(err?.message || "Failed to load admission enquiries.");
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const [page, setPage] = useState(1);
  const pageSize = 20;

  useEffect(() => {
    setPage(1);
  }, [statusFilter, sourceFilter, search]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enquiries.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      const sourceMeta = getEnquirySourceMeta(item);
      if (sourceFilter !== "all" && sourceMeta.key !== sourceFilter) return false;
      if (!q) return true;
      const meta = parseEnquiryMeta(item);
      return [
        item.student_name,
        item.parent_name || "",
        item.phone,
        item.class_level || "",
        item.preferred_batch || "",
        item.message || "",
        item.follow_up_notes || "",
        meta.school || "",
        meta.locality || "",
        meta.subjects || "",
        meta.altPhone || "",
        sourceMeta.label,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [enquiries, statusFilter, sourceFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedEnquiries = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  const counts = useMemo(() => {
    const c = { all: enquiries.length, new: 0, contacted: 0, demo_scheduled: 0, enrolled: 0, closed: 0 };
    enquiries.forEach((e) => {
      if (e.status === "new") c.new++;
      else if (e.status === "contacted") c.contacted++;
      else if (e.status === "demo_scheduled") c.demo_scheduled++;
      else if (e.status === "enrolled") c.enrolled++;
      else if (e.status === "closed") c.closed++;
    });
    return c;
  }, [enquiries]);

  const sourceCounts = useMemo(() => {
    const s: Record<LeadSourceCategory, number> = {
      all: enquiries.length,
      walk_in: 0,
      website: 0,
      phone: 0,
      whatsapp: 0,
      referral: 0,
      social: 0,
      other: 0,
    };
    enquiries.forEach((e) => {
      const meta = getEnquirySourceMeta(e);
      s[meta.key] = (s[meta.key] || 0) + 1;
    });
    return s;
  }, [enquiries]);

  const funnelAnalytics = useMemo(
    () => computeEnquiryFunnelAnalytics(enquiries),
    [enquiries]
  );

  const [queueingWhatsAppId, setQueueingWhatsAppId] = useState<string | null>(null);

  const handleQueueEnquiryWhatsApp = async (item: AdmissionEnquiry) => {
    if (queueingWhatsAppId) return;
    setQueueingWhatsAppId(item.id);
    setError(null);
    try {
      const res = await whatsappAutomationService.triggerEnquiryFollowUpWhatsApp({
        enquiryId: item.id,
        studentName: item.student_name,
        parentName: item.parent_name,
        phone: item.phone,
        classLevel: item.class_level,
        preferredBatch: item.preferred_batch,
        status: item.status,
      });
      if (!res.success) {
        setError(res.error || "Failed to queue WhatsApp follow-up.");
      } else {
        setNotice(`Queued automated WhatsApp follow-up for ${item.student_name}.`);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to queue WhatsApp follow-up.");
    } finally {
      setQueueingWhatsAppId(null);
    }
  };

  const handleStatusChange = async (id: string, status: EnquiryStatus) => {
    if (updatingId) return;
    setUpdatingId(id);
    setError(null);
    try {
      const res = await enquiryService.updateEnquiry(id, { status });
      if (!res.success) {
        setError(res.error || "Failed to update status.");
        return;
      }
      setEnquiries((prev) => prev.map((e) => (e.id === id ? { ...e, status } : e)));
      setNotice("Enquiry status updated.");
    } catch (err: any) {
      setError(err?.message || "Failed to update status.");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (deletingId) return;
    const ok = await confirmAction({
      title: "Delete Enquiry",
      message: `Delete enquiry for ${name}?`,
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    setDeletingId(id);
    setError(null);
    try {
      const res = await enquiryService.deleteEnquiry(id);
      if (!res.success) {
        setError(res.error || "Failed to delete enquiry.");
        return;
      }
      setEnquiries((prev) => prev.filter((e) => e.id !== id));
      setNotice(`Deleted enquiry from ${name}.`);
    } finally {
      setDeletingId(null);
    }
  };

  const handleSaveNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNotesLead || isSavingNotes) return;
    setIsSavingNotes(true);
    setError(null);
    try {
      const cleanNotes = notesDraft.trim();
      const res = await enquiryService.updateEnquiry(editingNotesLead.id, {
        follow_up_notes: cleanNotes,
      });
      if (!res.success) {
        setError(res.error || "Failed to save follow-up notes.");
        return;
      }
      setEnquiries((prev) =>
        prev.map((item) =>
          item.id === editingNotesLead.id
            ? { ...item, follow_up_notes: cleanNotes || null }
            : item
        )
      );
      setNotice(`Updated follow-up notes for ${editingNotesLead.student_name}.`);
      setEditingNotesLead(null);
    } finally {
      setIsSavingNotes(false);
    }
  };

  const handleScoreLead = async (item: AdmissionEnquiry) => {
    if (scoringId) return;
    setScoringId(item.id);
    setError(null);
    try {
      const res = await decisionsService.evaluateEnquiry(item);
      if (!res.data) {
        setError(res.error || "Unable to score enquiry right now.");
        return;
      }
      setTriageById((prev) => ({ ...prev, [item.id]: res.data! }));
      setNotice(
        `Scored ${item.student_name}: ${res.data.conversion_priority.label} · ${res.data.recommended_track.label}`
      );
    } finally {
      setScoringId(null);
    }
  };

  const resetManualLeadForm = () => {
    setManualStudentName("");
    setManualParentName("");
    setManualRelation("Father");
    setManualPhone("");
    setManualWhatsApp("");
    setManualSameAsPhone(true);
    setManualAltPhone("");
    setManualClass("9th");
    setManualBoard("CBSE");
    setManualSchool("");
    setManualSubjects("");
    setManualBatch("");
    setManualLocality("");
    setManualSource("Walk-in / Campus Visit");
    setManualReferrer("");
    setManualPriority("High");
    setManualScheduleDemo(false);
    setManualDemoDate("");
    setManualDemoTime("04:30 PM");
    setManualDemoSubject("");
    setManualNotes("");
  };

  const handleCreateManualLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingManual) return;
    if (manualStudentName.trim().length < 2) {
      setError("Student name must be at least 2 characters.");
      return;
    }
    const cleanDigits = manualPhone.replace(/\D/g, "");
    if (cleanDigits.length < 10) {
      setError("Please enter a valid 10-digit mobile number.");
      return;
    }

    setIsSavingManual(true);
    setError(null);
    try {
      const parentWithRel = manualParentName.trim()
        ? `${manualParentName.trim()}${manualRelation ? ` (${manualRelation})` : ""}`
        : undefined;

      const fullClass =
        manualClass + (manualBoard && manualBoard !== "General" ? ` (${manualBoard})` : "");

      const structuredMessage = buildStructuredLeadMessage({
        source: manualSource,
        school: manualSchool,
        subjects: manualSubjects,
        locality: manualLocality,
        altPhone: manualAltPhone,
        demoDate: manualScheduleDemo ? manualDemoDate : undefined,
        demoTime: manualScheduleDemo ? manualDemoTime : undefined,
        priority: manualPriority,
        referrer: manualReferrer,
        counsellorNotes: manualNotes,
      });

      const initialStatus: EnquiryStatus =
        manualScheduleDemo && manualDemoDate ? "demo_scheduled" : "new";

      const res = await enquiryService.createManualEnquiry({
        student_name: manualStudentName.trim(),
        parent_name: parentWithRel,
        phone: cleanDigits.length === 10 ? cleanDigits : manualPhone.trim(),
        class_level: fullClass,
        preferred_batch: manualBatch.trim() || undefined,
        message: structuredMessage,
        source_page: manualSource,
        status: initialStatus,
        follow_up_notes:
          manualScheduleDemo && manualDemoDate
            ? `Demo scheduled: ${manualDemoDate} ${manualDemoTime || ""}${manualDemoSubject ? ` for ${manualDemoSubject}` : ""}.`
            : undefined,
      });

      if (!res.success) {
        setError(res.error || "Failed to record manual lead.");
        return;
      }
      setNotice(`Recorded comprehensive admission lead for ${manualStudentName.trim()} (${manualSource}).`);
      resetManualLeadForm();
      setIsAddModalOpen(false);
      await loadData();
    } catch (err: any) {
      setError(err?.message || "Failed to record manual lead.");
    } finally {
      setIsSavingManual(false);
    }
  };

  if (loading) {
    return <LoadingSpinner label="Loading website admission enquiries..." size="lg" />;
  }

  return (
    <div className="space-y-6 w-full max-w-7xl">
      <div className="welcome-row">
        <div>
          <div className="eyebrow">WEBSITE ADMISSIONS DESK</div>
          <h1>Admission Enquiries &amp; Demo Leads</h1>
          <p>
            Prospective students and parents who submitted demo or batch enquiries from the public website.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => printEnquiryFunnelReportPdf({ enquiries })}
            icon={<Printer size={14} />}
          >
            Funnel Report PDF
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={loadData}
            icon={<RefreshCw size={14} />}
          >
            Refresh Leads
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsAddModalOpen(true)}
            icon={<Plus size={15} />}
          >
            Record Manual Lead
          </Button>
        </div>
      </div>

      {error && <AlertNotice type="error" message={error} onDismiss={() => setError(null)} />}
      {notice && <AlertNotice type="success" message={notice} onDismiss={() => setNotice(null)} />}

      {/* Phase 6: Admission & Enquiry Conversion Funnel Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs tabular-nums">
        <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              Conversion Funnel Velocity
            </span>
            <TrendingUp size={15} className="text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0f1a2c] border border-slate-200/70 dark:border-slate-800">
              <div className="text-[10px] text-slate-400 font-bold uppercase">Contact Rate</div>
              <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 mt-0.5">
                {funnelAnalytics.contactEngagementRatePercent}%
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800">
              <div className="text-[10px] text-amber-800 dark:text-amber-300 font-bold uppercase">Demo Rate</div>
              <div className="text-base font-extrabold text-amber-900 dark:text-amber-200 mt-0.5">
                {funnelAnalytics.demoBookingRatePercent}%
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800">
              <div className="text-[10px] text-emerald-800 dark:text-emerald-300 font-bold uppercase">Conversion</div>
              <div className="text-base font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5">
                {funnelAnalytics.enrollmentConversionRatePercent}%
              </div>
            </div>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Active Pipeline: <b>{funnelAnalytics.activePipelineCount}</b> leads • Enrolled: <b>{funnelAnalytics.enrolledCount}</b>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Top Lead Sources &amp; Attribution
          </div>
          <div className="space-y-1.5">
            {funnelAnalytics.sourceAttribution.slice(0, 3).map((src) => (
              <div key={src.source} className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[160px]">
                  {src.source}
                </span>
                <span className="font-mono font-bold text-[#16466f] dark:text-blue-400">
                  {src.totalLeads} leads ({src.conversionRatePercent}% enrolled)
                </span>
              </div>
            ))}
            {funnelAnalytics.sourceAttribution.length === 0 && (
              <div className="text-slate-400 italic">No lead source attribution data yet.</div>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Class &amp; Batch Demand Distribution
          </div>
          <div className="space-y-1.5">
            {funnelAnalytics.classDemand.slice(0, 3).map((cls) => (
              <div key={cls.classLevel} className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                  {cls.classLevel}
                </span>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                  {cls.totalLeads} leads ({cls.enrolledCount} admitted)
                </span>
              </div>
            ))}
            {funnelAnalytics.classDemand.length === 0 && (
              <div className="text-slate-400 italic">No class demand data yet.</div>
            )}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Status Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold tabular-nums">
            {(
              [
                { id: "all", label: `All (${counts.all})` },
                { id: "new", label: `New (${counts.new})` },
                { id: "contacted", label: `Contacted (${counts.contacted})` },
                { id: "demo_scheduled", label: `Demo Scheduled (${counts.demo_scheduled})` },
                { id: "enrolled", label: `Enrolled (${counts.enrolled})` },
                { id: "closed", label: `Closed (${counts.closed})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`h-9 px-3 rounded-xl transition cursor-pointer ${
                  statusFilter === tab.id
                    ? "bg-[#102f50] dark:bg-blue-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative w-full lg:w-72">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, parent, phone, school, source..."
              className="w-full h-9 pl-9 pr-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0f1a2c] text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:bg-white dark:focus:bg-[#111c2e] focus:outline-none focus:ring-1 focus:ring-[#16466f] dark:focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Lead Source Channel Filter Row */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5 text-xs font-medium">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">
            Source Origin:
          </span>
          {(
            [
              { key: "all", label: `All Sources (${sourceCounts.all})`, icon: "📁" },
              { key: "walk_in", label: `Walk-in (${sourceCounts.walk_in})`, icon: "🚶" },
              { key: "website", label: `Website Forms (${sourceCounts.website})`, icon: "🌐" },
              { key: "phone", label: `Phone Calls (${sourceCounts.phone})`, icon: "📞" },
              { key: "whatsapp", label: `WhatsApp (${sourceCounts.whatsapp})`, icon: "💬" },
              { key: "referral", label: `Referrals (${sourceCounts.referral})`, icon: "👥" },
              { key: "social", label: `Social Media (${sourceCounts.social})`, icon: "📱" },
            ] as const
          ).map((src) => (
            <button
              key={src.key}
              type="button"
              onClick={() => setSourceFilter(src.key)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer flex items-center gap-1 border ${
                sourceFilter === src.key
                  ? "bg-[#16466f] text-white border-[#16466f] shadow-xs"
                  : "bg-white dark:bg-[#0f1a2c] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <span>{src.icon}</span>
              <span>{src.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#111c2e] rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center space-y-2 text-xs text-slate-500 dark:text-slate-400">
            <UserPlus size={28} className="mx-auto text-slate-300 dark:text-slate-600" />
            <div className="font-bold text-slate-700 dark:text-slate-200 text-sm">No Enquiries Found</div>
            <p>
              {sourceFilter !== "all" || statusFilter !== "all" || search
                ? "No admission leads match the selected status, source, or search criteria."
                : "Admission leads submitted online or entered manually will appear here."}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Bento Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedEnquiries.map((item) => {
                const digits = item.phone.replace(/[^0-9]/g, "");
                const waPhone = digits.length === 10 ? `91${digits}` : digits;
                const sourceMeta = getEnquirySourceMeta(item);
                const meta = parseEnquiryMeta(item);

                return (
                  <div key={item.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div
                          onClick={() => setSelectedDetailLead(item)}
                          className="font-extrabold text-sm text-slate-900 dark:text-slate-100 truncate cursor-pointer hover:text-[#16466f] dark:hover:text-blue-400"
                        >
                          {item.student_name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.class_level || "General"}
                          {item.preferred_batch ? ` • ${item.preferred_batch}` : ""}
                        </div>
                        {item.parent_name && (
                          <div className="text-[11px] text-slate-400">
                            Guardian: {item.parent_name}
                          </div>
                        )}
                        {meta.school && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                            <School size={10} className="text-slate-400 shrink-0" />
                            <span className="truncate">{meta.school}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${sourceMeta.badgeBg} ${sourceMeta.badgeText} ${sourceMeta.border}`}
                          title={`Source: ${sourceMeta.label}`}
                        >
                          <span>{sourceMeta.icon}</span>
                          <span>{sourceMeta.label}</span>
                        </span>
                        <Badge variant={STATUS_BADGE[item.status]} size="sm">
                          {item.status.replace("_", " ")}
                        </Badge>
                      </div>
                    </div>

                    {/* Metadata Badges */}
                    <div className="flex flex-wrap items-center gap-1 text-[10px]">
                      {meta.priority && (
                        <span
                          className={`px-1.5 py-0.5 rounded font-extrabold border ${
                            meta.priority === "High"
                              ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                              : meta.priority === "Medium"
                              ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                          }`}
                        >
                          {meta.priority === "High" ? "🔥 High Priority" : meta.priority === "Medium" ? "⚡ Medium" : "💤 Low"}
                        </span>
                      )}
                      {meta.locality && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-medium flex items-center gap-0.5">
                          <MapPin size={9} className="text-slate-400 shrink-0" />
                          <span>{meta.locality}</span>
                        </span>
                      )}
                      {meta.demoDate && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 font-bold flex items-center gap-0.5">
                          <Calendar size={9} className="text-amber-600 shrink-0" />
                          <span>Demo: {meta.demoDate}</span>
                        </span>
                      )}
                    </div>

                    {item.message && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#0f1a2c] rounded-lg px-2.5 py-1.5 line-clamp-2">
                        {meta.counsellorNotes || item.message}
                      </p>
                    )}
                    {item.follow_up_notes && (
                      <p className="text-[11px] text-indigo-800 dark:text-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/60 rounded-lg px-2.5 py-1">
                        Follow-up: {item.follow_up_notes}
                      </p>
                    )}

                    {triageById[item.id] && (
                      <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/40 px-2.5 py-2 text-[11px] space-y-1">
                        <div className="flex items-center justify-between gap-2 font-bold text-[#102f50] dark:text-blue-200">
                          <span>{triageById[item.id].recommended_track.label}</span>
                          <span className="tabular-nums">
                            Priority {triageById[item.id].conversion_priority.score.toFixed(1)}/
                            {triageById[item.id].conversion_priority.max_score}
                          </span>
                        </div>
                        <div className="text-slate-600 dark:text-slate-300 tabular-nums">
                          Demo readiness: {Math.round(triageById[item.id].ready_for_demo.probability * 100)}% ·{" "}
                          {triageById[item.id].conversion_priority.label}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <select
                        value={item.status}
                        disabled={updatingId === item.id}
                        onChange={(e) =>
                          handleStatusChange(item.id, e.target.value as EnquiryStatus)
                        }
                        className="text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] px-2 py-1.5 text-slate-700 dark:text-slate-200 font-semibold"
                      >
                        <option value="new">New</option>
                        <option value="contacted">Contacted</option>
                        <option value="demo_scheduled">Demo Scheduled</option>
                        <option value="enrolled">Enrolled</option>
                        <option value="closed">Closed</option>
                      </select>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedDetailLead(item)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] hover:bg-slate-50 dark:hover:bg-slate-800 text-[#16466f] dark:text-blue-300 text-[11px] font-semibold inline-flex items-center gap-1"
                          title="View all details"
                        >
                          <Eye size={12} />
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNotesLead(item);
                            setNotesDraft(item.follow_up_notes || "");
                          }}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold"
                          title="Add or edit follow-up notes"
                        >
                          Notes
                        </button>
                        <button
                          type="button"
                          onClick={() => handleScoreLead(item)}
                          disabled={scoringId === item.id}
                          className="px-2 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-[#102f50] dark:text-blue-200 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-60"
                          title="Score lead readiness, track & priority"
                        >
                          <Gauge size={13} />
                          {scoringId === item.id ? "..." : "Score"}
                        </button>
                        {item.status !== "enrolled" && (
                          <button
                            type="button"
                            onClick={() => setConvertingLead(item)}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            title="Convert lead into enrolled student"
                          >
                            <UserCheck size={13} />
                            Admit
                          </button>
                        )}
                        {digits.length >= 10 && (
                          <>
                            <a
                              href={`tel:${digits}`}
                              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[#16466f] dark:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Call parent"
                            >
                              <Phone size={14} />
                            </a>
                            <a
                              href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
                                `Namaste ${item.parent_name || ""}, thank you for your enquiry at Pradeep Classes Mathura for ${item.student_name}.`
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300"
                              title="WhatsApp"
                            >
                              <MessageSquare size={14} />
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={deletingId === item.id}
                          onClick={() => handleDelete(item.id, item.student_name)}
                          className="p-2 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 disabled:opacity-50"
                          title="Delete enquiry"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-auto max-h-[65vh]">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#0f1a2c] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Student &amp; Parent</th>
                    <th className="py-3 px-3">Lead Source</th>
                    <th className="py-3 px-3">Phone / WhatsApp</th>
                    <th className="py-3 px-3">Class &amp; Batch</th>
                    <th className="py-3 px-3">Notes &amp; Details</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedEnquiries.map((item) => {
                    const digits = item.phone.replace(/[^0-9]/g, "");
                    const waPhone = digits.length === 10 ? `91${digits}` : digits;
                    const sourceMeta = getEnquirySourceMeta(item);
                    const meta = parseEnquiryMeta(item);

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-3 whitespace-nowrap text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                          <div className="flex items-center gap-1">
                            <Clock size={12} className="text-slate-400" />
                            {new Date(item.created_at).toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => setSelectedDetailLead(item)}
                            className="font-bold text-slate-900 dark:text-slate-100 text-left hover:text-[#16466f] dark:hover:text-blue-400 cursor-pointer transition-colors"
                          >
                            {item.student_name}
                          </button>
                          {item.parent_name && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Guardian: {item.parent_name}
                            </div>
                          )}
                        </td>

                        {/* Dedicated Lead Source Column */}
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${sourceMeta.badgeBg} ${sourceMeta.badgeText} ${sourceMeta.border}`}
                            title={`Lead Source: ${sourceMeta.label}`}
                          >
                            <span>{sourceMeta.icon}</span>
                            <span>{sourceMeta.label}</span>
                          </span>
                          {meta.referrer && (
                            <div
                              className="text-[10px] text-purple-600 dark:text-purple-400 mt-0.5 truncate max-w-[130px]"
                              title={`Referred by ${meta.referrer}`}
                            >
                              Ref: {meta.referrer}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap font-mono font-semibold text-slate-700 dark:text-slate-200">
                          <div>{item.phone}</div>
                          {meta.altPhone && (
                            <div className="text-[10px] text-slate-400 font-normal">
                              Alt: {meta.altPhone}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {item.class_level || "General"}
                          </span>
                          {item.preferred_batch && (
                            <div className="text-[11px] text-[#16466f] dark:text-blue-400">
                              {item.preferred_batch}
                            </div>
                          )}
                          {meta.school && (
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                              <School size={10} className="text-slate-400 shrink-0" />
                              <span className="truncate max-w-[150px]">{meta.school}</span>
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300 max-w-[240px]">
                          <div className="flex flex-wrap items-center gap-1 mb-1">
                            {meta.priority && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold border ${
                                  meta.priority === "High"
                                    ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                                    : meta.priority === "Medium"
                                    ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
                                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                                }`}
                              >
                                {meta.priority === "High" ? "🔥 High" : meta.priority === "Medium" ? "⚡ Med" : "💤 Low"}
                              </span>
                            )}
                            {meta.locality && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[10px] font-medium flex items-center gap-0.5 truncate max-w-[120px]">
                                <MapPin size={9} className="text-slate-400 shrink-0" />
                                <span className="truncate">{meta.locality}</span>
                              </span>
                            )}
                            {meta.demoDate && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-[10px] font-bold flex items-center gap-0.5">
                                <Calendar size={9} className="text-amber-600 shrink-0" />
                                <span>Demo: {meta.demoDate}</span>
                              </span>
                            )}
                          </div>

                          <div className="truncate text-slate-600 dark:text-slate-300" title={meta.counsellorNotes || item.message || ""}>
                            {meta.counsellorNotes || item.message || "—"}
                          </div>
                          {item.follow_up_notes && (
                            <div className="text-[11px] text-indigo-700 dark:text-indigo-400 truncate mt-0.5" title={item.follow_up_notes}>
                              Follow-up: {item.follow_up_notes}
                            </div>
                          )}
                          {triageById[item.id] && (
                            <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
                              <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-[#102f50] dark:text-blue-200 font-bold">
                                {triageById[item.id].recommended_track.label}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded border font-bold tabular-nums ${
                                  triageById[item.id].ready_for_demo.recommended
                                    ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"
                                    : "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                                }`}
                              >
                                Demo {Math.round(triageById[item.id].ready_for_demo.probability * 100)}%
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 font-bold tabular-nums">
                                P{triageById[item.id].conversion_priority.score.toFixed(1)}/
                                {triageById[item.id].conversion_priority.max_score}
                              </span>
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2">
                            <Badge variant={STATUS_BADGE[item.status]} size="sm">
                              {item.status.replace("_", " ")}
                            </Badge>
                            <select
                              value={item.status}
                              disabled={updatingId === item.id}
                              onChange={(e) =>
                                handleStatusChange(item.id, e.target.value as EnquiryStatus)
                              }
                              className="text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] px-2 py-1 text-slate-700 dark:text-slate-200"
                            >
                              <option value="new">New</option>
                              <option value="contacted">Contacted</option>
                              <option value="demo_scheduled">Demo Scheduled</option>
                              <option value="enrolled">Enrolled</option>
                              <option value="closed">Closed</option>
                            </select>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedDetailLead(item)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] hover:bg-slate-50 dark:hover:bg-slate-800 text-[#16466f] dark:text-blue-300 text-[11px] font-semibold cursor-pointer"
                              title="View Full Lead Details"
                            >
                              <Eye size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNotesLead(item);
                                setNotesDraft(item.follow_up_notes || "");
                              }}
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                              title="Add or edit follow-up notes"
                            >
                              Notes
                            </button>
                            <button
                              type="button"
                              onClick={() => handleScoreLead(item)}
                              disabled={scoringId === item.id}
                              className="px-2 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-[#102f50] dark:text-blue-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                              title="Calibrated lead triage (demo readiness, track & priority)"
                            >
                              <Gauge size={12} />
                              {scoringId === item.id ? "Scoring..." : "Score"}
                            </button>
                            {item.status !== "enrolled" && (
                              <button
                                type="button"
                                onClick={() => setConvertingLead(item)}
                                className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                title="Convert Lead to Student Admission"
                              >
                                <UserCheck size={12} />
                                Admit
                              </button>
                            )}
                            {digits.length >= 10 && (
                              <>
                                <a
                                  href={`tel:${digits}`}
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[#16466f] dark:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  title="Call parent"
                                >
                                  <Phone size={13} />
                                </a>
                                <a
                                  href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
                                    `Namaste ${item.parent_name || ""}, thank you for your enquiry at Pradeep Classes Mathura for ${item.student_name}.`
                                  )}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                                  title="Open Direct WhatsApp Web"
                                >
                                  <MessageSquare size={13} />
                                </a>
                                <button
                                  type="button"
                                  disabled={queueingWhatsAppId === item.id}
                                  onClick={() => handleQueueEnquiryWhatsApp(item)}
                                  className="px-2 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
                                  title="Queue Automated WhatsApp Follow-Up"
                                >
                                  {queueingWhatsAppId === item.id ? "..." : "Auto WA"}
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => handleDelete(item.id, item.student_name)}
                              className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-50"
                              title="Delete enquiry"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filtered.length > pageSize && (
              <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/40 dark:bg-[#0f1a2c] tabular-nums">
                <span>
                  Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of{" "}
                  {filtered.length} enquiries
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <span className="px-2 font-semibold text-slate-700 dark:text-slate-200">
                    Page {safePage} / {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Record Manual Walk-in / Phone Lead Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          resetManualLeadForm();
        }}
        title="Record Manual Admission Lead"
        subtitle="COMPLETE WALK-IN, PHONE, WHATSAPP, OR REFERRAL INTAKE"
        maxWidth="xl"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsAddModalOpen(false);
                resetManualLeadForm();
              }}
            >
              Cancel
            </Button>
            <Button type="submit" form="manual-lead-form" variant="primary" isLoading={isSavingManual}>
              Save Lead Record
            </Button>
          </div>
        }
      >
        <form id="manual-lead-form" onSubmit={handleCreateManualLead} className="space-y-4 text-xs">
          {/* Section 1: Prospective Student & Academic Target */}
          <FormSection
            stepNumber={1}
            title="Prospective Student & Academic Target"
            description="Student name, current school, target standard, and required coaching subjects."
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <Input
                label="Student Full Name"
                required
                autoFocus
                value={manualStudentName}
                onChange={(e) => setManualStudentName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
              />
              <Select
                label="Class / Target Standard"
                value={manualClass}
                onChange={(e) => setManualClass(e.target.value)}
                options={[
                  "UKG / Primary",
                  "1st",
                  "2nd",
                  "3rd",
                  "4th",
                  "5th",
                  "6th Foundation",
                  "7th Foundation",
                  "8th Foundation",
                  "9th Foundation",
                  "10th Board",
                  "11th JEE / NEET",
                  "12th Board / Entrance",
                  "Dropper / Target Batch",
                  "Navodaya / Sainik Entrance",
                ]}
              />
              <Select
                label="Target Board / Stream"
                value={manualBoard}
                onChange={(e) => setManualBoard(e.target.value)}
                options={[
                  "CBSE",
                  "ICSE",
                  "UP Board (Hindi Medium)",
                  "UP Board (English Medium)",
                  "JEE (Main + Advanced)",
                  "NEET-UG",
                  "NDA / Defence",
                  "General Board",
                ]}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
              <Input
                label="Current School / College Name"
                value={manualSchool}
                onChange={(e) => setManualSchool(e.target.value)}
                placeholder="e.g. Delhi Public School, St. Paul's, KV"
              />
              <Input
                label="Subjects / Stream Needed"
                value={manualSubjects}
                onChange={(e) => setManualSubjects(e.target.value)}
                placeholder="e.g. Physics, Chemistry, Maths, Biology"
              />
              <Input
                label="Preferred Shift / Batch Timing"
                value={manualBatch}
                onChange={(e) => setManualBatch(e.target.value)}
                placeholder="e.g. Evening 4:30 PM or Morning 7:00 AM"
              />
            </div>
          </FormSection>

          {/* Section 2: Parent / Guardian & Contact Numbers */}
          <FormSection
            stepNumber={2}
            title="Parent / Guardian & Contact Details"
            description="Parent details, calling number, WhatsApp connection, and residential locality."
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <Input
                label="Parent / Guardian Name"
                value={manualParentName}
                onChange={(e) => setManualParentName(e.target.value)}
                placeholder="e.g. Mr. Rajesh Sharma"
              />
              <Select
                label="Relationship to Student"
                value={manualRelation}
                onChange={(e) => setManualRelation(e.target.value)}
                options={["Father", "Mother", "Guardian", "Self (Student)", "Other"]}
              />
              <Input
                label="Calling Mobile Number"
                type="tel"
                required
                value={manualPhone}
                onChange={(e) => {
                  setManualPhone(e.target.value);
                  if (manualSameAsPhone) {
                    setManualWhatsApp(e.target.value);
                  }
                }}
                placeholder="e.g. 9876543210"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
              <div>
                <Input
                  label="WhatsApp Number"
                  type="tel"
                  value={manualSameAsPhone ? manualPhone : manualWhatsApp}
                  disabled={manualSameAsPhone}
                  onChange={(e) => setManualWhatsApp(e.target.value)}
                  placeholder="e.g. 9876543210"
                />
                <label className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={manualSameAsPhone}
                    onChange={(e) => {
                      setManualSameAsPhone(e.target.checked);
                      if (e.target.checked) setManualWhatsApp(manualPhone);
                    }}
                    className="rounded border-slate-300 text-[#16466f] focus:ring-[#16466f]"
                  />
                  <span>Same as primary calling mobile</span>
                </label>
              </div>

              <Input
                label="Alternate Phone Number (Optional)"
                type="tel"
                value={manualAltPhone}
                onChange={(e) => setManualAltPhone(e.target.value)}
                placeholder="e.g. 9123456789"
              />

              <Input
                label="Locality / Area / Landmark"
                value={manualLocality}
                onChange={(e) => setManualLocality(e.target.value)}
                placeholder="e.g. Sonkh Road, Krishna Nagar, Narsi Vihar"
              />
            </div>
          </FormSection>

          {/* Section 3: Lead Attribution & Conversion Priority */}
          <FormSection
            stepNumber={3}
            title="Lead Source Channel & Urgency"
            description="Record lead attribution channel, referral metadata, and admission readiness."
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <Select
                label="Lead Source Channel"
                value={manualSource}
                onChange={(e) => setManualSource(e.target.value)}
                options={LEAD_SOURCE_CHANNELS as unknown as string[]}
              />

              <Select
                label="Conversion Priority / Urgency"
                value={manualPriority}
                onChange={(e) => setManualPriority(e.target.value as "High" | "Medium" | "Low")}
                options={["High (Urgent Joining)", "Medium (Evaluating)", "Low (Inquiring for Next Session)"]}
              />

              <Input
                label="Referrer Name / Details (Optional)"
                value={manualReferrer}
                onChange={(e) => setManualReferrer(e.target.value)}
                placeholder="e.g. Amit Sir, Student Rohit (Batch 10th)"
              />
            </div>
          </FormSection>

          {/* Section 4: Free Demo Class & Counsellor Discussion */}
          <FormSection
            stepNumber={4}
            title="Free Demo Class & Counsellor Notes"
            description="Book a demo lecture date and log counsellor observations or fee discussions."
          >
            <div className="p-3 rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 space-y-2.5">
              <label className="flex items-center gap-2 font-bold text-xs text-amber-900 dark:text-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={manualScheduleDemo}
                  onChange={(e) => setManualScheduleDemo(e.target.checked)}
                  className="rounded border-amber-300 text-amber-600 focus:ring-amber-500 h-4 w-4"
                />
                <span>Schedule a Free Trial / Demo Lecture for this Student</span>
              </label>

              {manualScheduleDemo && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Demo Date
                    </label>
                    <input
                      type="date"
                      value={manualDemoDate}
                      onChange={(e) => setManualDemoDate(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs text-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <Select
                    label="Demo Time Slot"
                    value={manualDemoTime}
                    onChange={(e) => setManualDemoTime(e.target.value)}
                    options={[
                      "07:30 AM (Morning Batch)",
                      "08:30 AM (Morning Batch)",
                      "04:00 PM (Evening Batch)",
                      "04:30 PM (Evening Batch)",
                      "05:30 PM (Evening Batch)",
                      "06:30 PM (Evening Batch)",
                      "Weekend 10:00 AM",
                    ]}
                  />
                  <Input
                    label="Demo Subject / Faculty"
                    value={manualDemoSubject}
                    onChange={(e) => setManualDemoSubject(e.target.value)}
                    placeholder="e.g. Physics by Pradeep Sir"
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Counsellor Discussion Notes &amp; Follow-up Plan
              </label>
              <textarea
                rows={3}
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder="Log discussion details: parent expectations, fee concessions requested, weakness in maths/science, previous coaching history..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 px-3.5 py-2.5 text-xs focus:border-[#16466f] dark:focus:border-blue-500 focus:outline-none"
              />
            </div>
          </FormSection>
        </form>
      </Modal>

      {/* Comprehensive Lead Profile & Details Modal */}
      {selectedDetailLead && (() => {
        const item = selectedDetailLead;
        const digits = item.phone.replace(/[^0-9]/g, "");
        const waPhone = digits.length === 10 ? `91${digits}` : digits;
        const sourceMeta = getEnquirySourceMeta(item);
        const meta = parseEnquiryMeta(item);
        const altDigits = meta.altPhone ? meta.altPhone.replace(/[^0-9]/g, "") : "";
        const altWaPhone = altDigits.length === 10 ? `91${altDigits}` : altDigits;

        return (
          <Modal
            isOpen={true}
            onClose={() => setSelectedDetailLead(null)}
            title={`Lead Profile — ${item.student_name}`}
            subtitle={`ADMISSION ENQUIRY RECORD #${item.id.slice(0, 8).toUpperCase()}`}
            maxWidth="xl"
            footer={
              <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">Status:</span>
                  <select
                    value={item.status}
                    onChange={(e) => {
                      const newStatus = e.target.value as EnquiryStatus;
                      handleStatusChange(item.id, newStatus);
                      setSelectedDetailLead((prev) => (prev ? { ...prev, status: newStatus } : null));
                    }}
                    className="text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] px-2 py-1 text-slate-700 dark:text-slate-200 font-semibold"
                  >
                    <option value="new">New</option>
                    <option value="contacted">Contacted</option>
                    <option value="demo_scheduled">Demo Scheduled</option>
                    <option value="enrolled">Enrolled</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingNotesLead(item);
                      setNotesDraft(item.follow_up_notes || "");
                    }}
                  >
                    Add Follow-up Notes
                  </Button>
                  {item.status !== "enrolled" && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setSelectedDetailLead(null);
                        setConvertingLead(item);
                      }}
                      icon={<UserCheck size={14} />}
                    >
                      Convert to Enrolled Student
                    </Button>
                  )}
                  <Button type="button" variant="outline" size="sm" onClick={() => setSelectedDetailLead(null)}>
                    Close
                  </Button>
                </div>
              </div>
            }
          >
            <div className="space-y-4 text-xs">
              {/* Header Attribution & Badges */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 dark:bg-[#0f1a2c] rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${sourceMeta.badgeBg} ${sourceMeta.badgeText} ${sourceMeta.border}`}
                  >
                    <span>{sourceMeta.icon}</span>
                    <span>Source: {sourceMeta.label}</span>
                  </span>
                  <Badge variant={STATUS_BADGE[item.status]} size="sm">
                    {item.status.replace("_", " ")}
                  </Badge>
                  {meta.priority && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold border ${
                        meta.priority === "High"
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : meta.priority === "Medium"
                          ? "bg-amber-50 text-amber-700 border-amber-200"
                          : "bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                    >
                      {meta.priority === "High" ? "🔥 High Priority" : meta.priority === "Medium" ? "⚡ Medium" : "💤 Low"}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-400 font-mono">
                  Enquired: {new Date(item.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                </div>
              </div>

              {/* Instant Call & WhatsApp Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111c2e] flex items-center justify-between">
                  <div>
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Primary Calling Phone</div>
                    <div className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100 mt-0.5">
                      {item.phone}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`tel:${digits}`}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[#16466f] dark:text-blue-300 font-bold inline-flex items-center gap-1 hover:bg-slate-100"
                    >
                      <Phone size={13} /> Call
                    </a>
                    <a
                      href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
                        `Namaste ${item.parent_name || ""}, thank you for contacting Pradeep Classes Mathura regarding admission for ${item.student_name}.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold inline-flex items-center gap-1 hover:bg-emerald-100"
                    >
                      <MessageSquare size={13} /> WhatsApp
                    </a>
                  </div>
                </div>

                {meta.altPhone && altDigits.length >= 10 ? (
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111c2e] flex items-center justify-between">
                    <div>
                      <div className="text-[10px] text-slate-400 font-bold uppercase">Alternate Phone</div>
                      <div className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100 mt-0.5">
                        {meta.altPhone}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <a
                        href={`tel:${altDigits}`}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[#16466f] dark:text-blue-300 font-bold inline-flex items-center gap-1 hover:bg-slate-100"
                      >
                        <Phone size={13} /> Call
                      </a>
                      <a
                        href={`https://wa.me/${altWaPhone}?text=${encodeURIComponent(
                          `Namaste, this is Pradeep Classes Mathura regarding admission inquiry for ${item.student_name}.`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 font-bold inline-flex items-center gap-1 hover:bg-teal-100"
                      >
                        <MessageSquare size={13} /> WhatsApp
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0f1a2c] flex items-center justify-between text-slate-400 italic">
                    <span>No alternate phone registered</span>
                    <button
                      type="button"
                      onClick={() => handleQueueEnquiryWhatsApp(item)}
                      disabled={queueingWhatsAppId === item.id}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 text-[11px] font-semibold cursor-pointer"
                    >
                      {queueingWhatsAppId === item.id ? "Queuing..." : "Send Auto WA"}
                    </button>
                  </div>
                )}
              </div>

              {/* Academic & Parent Info Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Academic Profile */}
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111c2e] space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200 text-xs border-b border-slate-100 dark:border-slate-800 pb-1.5">
                    <GraduationCap size={14} className="text-[#16466f] dark:text-blue-400" />
                    <span>Academic Course &amp; School</span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Target Class:</span>
                      <span className="font-bold text-slate-800 dark:text-slate-100">{item.class_level || "General"}</span>
                    </div>
                    {item.preferred_batch && (
                      <div className="flex justify-between">
                        <span className="text-slate-400">Preferred Shift:</span>
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{item.preferred_batch}</span>
                      </div>
                    )}
                    {meta.school && (
                      <div className="flex justify-between">
                        <span className="text-slate-400">Current School:</span>
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{meta.school}</span>
                      </div>
                    )}
                    {meta.subjects && (
                      <div className="flex justify-between">
                        <span className="text-slate-400">Subjects Needed:</span>
                        <span className="font-semibold text-indigo-600 dark:text-indigo-400">{meta.subjects}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Parent & Residential Info */}
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111c2e] space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200 text-xs border-b border-slate-100 dark:border-slate-800 pb-1.5">
                    <Building size={14} className="text-[#16466f] dark:text-blue-400" />
                    <span>Parent &amp; Locality Information</span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Guardian Name:</span>
                      <span className="font-bold text-slate-800 dark:text-slate-100">{item.parent_name || "—"}</span>
                    </div>
                    {meta.relation && (
                      <div className="flex justify-between">
                        <span className="text-slate-400">Relationship:</span>
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{meta.relation}</span>
                      </div>
                    )}
                    {meta.locality && (
                      <div className="flex justify-between">
                        <span className="text-slate-400">Area / Colony:</span>
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{meta.locality}</span>
                      </div>
                    )}
                    {meta.referrer && (
                      <div className="flex justify-between">
                        <span className="text-slate-400">Referred By:</span>
                        <span className="font-bold text-purple-600 dark:text-purple-400">{meta.referrer}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Demo Lecture Booking Info */}
              <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200 text-xs">
                    <Calendar size={14} className="text-amber-600" />
                    <span>Trial &amp; Demo Lecture Schedule</span>
                  </div>
                  {meta.demoDate ? (
                    <span className="px-2 py-0.5 rounded-md bg-amber-200/80 dark:bg-amber-900 text-amber-900 dark:text-amber-200 text-[10px] font-extrabold uppercase">
                      Scheduled
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-400 italic">Not scheduled</span>
                  )}
                </div>
                {meta.demoDate ? (
                  <div className="text-xs text-amber-950 dark:text-amber-100 font-semibold flex items-center gap-2">
                    <span>🗓️ Scheduled Date: <b>{meta.demoDate}</b></span>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    No trial class is currently booked. You can contact the parent via WhatsApp or phone to book a trial seat.
                  </p>
                )}
              </div>

              {/* Discussion Notes & Follow-up Log */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111c2e] space-y-2">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-1.5">
                  <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                    Counsellor Discussion &amp; Follow-up Log
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingNotesLead(item);
                      setNotesDraft(item.follow_up_notes || "");
                    }}
                    className="text-[#16466f] dark:text-blue-400 text-[11px] font-bold hover:underline cursor-pointer"
                  >
                    + Update Notes
                  </button>
                </div>
                {item.message && (
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0f1a2c] text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                    {item.message}
                  </div>
                )}
                {item.follow_up_notes && (
                  <div className="p-2.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/60 text-xs text-indigo-900 dark:text-indigo-200">
                    <b>Follow-up History:</b> {item.follow_up_notes}
                  </div>
                )}
              </div>
            </div>
          </Modal>
        );
      })()}

      {/* Follow-up Notes Modal */}
      <Modal
        isOpen={!!editingNotesLead}
        onClose={() => setEditingNotesLead(null)}
        title={`Follow-up Notes — ${editingNotesLead?.student_name || ""}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditingNotesLead(null)}>
              Cancel
            </Button>
            <Button type="submit" form="enquiry-notes-form" variant="primary" isLoading={isSavingNotes}>
              Save Notes
            </Button>
          </div>
        }
      >
        <form id="enquiry-notes-form" onSubmit={handleSaveNotes} className="space-y-4 text-xs">
          <FormSection
            title="Counsellor Follow-up Notes"
            description="Record call outcomes, demo feedback, and expected joining date."
          >
            <textarea
              rows={4}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Record call outcomes, demo feedback, expected joining date..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 p-3 text-xs focus:border-[#16466f] dark:focus:border-blue-500 focus:outline-none"
            />
          </FormSection>
        </form>
      </Modal>

      {/* 1-Click Convert Lead -> Admit Student */}
      <AdmissionModal
        isOpen={!!convertingLead}
        onClose={() => setConvertingLead(null)}
        initialValues={
          convertingLead
            ? {
                studentName: convertingLead.student_name,
                parentName: convertingLead.parent_name || "",
                phone: convertingLead.phone,
                className: convertingLead.class_level || undefined,
                schoolName: parseEnquiryMeta(convertingLead).school || undefined,
                notes: convertingLead.message || undefined,
              }
            : null
        }
        onSuccess={async (student) => {
          if (convertingLead) {
            const leadId = convertingLead.id;
            const updRes = await enquiryService.updateEnquiry(leadId, { status: "enrolled" });
            if (!updRes.success) {
              setNotice(
                `Student ${student.full_name} admitted, but failed to update enquiry status: ${updRes.error || "Unknown error"}`
              );
            } else {
              setEnquiries((prev) =>
                prev.map((e) =>
                  e.id === leadId ? { ...e, status: "enrolled" } : e
                )
              );
              setNotice(
                `Converted lead to enrolled student: ${student.full_name} (${student.admission_no}).`
              );
            }
          }
        }}
      />
    </div>
  );
};
