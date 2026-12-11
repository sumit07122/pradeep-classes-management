import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Database,
  Download,
  FileText,
  Play,
  ShieldCheck,
} from "lucide-react";
import { Modal, Button, Badge, AlertNotice } from "../common";
import { studentsService, type LiveBatchOption } from "../../services/studentsService";
import { schoolsService } from "../../services/schoolsService";
import { getLocalIsoDate } from "../../utils/dateHelpers";
import {
  buildStudentImportPreview,
  extractTextFromPdfBuffer,
  parseCsvStudentRows,
  type StudentImportPreviewItem,
  type StudentImportPreviewSummary,
} from "../../utils/studentImportParser";
import type { School, Student } from "../../types";

export interface StudentBulkImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingStudents: Student[];
  batches: LiveBatchOption[];
  onImported: (message: string) => void;
}

const TEMPLATE_HEADERS = [
  "full_name",
  "admission_no",
  "registration_date",
  "class_name",
  "batch_name",
  "school_name",
  "school_board",
  "medium",
  "gender",
  "date_of_birth",
  "phone",
  "father_name",
  "father_phone",
  "mother_name",
  "mother_phone",
  "parent_name",
  "parent_phone",
  "address",
  "city",
];

const TEMPLATE_ROWS = [
  [
    "Aarav Sharma",
    "",
    "2026-04-02",
    "10th",
    "",
    "Seth M.R. Jaipuria School",
    "CBSE",
    "English",
    "male",
    "2011-05-14",
    "9876543210",
    "Rajesh Sharma",
    "9876543211",
    "Sunita Sharma",
    "9876543212",
    "Rajesh Sharma",
    "9876543211",
    "Krishna Nagar",
    "Mathura",
  ],
  [
    "Diya Sharma",
    "",
    "2026-04-02",
    "8th",
    "",
    "Kanha Makhan Public School (K.M.P.S. Main Branch)",
    "CBSE",
    "English",
    "female",
    "2013-09-22",
    "9876543211",
    "Rajesh Sharma",
    "9876543211",
    "Sunita Sharma",
    "9876543212",
    "Rajesh Sharma",
    "9876543211",
    "Krishna Nagar",
    "Mathura",
  ],
];

