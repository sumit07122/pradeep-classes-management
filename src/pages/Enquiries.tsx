import React, { useEffect, useMemo, useState } from "react";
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
} from "lucide-react";
import { AlertNotice, Badge, Button, LoadingSpinner, Modal } from "../components/common";
import { AdmissionModal } from "../components/students/AdmissionModal";
import {
  enquiryService,
  type AdmissionEnquiry,
  type EnquiryStatus,
} from "../services/enquiryService";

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
  const [search, setSearch] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Manual Lead Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [manualStudentName, setManualStudentName] = useState("");
  const [manualParentName, setManualParentName] = useState("");
  const [manualPhone, setManualPhone] = useState("");
  const [manualClass, setManualClass] = useState("9th");
  const [manualBatch, setManualBatch] = useState("");
  const [manualSource, setManualSource] = useState("Walk-in / Campus Visit");
  const [manualNotes, setManualNotes] = useState("");
  const [isSavingManual, setIsSavingManual] = useState(false);
  const [convertingLead, setConvertingLead] = useState<AdmissionEnquiry | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await enquiryService.listEnquiries();
      if (res.error) setError(res.error);
      setEnquiries(res.data || []);
    } catch (err: any) {
      setError(err?.message || "Failed to load admission enquiries.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enquiries.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      return [
        item.student_name,
        item.parent_name || "",
        item.phone,
        item.class_level || "",
        item.preferred_batch || "",
        item.message || "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [enquiries, statusFilter, search]);

  const counts = useMemo(() => {
    const c = { all: enquiries.length, new: 0, contacted: 0, demo_scheduled: 0, enrolled: 0 };
    enquiries.forEach((e) => {
      if (e.status === "new") c.new++;
      else if (e.status === "contacted") c.contacted++;
      else if (e.status === "demo_scheduled") c.demo_scheduled++;
      else if (e.status === "enrolled") c.enrolled++;
    });
    return c;
  }, [enquiries]);

  const handleStatusChange = async (id: string, status: EnquiryStatus) => {
    setUpdatingId(id);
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
    if (!window.confirm(`Delete enquiry for ${name}?`)) return;
    const res = await enquiryService.deleteEnquiry(id);
    if (!res.success) {
      setError(res.error || "Failed to delete enquiry.");
      return;
    }
    setEnquiries((prev) => prev.filter((e) => e.id !== id));
    setNotice(`Deleted enquiry from ${name}.`);
  };

  const handleCreateManualLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualStudentName.trim() || !manualPhone.trim()) {
      setError("Student name and phone number are required.");
      return;
    }
    setIsSavingManual(true);
    setError(null);
    try {
      const res = await enquiryService.createManualEnquiry({
        student_name: manualStudentName,
        parent_name: manualParentName,
        phone: manualPhone,
        class_level: manualClass,
        preferred_batch: manualBatch,
        message: manualNotes ? `[${manualSource}] ${manualNotes}` : `[${manualSource}]`,
        source_page: "/enquiries",
      });
      if (!res.success) {
        setError(res.error || "Failed to record manual lead.");
        return;
      }
      setNotice(`Recorded manual lead for ${manualStudentName}.`);
      setManualStudentName("");
      setManualParentName("");
      setManualPhone("");
      setManualBatch("");
      setManualNotes("");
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

      {/* Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
          {(
            [
              { id: "all", label: `All (${counts.all})` },
              { id: "new", label: `New (${counts.new})` },
              { id: "contacted", label: `Contacted (${counts.contacted})` },
              { id: "demo_scheduled", label: `Demo Scheduled (${counts.demo_scheduled})` },
              { id: "enrolled", label: `Enrolled (${counts.enrolled})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${statusFilter === tab.id
                ? "bg-[#102f50] text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student, parent, phone..."
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#16466f]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center space-y-2 text-xs text-slate-500">
            <UserPlus size={28} className="mx-auto text-slate-300" />
            <div className="font-bold text-slate-700 text-sm">No Enquiries Yet</div>
            <p>Leads submitted on the public homepage (`/`, `/courses`, `/contact`) appear here automatically.</p>
          </div>
        ) : (
          <>
            {/* Mobile Bento Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filtered.map((item) => {
                const digits = item.phone.replace(/[^0-9]/g, "");
                const waPhone = digits.length === 10 ? `91${digits}` : digits;
                return (
                  <div key={item.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-extrabold text-sm text-slate-900 truncate">
                          {item.student_name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.class_level || "General"}
                          {item.preferred_batch ? ` • ${item.preferred_batch}` : ""}
                        </div>
                        {item.parent_name && (
                          <div className="text-[11px] text-slate-400">
                            Guardian: {item.parent_name}
                          </div>
                        )}
                      </div>
                      <Badge variant={STATUS_BADGE[item.status]} size="sm">
                        {item.status.replace("_", " ")}
                      </Badge>
                    </div>

                    {item.message && (
                      <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5 line-clamp-2">
                        {item.message}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <select
                        value={item.status}
                        disabled={updatingId === item.id}
                        onChange={(e) =>
                          handleStatusChange(item.id, e.target.value as EnquiryStatus)
                        }
                        className="text-[11px] rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-slate-700 font-semibold"
                      >
                        <option value="new">New</option>
                        <option value="contacted">Contacted</option>
                        <option value="demo_scheduled">Demo Scheduled</option>
                        <option value="enrolled">Enrolled</option>
                        <option value="closed">Closed</option>
                      </select>

                      <div className="flex items-center gap-1.5">
                        {item.status !== "enrolled" && (
                          <button
                            type="button"
                            onClick={() => setConvertingLead(item)}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                            title="Convert lead into enrolled student"
                          >
                            <UserCheck size={13} />
                            Admit
                          </button>
                        )}
                        <a
                          href={`tel:${digits}`}
                          className="p-2 rounded-lg border border-slate-200 text-[#16466f] hover:bg-slate-100"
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
                          className="p-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700"
                          title="WhatsApp"
                        >
                          <MessageSquare size={14} />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id, item.student_name)}
                          className="p-2 rounded-lg border border-rose-200 text-rose-600"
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
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Student &amp; Parent</th>
                  <th className="py-3 px-3">Phone / WhatsApp</th>
                  <th className="py-3 px-3">Class &amp; Batch</th>
                  <th className="py-3 px-3">Notes</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => {
                  const digits = item.phone.replace(/[^0-9]/g, "");
                  const waPhone = digits.length === 10 ? `91${digits}` : digits;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 whitespace-nowrap text-slate-500 font-mono text-[11px]">
                        <div className="flex items-center gap-1">
                          <Clock size={12} className="text-slate-400" />
                          {new Date(item.created_at).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                          })}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900">{item.student_name}</div>
                        {item.parent_name && (
                          <div className="text-[11px] text-slate-500">
                            Guardian: {item.parent_name}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap font-mono font-semibold text-slate-700">
                        {item.phone}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-slate-800">
                          {item.class_level || "General"}
                        </span>
                        {item.preferred_batch && (
                          <div className="text-[11px] text-[#16466f]">{item.preferred_batch}</div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-600 max-w-[200px] truncate" title={item.message || ""}>
                        {item.message || "—"}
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
                            className="text-[11px] rounded border border-slate-200 bg-white px-1.5 py-1 text-slate-700"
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
                          {item.status !== "enrolled" && (
                            <button
                              type="button"
                              onClick={() => setConvertingLead(item)}
                              className="px-2 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              title="Convert Lead to Student Admission"
                            >
                              <UserCheck size={12} />
                              Admit
                            </button>
                          )}
                          <a
                            href={`tel:${digits}`}
                            className="p-1.5 rounded-md border border-slate-200 text-[#16466f] hover:bg-slate-100"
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
                            className="p-1.5 rounded-md border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                            title="Message on WhatsApp"
                          >
                            <MessageSquare size={13} />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id, item.student_name)}
                            className="p-1.5 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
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
          </>
        )}
      </div>

      {/* Record Manual Walk-in / Phone Lead Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Record Manual Admission Lead"
        subtitle="WALK-IN, PHONE CALL, OR REFERRAL ENQUIRY"
      >
        <form onSubmit={handleCreateManualLead} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Student Full Name *
              </label>
              <input
                type="text"
                required
                value={manualStudentName}
                onChange={(e) => setManualStudentName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-[#16466f] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Parent / Guardian Name
              </label>
              <input
                type="text"
                value={manualParentName}
                onChange={(e) => setManualParentName(e.target.value)}
                placeholder="e.g. Mr. Rajesh Sharma"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-[#16466f] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Mobile / WhatsApp Number *
              </label>
              <input
                type="tel"
                required
                value={manualPhone}
                onChange={(e) => setManualPhone(e.target.value)}
                placeholder="e.g. 9876543210"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-[#16466f] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Class / Target Exam
              </label>
              <select
                value={manualClass}
                onChange={(e) => setManualClass(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white focus:border-[#16466f] focus:outline-none"
              >
                {[
                  "UKG",
                  "1st",
                  "2nd",
                  "3rd",
                  "4th",
                  "5th",
                  "6th",
                  "7th",
                  "8th",
                  "9th",
                  "10th",
                  "Navodaya / Sainik Entrance",
                ].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Lead Source
              </label>
              <select
                value={manualSource}
                onChange={(e) => setManualSource(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white focus:border-[#16466f] focus:outline-none"
              >
                <option value="Walk-in / Campus Visit">Walk-in / Campus Visit</option>
                <option value="Phone Call">Phone Call</option>
                <option value="WhatsApp Enquiry">WhatsApp Enquiry</option>
                <option value="Student / Parent Referral">Student / Parent Referral</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Preferred Batch (Optional)
              </label>
              <input
                type="text"
                value={manualBatch}
                onChange={(e) => setManualBatch(e.target.value)}
                placeholder="e.g. Batch 9th"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-[#16466f] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Notes / Demo Schedule
            </label>
            <textarea
              rows={2}
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              placeholder="Preferred timing, school name, or scheduled demo date..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-[#16466f] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setIsAddModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSavingManual}>
              Save Lead
            </Button>
          </div>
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
                notes: convertingLead.message || undefined,
              }
            : null
        }
        onSuccess={async (student) => {
          if (convertingLead) {
            const updRes = await enquiryService.updateEnquiry(convertingLead.id, { status: "enrolled" });
            if (!updRes.success) {
              setNotice(
                `Student ${student.full_name} admitted, but failed to update enquiry status: ${updRes.error || "Unknown error"}`
              );
            } else {
              setEnquiries((prev) =>
                prev.map((e) =>
                  e.id === convertingLead.id ? { ...e, status: "enrolled" } : e
                )
              );
              setNotice(
                `Converted lead to enrolled student: ${student.full_name} (${student.admission_no}).`
              );
            }
          }
          setConvertingLead(null);
        }}
      />
    </div>
  );
};
