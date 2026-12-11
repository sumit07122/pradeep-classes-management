import React, { useState, useEffect, useRef } from "react";
import {
  FolderDown,
  FileText,
  Upload,
  Plus,
  CheckCircle2,
  File,
  Download,
  HelpCircle,
  MessageSquare,
  Send,
  Gauge,
} from "lucide-react";
import { Button, Input, Select, Badge, LoadingSpinner, AlertNotice, Modal } from "../components/common";
import { getLocalIsoDate } from "../utils/dateHelpers";
import { materialsService } from "../services/materialsService";
import { sanitizeSafeUrl } from "../utils/sanitize";
import { batchesService } from "../services/batchesService";
import {
  decisionsService,
  type DoubtDecisionSummary,
} from "../services/decisionsService";
import { useAuth } from "../hooks/useAuth";
import type { Homework, StudyMaterial, StudentDoubt } from "../types/materials";
import type { Batch } from "../types";

export interface HomeworkMaterialsProps {
  initialTab?: "materials" | "homework" | "doubts";
}

export const HomeworkMaterials: React.FC<HomeworkMaterialsProps> = ({
  initialTab = "materials",
}) => {
  const { role } = useAuth();
  const [activeTab, setActiveTab] = useState<"materials" | "homework" | "doubts">(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [homeworkList, setHomeworkList] = useState<Homework[]>([]);
  const [doubts, setDoubts] = useState<StudentDoubt[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string>("all");
  const [loading, setLoading] = useState(true);

  const [isMaterialModalOpen, setIsMaterialModalOpen] = useState(false);
  const [isHomeworkModalOpen, setIsHomeworkModalOpen] = useState(false);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Doubt response modal & triage
  const [activeDoubtToRespond, setActiveDoubtToRespond] = useState<StudentDoubt | null>(null);
  const [responseText, setResponseText] = useState("");
  const [isRespondingDoubt, setIsRespondingDoubt] = useState(false);
  const [doubtTriageById, setDoubtTriageById] = useState<Record<string, DoubtDecisionSummary>>({});
  const [triagingDoubtId, setTriagingDoubtId] = useState<string | null>(null);

  const handleTriageDoubt = async (doubt: StudentDoubt) => {
    if (triagingDoubtId) return;
    setTriagingDoubtId(doubt.id);
    setErrorNotice(null);
    try {
      const res = await decisionsService.evaluateDoubt(doubt);
      if (!res.data) {
        setErrorNotice(res.error || "Unable to triage student doubt right now.");
        return;
      }
      setDoubtTriageById((prev) => ({ ...prev, [doubt.id]: res.data! }));
      setSuccessNotice(
        `Triaged doubt: ${res.data.subject_category.label} · ${res.data.urgency_level.label}`
      );
    } finally {
      setTriagingDoubtId(null);
    }
  };

  // Form states
  const [materialForm, setMaterialForm] = useState({
    batch_id: "",
    title: "",
    subject: "",
    description: "",
    course_name: "",
    file_url: "",
  });
  const [materialFile, setMaterialFile] = useState<File | null>(null);

  const [homeworkForm, setHomeworkForm] = useState({
    batch_id: "",
    title: "",
    subject: "Physics",
    description: "",
    due_date: getLocalIsoDate(new Date(Date.now() + 86400000 * 3)),
    attachment_url: "",
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  const requestSeqRef = useRef(0);

  useEffect(() => {
    loadData();
  }, [selectedBatchId]);

  const loadData = async () => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    try {
      const bFilter = selectedBatchId === "all" ? undefined : selectedBatchId;
      const [matRes, hwRes, batchRes, doubtsRes] = await Promise.all([
        materialsService.getStudyMaterials(bFilter),
        materialsService.getHomework(bFilter),
        batchesService.getBatches(),
        materialsService.getStudentDoubts(undefined, bFilter),
      ]);

      if (reqId !== requestSeqRef.current) return;
      const errors = [matRes.error, hwRes.error, batchRes.error, doubtsRes.error].filter(Boolean);
      if (errors.length > 0) {
        setErrorNotice(errors[0]!);
      }
      setMaterials(matRes.data);
      setHomeworkList(hwRes.data);
      setBatches(batchRes.data);
      setDoubts(doubtsRes.data || []);

      if (batchRes.data.length > 0 && !materialForm.batch_id) {
        setMaterialForm((prev) => ({ ...prev, batch_id: batchRes.data[0].id }));
        setHomeworkForm((prev) => ({ ...prev, batch_id: batchRes.data[0].id }));
      }
    } catch (err: any) {
      if (reqId !== requestSeqRef.current) return;
      setErrorNotice(err.message || "Failed to load materials");
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const resetMaterialForm = () => {
    setMaterialForm({
      batch_id: batches[0]?.id || "",
      title: "",
      subject: "",
      description: "",
      course_name: "",
      file_url: "",
    });
    setMaterialFile(null);
  };

  const resetHomeworkForm = () => {
    setHomeworkForm({
      batch_id: batches[0]?.id || "",
      title: "",
      subject: "Physics",
      description: "",
      due_date: getLocalIsoDate(new Date(Date.now() + 86400000 * 3)),
      attachment_url: "",
    });
  };

  const handleCreateMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!materialForm.title.trim() || !materialForm.subject.trim()) {
      setErrorNotice("Title and Subject are required.");
      return;
    }
    if (!materialFile && !materialForm.file_url.trim()) {
      setErrorNotice("Please select a document file to upload or provide a resource URL.");
      return;
    }
    if (materialForm.file_url.trim() && sanitizeSafeUrl(materialForm.file_url.trim()) === "#") {
      setErrorNotice("Resource URL must start with http:// or https://.");
      return;
    }

    setIsSubmitting(true);
    setErrorNotice(null);

    try {
      let resolvedUrl = materialForm.file_url.trim();
      let resolvedName = `${materialForm.title.trim().toLowerCase().replace(/\s+/g, "-")}.pdf`;
      let resolvedSizeKb: number | null = null;

      if (materialFile) {
        const upRes = await materialsService.uploadFile(materialFile);
        if (upRes.error || !upRes.url) {
          setErrorNotice(upRes.error || "Failed to upload document file.");
          return;
        }
        resolvedUrl = upRes.url;
        resolvedName = materialFile.name;
        resolvedSizeKb = upRes.fileSizeKb ?? Math.max(1, Math.round(materialFile.size / 1024));
      }

      const selectedBatch = batches.find((b) => b.id === materialForm.batch_id);
      const res = await materialsService.createStudyMaterial({
        batch_id: materialForm.batch_id || null,
        course_name: materialForm.course_name.trim() || selectedBatch?.course_name || "General",
        title: materialForm.title.trim(),
        subject: materialForm.subject.trim(),
        description: materialForm.description.trim() || null,
        file_url: resolvedUrl,
        file_name: resolvedName,
        file_size_kb: resolvedSizeKb,
      });

      if (res.error) {
        setErrorNotice(res.error);
      } else {
        setSuccessNotice("Study material published successfully.");
        setIsMaterialModalOpen(false);
        resetMaterialForm();
        loadData();
      }
    } catch (err: any) {
      setErrorNotice(err?.message || "Failed to publish study material.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!homeworkForm.batch_id || !homeworkForm.title.trim() || !homeworkForm.due_date) {
      setErrorNotice("Please fill in batch, title and due date.");
      return;
    }
    if (homeworkForm.attachment_url.trim() && sanitizeSafeUrl(homeworkForm.attachment_url.trim()) === "#") {
      setErrorNotice("Attachment URL must start with http:// or https://.");
      return;
    }

    setIsSubmitting(true);
    setErrorNotice(null);

    try {
      const res = await materialsService.createHomework({
        batch_id: homeworkForm.batch_id,
        title: homeworkForm.title.trim(),
        subject: homeworkForm.subject.trim() || "General",
        description: homeworkForm.description.trim() || null,
        due_date: homeworkForm.due_date,
        attachment_url: homeworkForm.attachment_url.trim() || null,
      });

      if (res.error) {
        setErrorNotice(res.error);
      } else {
        setSuccessNotice("Homework assignment published.");
        setIsHomeworkModalOpen(false);
        resetHomeworkForm();
        loadData();
      }
    } catch (err: any) {
      setErrorNotice(err?.message || "Failed to publish homework.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRespondDoubt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoubtToRespond || !responseText.trim() || isRespondingDoubt) return;

    setIsRespondingDoubt(true);
    setErrorNotice(null);
    try {
      const res = await materialsService.respondToDoubt(activeDoubtToRespond.id, responseText.trim());

      if (res.error) {
        setErrorNotice(res.error);
      } else {
        setSuccessNotice("Response sent to student.");
        setActiveDoubtToRespond(null);
        setResponseText("");
        loadData();
      }
    } catch (err: any) {
      setErrorNotice(err?.message || "Failed to send response.");
    } finally {
      setIsRespondingDoubt(false);
    }
  };

  const canManage = role === "admin" || role === "teacher";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="eyebrow">ACADEMIC CONTENT REPOSITORY</div>
          <h1 className="text-2xl font-extrabold text-[#102f50]">Study Materials & Homework</h1>
          <p className="text-sm text-slate-500">
            Share chapter notes, previous years questions, formulas, and daily assignments.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="w-56">
            <Select
              options={[
                { value: "all", label: "All Batches" },
                ...batches.map((b) => ({ value: b.id, label: b.name })),
              ]}
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
            />
          </div>

          {canManage && activeTab !== "doubts" && (
            <div className="flex gap-2">
              {activeTab === "materials" ? (
                <Button
                  variant="primary"
                  icon={<Plus size={16} />}
                  onClick={() => {
                    resetMaterialForm();
                    setIsMaterialModalOpen(true);
                  }}
                >
                  Upload Notes
                </Button>
              ) : (
                <Button
                  variant="primary"
                  icon={<Plus size={16} />}
                  onClick={() => {
                    resetHomeworkForm();
                    setIsHomeworkModalOpen(true);
                  }}
                >
                  Assign Homework
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200">
        <button
          onClick={() => setActiveTab("materials")}
          className={`px-5 py-3 text-sm font-bold border-b-2 transition flex items-center gap-2 ${
            activeTab === "materials"
              ? "border-[#16466f] text-[#16466f]"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <FolderDown size={17} />
          Study Materials & Notes ({materials.length})
        </button>
        <button
          onClick={() => setActiveTab("homework")}
          className={`px-5 py-3 text-sm font-bold border-b-2 transition flex items-center gap-2 ${
            activeTab === "homework"
              ? "border-[#16466f] text-[#16466f]"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <FileText size={17} />
          Homework & Assignments ({homeworkList.length})
        </button>
        <button
          onClick={() => setActiveTab("doubts")}
          className={`px-5 py-3 text-sm font-bold border-b-2 transition flex items-center gap-2 ${
            activeTab === "doubts"
              ? "border-[#16466f] text-[#16466f]"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <HelpCircle size={17} />
          Student Doubts ({doubts.length})
          {doubts.filter((d) => d.status === "pending").length > 0 && (
            <span className="bg-amber-100 text-amber-800 text-[10px] px-2 py-0.5 rounded-full font-bold">
              {doubts.filter((d) => d.status === "pending").length} pending
            </span>
          )}
        </button>
      </div>

      {errorNotice && (
        <AlertNotice
          type="error"
          message={errorNotice}
          onDismiss={() => setErrorNotice(null)}
        />
      )}

      {successNotice && (
        <AlertNotice
          type="success"
          message={successNotice}
          onDismiss={() => setSuccessNotice(null)}
        />
      )}

      {loading ? (
        <LoadingSpinner label="Loading repository..." size="lg" />
      ) : activeTab === "materials" ? (
        /* Materials Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {materials.length === 0 ? (
            <div className="col-span-full py-16 text-center bg-white rounded-xl border border-slate-200">
              <FolderDown size={40} className="mx-auto text-slate-300 mb-2" />
              <h3 className="font-bold text-slate-700">No study materials uploaded yet</h3>
              <p className="text-xs text-slate-500 mt-1">
                Upload chapter PDFs, formula sheets, or PYQs for students.
              </p>
            </div>
          ) : (
            materials.map((m) => (
              <div
                key={m.id}
                className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm hover:shadow transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <Badge variant="blue" size="sm">
                      {m.subject}
                    </Badge>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {m.course_name || "General"}
                    </span>
                  </div>

                  <h3 className="font-bold text-slate-900 text-base leading-snug">{m.title}</h3>

                  {m.description && (
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                      {m.description}
                    </p>
                  )}

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span className="font-medium text-slate-700">
                      {m.batch_name || "All Batches"}
                    </span>
                    <span>
                      {m.file_size_kb ? `${m.file_size_kb} KB · ` : ""}
                      {new Date(m.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400 flex items-center gap-1">
                    <File size={13} /> {m.file_name || "Document.pdf"}
                  </span>
                  <a
                    href={sanitizeSafeUrl(m.file_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#16466f] hover:underline"
                  >
                    <Download size={13} /> Download
                  </a>
                </div>
              </div>
            ))
          )}
        </div>
      ) : activeTab === "homework" ? (
        /* Homework Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {homeworkList.length === 0 ? (
            <div className="col-span-full py-16 text-center bg-white rounded-xl border border-slate-200">
              <FileText size={40} className="mx-auto text-slate-300 mb-2" />
              <h3 className="font-bold text-slate-700">No active homework assignments</h3>
              <p className="text-xs text-slate-500 mt-1">
                Assign practice problems or mock exercises to track student progress.
              </p>
            </div>
          ) : (
            homeworkList.map((hw) => {
              const isOverdue = Boolean(hw.due_date && hw.due_date < getLocalIsoDate());
              return (
                <div
                  key={hw.id}
                  className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm hover:shadow transition flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <Badge variant={isOverdue ? "red" : "amber"} size="sm">
                        Due: {hw.due_date}
                      </Badge>
                      {hw.max_marks && (
                        <span className="text-xs font-bold text-slate-700">
                          Max: {hw.max_marks} pts
                        </span>
                      )}
                    </div>

                    <h3 className="font-bold text-slate-900 text-base leading-snug">{hw.title}</h3>

                    {hw.description && (
                      <p className="text-xs text-slate-600 mt-2 whitespace-pre-line leading-relaxed">
                        {hw.description}
                      </p>
                    )}

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                      <span className="font-semibold text-slate-800">
                        {hw.batch_name || "Assigned Batch"}
                      </span>
                      <div className="flex items-center gap-3">
                        {hw.attachment_url && (
                          <a
                            href={sanitizeSafeUrl(hw.attachment_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-bold text-[#16466f] hover:underline"
                          >
                            <Download size={12} /> Worksheet
                          </a>
                        )}
                        <span>Assigned: {new Date(hw.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* Doubts Tab */
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-slate-800 text-base">Student Academic Doubt Desk</h3>
                <p className="text-xs text-slate-500">
                  Questions submitted by students for batch lectures and subject topics.
                </p>
              </div>
              <Badge variant="blue" size="sm">
                {doubts.length} Queries
              </Badge>
            </div>

            {doubts.length === 0 ? (
              <div className="py-12 text-center text-slate-400 italic text-xs">
                No student doubts logged for this batch filter.
              </div>
            ) : (
              <div className="space-y-3">
                {doubts.map((d) => (
                  <div
                    key={d.id}
                    className="p-4 bg-slate-50/70 rounded-xl border border-slate-200/80 space-y-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <Badge variant="blue" size="sm">{d.subject}</Badge>
                        <span className="font-bold text-slate-800">{d.student_name}</span>
                        {d.batch_name && (
                          <span className="text-slate-400 font-mono text-[11px]">• {d.batch_name}</span>
                        )}
                        {d.topic && <span className="text-slate-600 font-semibold">• {d.topic}</span>}
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-400">
                          {new Date(d.created_at).toLocaleDateString()}
                        </span>
                        <Badge
                          variant={
                            d.status === "resolved"
                              ? "success"
                              : d.status === "in_review"
                              ? "blue"
                              : "warning"
                          }
                          size="sm"
                        >
                          {d.status.toUpperCase()}
                        </Badge>
                      </div>
                    </div>

                    <p className="text-xs text-slate-900 font-medium leading-relaxed">{d.question}</p>

                    {doubtTriageById[d.id] && (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-[11px]">
                        <span className="font-bold text-[#102f50]">
                          Domain: {doubtTriageById[d.id].subject_category.label}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-bold tabular-nums">
                          {doubtTriageById[d.id].urgency_level.label} (
                          {doubtTriageById[d.id].urgency_level.score.toFixed(1)}/
                          {doubtTriageById[d.id].urgency_level.max_score})
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded border font-bold tabular-nums ${
                            doubtTriageById[d.id].needs_faculty_call.recommended
                              ? "bg-rose-50 border-rose-200 text-rose-800"
                              : "bg-emerald-50 border-emerald-200 text-emerald-800"
                          }`}
                        >
                          {doubtTriageById[d.id].needs_faculty_call.recommended
                            ? `1-on-1 Call Recommended (${Math.round(
                                doubtTriageById[d.id].needs_faculty_call.probability * 100
                              )}%)`
                            : `Text Reply Sufficient (${Math.round(
                                (1 - doubtTriageById[d.id].needs_faculty_call.probability) * 100
                              )}%)`}
                        </span>
                      </div>
                    )}

                    {d.response ? (
                      <div className="mt-2 p-3 bg-emerald-50 rounded-lg border border-emerald-200 text-xs text-emerald-900">
                        <span className="font-bold block text-[10px] uppercase text-emerald-700">
                          Faculty Resolution:
                        </span>
                        <p className="mt-0.5">{d.response}</p>
                      </div>
                    ) : (
                      canManage && (
                        <div className="pt-2 flex flex-wrap justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            icon={<Gauge size={13} />}
                            isLoading={triagingDoubtId === d.id}
                            onClick={() => handleTriageDoubt(d)}
                          >
                            Triage Priority
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<MessageSquare size={13} />}
                            onClick={() => {
                              setActiveDoubtToRespond(d);
                              setResponseText("");
                            }}
                          >
                            Answer Query
                          </Button>
                        </div>
                      )
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Answer Doubt Modal */}
      {activeDoubtToRespond && (
        <Modal
          isOpen={!!activeDoubtToRespond}
          onClose={() => setActiveDoubtToRespond(null)}
          title={`Answer Student Query: ${activeDoubtToRespond.subject}`}
          subtitle={`Student: ${activeDoubtToRespond.student_name} • ${activeDoubtToRespond.topic || "General"}`}
        >
          <form onSubmit={handleRespondDoubt} className="space-y-4">
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs">
              <span className="font-bold text-slate-700 block mb-1">Student's Question:</span>
              <p className="text-slate-800 italic">{activeDoubtToRespond.question}</p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Faculty Resolution / Explanation *
              </label>
              <textarea
                required
                rows={5}
                placeholder="Write clear explanation, formula references, or solved steps..."
                value={responseText}
                onChange={(e) => setResponseText(e.target.value)}
                className="w-full text-xs p-3 border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setActiveDoubtToRespond(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isRespondingDoubt}
                icon={<Send size={13} />}
              >
                Send Resolution
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Upload Material Modal */}
      {isMaterialModalOpen && (
        <Modal
          isOpen={isMaterialModalOpen}
          onClose={() => setIsMaterialModalOpen(false)}
          title="Upload Study Material / Notes"
        >
          <form onSubmit={handleCreateMaterial} className="space-y-4">
            <Input
              label="Document Title"
              required
              placeholder="e.g. Chapter 4 - Thermodynamics Formula Sheet"
              value={materialForm.title}
              onChange={(e) => setMaterialForm({ ...materialForm, title: e.target.value })}
            />

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Subject"
                required
                placeholder="Physics / Chemistry / Maths"
                value={materialForm.subject}
                onChange={(e) => setMaterialForm({ ...materialForm, subject: e.target.value })}
              />

              <Input
                label="Course / Track"
                placeholder="e.g. Class 10 / JEE Foundation"
                value={materialForm.course_name}
                onChange={(e) => setMaterialForm({ ...materialForm, course_name: e.target.value })}
              />
            </div>

            <Select
              label="Target Batch"
              options={[
                { value: "", label: "Open to All Batches" },
                ...batches.map((b) => ({ value: b.id, label: b.name })),
              ]}
              value={materialForm.batch_id}
              onChange={(e) => setMaterialForm({ ...materialForm, batch_id: e.target.value })}
            />

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">
                Upload Document File (PDF, Doc, PPT, Image · Max 10 MB)
              </label>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setMaterialFile(e.target.files?.[0] || null)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-[#16466f] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white"
              />
              {materialFile && (
                <div className="text-[11px] text-emerald-700 font-medium">
                  Selected: {materialFile.name} ({Math.max(1, Math.round(materialFile.size / 1024))} KB)
                </div>
              )}
            </div>

            <Input
              label="Or Resource Document URL (if hosted externally)"
              placeholder="https://example.com/drive/physics-notes.pdf"
              value={materialForm.file_url}
              onChange={(e) => setMaterialForm({ ...materialForm, file_url: e.target.value })}
            />

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">Description / Topic Notes</label>
              <textarea
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#16466f]"
                rows={3}
                placeholder="Include brief summary or instructions for students..."
                value={materialForm.description}
                onChange={(e) => setMaterialForm({ ...materialForm, description: e.target.value })}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsMaterialModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isSubmitting}
                icon={<Upload size={16} />}
              >
                Publish Material
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Add Homework Modal */}
      {isHomeworkModalOpen && (
        <Modal
          isOpen={isHomeworkModalOpen}
          onClose={() => setIsHomeworkModalOpen(false)}
          title="Create Homework Assignment"
        >
          <form onSubmit={handleCreateHomework} className="space-y-4">
            <Select
              label="Assign to Batch"
              required
              options={batches.map((b) => ({ value: b.id, label: b.name }))}
              value={homeworkForm.batch_id}
              onChange={(e) => setHomeworkForm({ ...homeworkForm, batch_id: e.target.value })}
            />

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Assignment Title"
                required
                placeholder="e.g. Exercise 7.2"
                value={homeworkForm.title}
                onChange={(e) => setHomeworkForm({ ...homeworkForm, title: e.target.value })}
              />

              <Input
                label="Subject"
                required
                placeholder="e.g. Physics"
                value={homeworkForm.subject}
                onChange={(e) => setHomeworkForm({ ...homeworkForm, subject: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Submission Due Date"
                type="date"
                required
                value={homeworkForm.due_date}
                onChange={(e) => setHomeworkForm({ ...homeworkForm, due_date: e.target.value })}
              />

              <Input
                label="Worksheet Link (Optional)"
                placeholder="https://..."
                value={homeworkForm.attachment_url}
                onChange={(e) => setHomeworkForm({ ...homeworkForm, attachment_url: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">Assignment Details</label>
              <textarea
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#16466f]"
                rows={4}
                placeholder="Mention page numbers, questions to solve, or submission instructions..."
                value={homeworkForm.description}
                onChange={(e) => setHomeworkForm({ ...homeworkForm, description: e.target.value })}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsHomeworkModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isSubmitting}
                icon={<CheckCircle2 size={16} />}
              >
                Publish Assignment
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