export const StudentBulkImportModal: React.FC<StudentBulkImportModalProps> = ({
  isOpen,
  onClose,
  existingStudents,
  batches,
  onImported,
}) => {
  const [fileName, setFileName] = useState("");
  const [isDryRun, setIsDryRun] = useState(true);
  const [fallbackBatchId, setFallbackBatchId] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [pdfWarning, setPdfWarning] = useState<string | null>(null);

  const [previewItems, setPreviewItems] = useState<StudentImportPreviewItem[]>([]);
  const [previewSummary, setPreviewSummary] = useState<StudentImportPreviewSummary | null>(null);
  const [masterSchoolsCache, setMasterSchoolsCache] = useState<School[]>([]);
  const [rosterCache, setRosterCache] = useState<Student[]>(existingStudents);

  const [importReport, setImportReport] = useState<{
    total: number;
    valid: number;
    duplicates: number;
    inserted: number;
    schoolsAdded: number;
    flagged: number;
    errors: string[];
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setFileName("");
      setIsDryRun(true);
      setErrorNotice(null);
      setSuccessNotice(null);
      setPdfWarning(null);
      setPreviewItems([]);
      setPreviewSummary(null);
      setImportReport(null);
      setRosterCache(existingStudents);
      const firstAvail = batches.find((b) => b.is_available) || batches[0];
      setFallbackBatchId(firstAvail?.id || "");
    }
  }, [isOpen, existingStudents, batches]);

  const handleDownloadTemplate = () => {
    const csvContent = [
      TEMPLATE_HEADERS.join(","),
      ...TEMPLATE_ROWS.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")),
    ].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "pradeep_classes_admission_forms_template.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const refreshPreview = (
    items: StudentImportPreviewItem[],
    roster: Student[],
    schools: School[]
  ) => {
    const rebuilt = buildStudentImportPreview(items, roster, schools);
    const merged = rebuilt.items.map((item, idx) => ({
      ...item,
      include:
        items[idx] !== undefined
          ? items[idx].include && Boolean(item.full_name.trim())
          : item.include,
    }));
    setPreviewItems(merged);
    setPreviewSummary({
      ...rebuilt.summary,
      readyToImport: merged.filter((m) => m.include).length,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setFileName(file.name);
    setErrorNotice(null);
    setSuccessNotice(null);
    setPdfWarning(null);
    setPreviewItems([]);
    setPreviewSummary(null);
    setImportReport(null);

    try {
      const [schoolsRes, freshRosterRes] = await Promise.all([
        schoolsService.getSchools(),
        existingStudents.length > 0
          ? Promise.resolve({ data: existingStudents })
          : studentsService.getAllStudentsPaginated({}),
      ]);
      const schools = schoolsRes.data || [];
      const roster = freshRosterRes.data || existingStudents;
      setMasterSchoolsCache(schools);
      setRosterCache(roster);

      const isPdf = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";
      if (isPdf) {
        const buffer = await file.arrayBuffer();
        const extracted = extractTextFromPdfBuffer(new Uint8Array(buffer));
        if (extracted.warning) setPdfWarning(extracted.warning);
        if (extracted.rows.length > 0) {
          const preview = buildStudentImportPreview(extracted.rows, roster, schools);
          setPreviewItems(preview.items);
          setPreviewSummary(preview.summary);
        }
        return;
      }

      const text = await file.text();
      const parsed = parseCsvStudentRows(text);
      if (parsed.rows.length === 0) {
        setErrorNotice("The uploaded CSV needs a header row and at least one student admission row.");
        return;
      }
      const preview = buildStudentImportPreview(parsed.rows, roster, schools);
      setPreviewItems(preview.items);
      setPreviewSummary(preview.summary);
    } catch (err: any) {
      setErrorNotice(err?.message || "Failed to read uploaded admission file.");
    }
  };

  const handleCellChange = (
    idx: number,
    field: keyof StudentImportPreviewItem,
    value: string | boolean
  ) => {
    const next = previewItems.map((item, i) => (i === idx ? { ...item, [field]: value } : item));
    if (field === "include") {
      setPreviewItems(next);
      if (previewSummary) {
        setPreviewSummary({
          ...previewSummary,
          readyToImport: next.filter((m) => m.include).length,
        });
      }
    } else {
      refreshPreview(next, rosterCache, masterSchoolsCache);
    }
  };

  const handleExecuteImport = async () => {
    if (previewItems.length === 0) {
      setErrorNotice("Upload a CSV or registration PDF first.");
      return;
    }

    setIsProcessing(true);
    setErrorNotice(null);
    setSuccessNotice(null);

    const summary = {
      total: previewItems.length,
      valid: 0,
      duplicates: previewItems.filter((r) => r.duplicateStatus !== "none").length,
      inserted: 0,
      schoolsAdded: 0,
      flagged: previewItems.filter((r) => r.flags.length > 0).length,
      errors: [] as string[],
    };

    try {
      const batchMap = new Map(batches.map((b) => [b.name.toLowerCase().trim(), b]));
      const fallbackBatch =
        batches.find((b) => b.id === fallbackBatchId) ||
        batches.find((b) => b.is_available) ||
        batches[0];

      const createdSchoolMap = new Map<string, string>();
      if (!isDryRun && previewSummary?.newSchoolsToAdd.length) {
        for (const schoolLabel of previewSummary.newSchoolsToAdd) {
          const hasIncludedRow = previewItems.some(
            (row) => row.include && row.normalizedSchoolName === schoolLabel
          );
          if (!hasIncludedRow) continue;
          const res = await schoolsService.createSchool({ name: schoolLabel });
          if (res.data && !res.data.is_local_fallback) {
            createdSchoolMap.set(schoolLabel, res.data.id);
            if (res.persistedToDb) summary.schoolsAdded++;
          }
        }
      }

      for (const row of previewItems) {
        if (!row.include) continue;
        if (!row.full_name.trim()) {
          summary.errors.push(`Row ${row.rowNumber}: Missing student full name`);
          continue;
        }

        summary.valid++;
        if (isDryRun) continue;

        const matchedBatch =
          (row.batch_name && batchMap.get(row.batch_name.toLowerCase().trim())) || fallbackBatch;
        const schoolId =
          row.matchedSchoolId ||
          (row.normalizedSchoolName ? createdSchoolMap.get(row.normalizedSchoolName) : undefined);

        const genderNorm = row.gender.trim().toLowerCase();
        const resolvedParentPhone =
          row.parent_phone?.trim() || row.father_phone?.trim() || row.mother_phone?.trim() || "";

        const res = await studentsService.createStudent({
          admission_no: row.admission_no?.trim() ? row.admission_no.trim().toUpperCase() : undefined,
          full_name: row.full_name.trim(),
          phone: row.phone.trim() || resolvedParentPhone || "",
          alternate_phone: row.alternate_phone?.trim() || undefined,
          email: row.email.trim() || undefined,
          gender:
            genderNorm === "female"
              ? "female"
              : genderNorm === "other"
              ? "other"
              : "male",
          date_of_birth: row.date_of_birth || undefined,
          joined_on: row.joined_on || getLocalIsoDate(),
          class_name: row.class_name.trim() || "10th",
          batch_id: matchedBatch?.id,
          batch_name: matchedBatch?.name,
          school_id: schoolId,
          school_name: row.normalizedSchoolName || undefined,
          school_board: row.school_board.trim() || undefined,
          school_type: row.school_type?.trim() || undefined,
          medium: row.medium.trim() || undefined,
          previous_school_name: row.previous_school_name?.trim() || undefined,
          previous_class: row.previous_class?.trim() || undefined,
          father_name: row.father_name.trim() || undefined,
          father_phone: row.father_phone?.trim() || undefined,
          mother_name: row.mother_name.trim() || undefined,
          mother_phone: row.mother_phone?.trim() || undefined,
          parent_name:
            row.parent_name.trim() || row.father_name.trim() || row.mother_name.trim() || undefined,
          parent_phone: resolvedParentPhone || undefined,
          parent_relation:
            row.parent_relation?.trim() || (row.mother_name && !row.father_name ? "Mother" : "Father"),
          address: row.address.trim() || undefined,
          city: row.city.trim() || undefined,
          district: row.district?.trim() || undefined,
          state: row.state?.trim() || undefined,
          pincode: row.pincode?.trim() || undefined,
          subjects_enrolled: row.subjects_enrolled?.trim() || undefined,
          admission_type: row.admission_type?.trim() || undefined,
          academic_session: row.academic_session?.trim() || undefined,
          notes: row.notes?.trim() || (fileName ? `Imported from ${fileName}` : undefined),
        });

        if (res.error || !res.data) {
          summary.errors.push(`Row ${row.rowNumber} (${row.full_name}): ${res.error || "Insert failed"}`);
        } else {
          summary.inserted++;
        }
      }

      setImportReport(summary);

      if (isDryRun) {
        setSuccessNotice(
          `Dry-Run Validation Passed: ${summary.valid} student(s) ready, ${summary.duplicates} duplicate(s) skipped, ${summary.flagged} row(s) flagged for review. No changes written.`
        );
      } else if (summary.inserted > 0) {
        const msg = `Imported ${summary.inserted} student(s) from ${fileName}${
          summary.schoolsAdded > 0 ? ` and added ${summary.schoolsAdded} school(s)` : ""
        }.`;
        setSuccessNotice(msg);
        onImported(msg);
      } else {
        setErrorNotice("No rows were imported. Review the error list below.");
      }
    } catch (err: any) {
      setErrorNotice(err?.message || "Unexpected error during bulk import.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadReport = () => {
    if (!importReport) return;
    const blob = new Blob(
      [
        JSON.stringify(
          {
            sourceFile: fileName,
            mode: isDryRun ? "dry_run" : "live_commit",
            generatedAt: new Date().toISOString(),
            summary: importReport,
            previewSummary,
          },
          null,
          2
        ),
      ],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `student_import_report_${getLocalIsoDate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Bulk Import From Admission Forms"
      subtitle="CSV spreadsheets & text-selectable PDF registers"
      maxWidth="4xl"
    >
      <div className="space-y-4">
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

        {/* Upload & Template Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
          <div className="space-y-0.5 text-xs">
            <div className="font-bold text-slate-800">
              Upload populated admission spreadsheet (.csv) or text PDF (.pdf)
            </div>
            <p className="text-slate-500">
              Maps <code>registration_date</code> to Admission Date and preserves siblings sharing a parent mobile number.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              icon={<Download size={14} />}
              onClick={handleDownloadTemplate}
            >
              Download Template (.csv)
            </Button>
            <label className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-[#16466f] text-white text-xs font-semibold hover:bg-[#103656] transition cursor-pointer">
              <FileText size={14} />
              <span>{fileName ? "Change File" : "Select CSV / PDF"}</span>
              <input
                type="file"
                accept=".csv,.pdf"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {pdfWarning && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="block">PDF Inspection Notice ({fileName})</strong>
              <span>{pdfWarning}</span>
            </div>
          </div>
        )}

        {previewItems.length > 0 && previewSummary && (
          <div className="space-y-3">
            {/* Execution Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-white border border-slate-200">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-slate-600">
                  File: <strong className="text-slate-900">{fileName}</strong>
                </span>
                <label className="flex items-center gap-1.5 font-medium text-slate-600">
                  <span>Fallback Batch:</span>
                  <select
                    value={fallbackBatchId}
                    onChange={(e) => setFallbackBatchId(e.target.value)}
                    className="h-8 px-2 rounded border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-[#16466f]"
                  >
                    {batches.length === 0 ? (
                      <option value="">Unassigned</option>
                    ) : (
                      batches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))
                    )}
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isDryRun}
                    onChange={(e) => setIsDryRun(e.target.checked)}
                    className="rounded border-slate-300 text-[#16466f]"
                  />
                  <span>Dry-Run Validation Only</span>
                </label>

                <Button
                  type="button"
                  size="sm"
                  variant={isDryRun ? "outline" : "primary"}
                  isLoading={isProcessing}
                  disabled={previewSummary.readyToImport === 0 || isProcessing}
                  icon={isDryRun ? <Play size={14} /> : <Database size={14} />}
                  onClick={handleExecuteImport}
                >
                  {isDryRun
                    ? `Dry-Run (${previewSummary.readyToImport})`
                    : `Import ${previewSummary.readyToImport} Student(s)`}
                </Button>
              </div>
            </div>

            {/* KPI Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-bold uppercase text-slate-500">Extracted</div>
                <div className="text-base font-extrabold text-slate-900 tabular-nums">
                  {previewSummary.extracted}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="text-[10px] font-bold uppercase text-emerald-700">Ready</div>
                <div className="text-base font-extrabold text-emerald-800 tabular-nums">
                  {previewSummary.readyToImport}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200">
                <div className="text-[10px] font-bold uppercase text-blue-700">Schools Matched</div>
                <div className="text-base font-extrabold text-blue-800 tabular-nums">
                  {previewSummary.matchedSchools}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                <div className="text-[10px] font-bold uppercase text-amber-700">Duplicates Skipped</div>
                <div className="text-base font-extrabold text-amber-800 tabular-nums">
                  {previewSummary.duplicatesSkipped}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                <div className="text-[10px] font-bold uppercase text-rose-700">Flagged Review</div>
                <div className="text-base font-extrabold text-rose-800 tabular-nums">
                  {previewSummary.flaggedForReview}
                </div>
              </div>
            </div>

            {previewSummary.newSchoolsToAdd.length > 0 && (
              <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-[#102f50] flex items-start gap-2">
                <Building2 size={15} className="text-[#16466f] shrink-0 mt-0.5" />
                <span>
                  <strong>{previewSummary.newSchoolsToAdd.length} new school(s)</strong> will be registered in School Master:{" "}
                  {previewSummary.newSchoolsToAdd.join(", ")}
                </span>
              </div>
            )}

            <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[11px] text-emerald-900 flex items-center gap-2">
              <ShieldCheck size={14} className="text-emerald-700 shrink-0" />
              <span>
                Duplicate checks compare normalized full name + admission ID / phones / father name / DOB / school. Siblings sharing a mobile number are kept active.
              </span>
            </div>

            {/* Inline Review Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-80">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-semibold uppercase text-[10px] sticky top-0 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2.5">Import</th>
                    <th className="py-2 px-2.5">Student Name</th>
                    <th className="py-2 px-2.5">Class</th>
                    <th className="py-2 px-2.5">Reg. / Admit Date</th>
                    <th className="py-2 px-2.5">School (Master Match)</th>
                    <th className="py-2 px-2.5">Father Name</th>
                    <th className="py-2 px-2.5">Mobile / Guardian</th>
                    <th className="py-2 px-2.5">Status / Flags</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewItems.map((row, idx) => (
                    <tr
                      key={`${row.rowNumber}-${idx}`}
                      className={
                        row.duplicateStatus !== "none"
                          ? "bg-amber-50/40"
                          : row.include
                          ? "bg-white"
                          : "bg-slate-50 opacity-70"
                      }
                    >
                      <td className="py-2 px-2.5">
                        <input
                          type="checkbox"
                          checked={row.include}
                          onChange={(e) => handleCellChange(idx, "include", e.target.checked)}
                          aria-label={`Include row ${row.rowNumber}`}
                          className="rounded border-slate-300 text-[#16466f]"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={row.full_name}
                          onChange={(e) => handleCellChange(idx, "full_name", e.target.value)}
                          className="w-36 px-2 py-1 rounded border border-slate-200 text-xs font-semibold text-slate-800"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={row.class_name}
                          onChange={(e) => handleCellChange(idx, "class_name", e.target.value)}
                          placeholder="10th"
                          className="w-16 px-2 py-1 rounded border border-slate-200 text-xs"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="date"
                          value={row.joined_on}
                          onChange={(e) => handleCellChange(idx, "joined_on", e.target.value)}
                          className="w-32 px-2 py-1 rounded border border-slate-200 text-xs tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-2.5 space-y-1">
                        <input
                          type="text"
                          value={row.school_name}
                          onChange={(e) => handleCellChange(idx, "school_name", e.target.value)}
                          placeholder="School name"
                          className="w-40 px-2 py-1 rounded border border-slate-200 text-xs"
                        />
                        <div>
                          {row.schoolMatchStatus === "matched" && (
                            <span className="text-[10px] font-bold text-emerald-700 inline-flex items-center gap-1">
                              <CheckCircle2 size={10} /> {row.normalizedSchoolName}
                            </span>
                          )}
                          {row.schoolMatchStatus === "new_school" && (
                            <span className="text-[10px] font-bold text-blue-700">+ New school</span>
                          )}
                          {row.schoolMatchStatus === "not_provided" && (
                            <span className="text-[10px] font-semibold text-amber-700">Not set</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={row.father_name}
                          onChange={(e) => handleCellChange(idx, "father_name", e.target.value)}
                          placeholder="Father name"
                          className="w-32 px-2 py-1 rounded border border-slate-200 text-xs"
                        />
                      </td>
                      <td className="py-2 px-2.5 space-y-1">
                        <input
                          type="text"
                          value={row.phone}
                          onChange={(e) => handleCellChange(idx, "phone", e.target.value)}
                          placeholder="Student mobile"
                          className="w-28 px-2 py-1 rounded border border-slate-200 text-xs font-mono"
                        />
                        {row.parent_phone && row.parent_phone !== row.phone && (
                          <div className="text-[10px] font-mono text-slate-500">
                            Guard: {row.parent_phone}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2.5 space-y-1 min-w-[155px]">
                        {row.duplicateStatus !== "none" && (
                          <Badge variant="amber" size="sm">
                            {row.duplicateReason}
                          </Badge>
                        )}
                        {row.flags.map((f, fi) => (
                          <div key={fi} className="text-[10px] text-rose-700 font-medium">
                            • {f}
                          </div>
                        ))}
                        {row.duplicateStatus === "none" && row.flags.length === 0 && (
                          <Badge variant="green" size="sm">
                            Verified
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {importReport && (
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">Import Summary</span>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="green" size="sm">
                  Valid: {importReport.valid}
                </Badge>
                <Badge variant={importReport.duplicates > 0 ? "amber" : "neutral"} size="sm">
                  Duplicates Skipped: {importReport.duplicates}
                </Badge>
                <Badge variant={importReport.inserted > 0 ? "blue" : "neutral"} size="sm">
                  Imported: {importReport.inserted}
                </Badge>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  icon={<Download size={12} />}
                  onClick={handleDownloadReport}
                >
                  Report (.json)
                </Button>
              </div>
            </div>

            {importReport.errors.length > 0 && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-800 space-y-0.5 max-h-32 overflow-y-auto">
                {importReport.errors.map((err, i) => (
                  <div key={i}>• {err}</div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isProcessing}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
};
