import React, { useState } from "react";
import {
  Upload,
  Download,
  Database,
  Play,
  FileText,
  AlertTriangle,
  Building2,
  CheckCircle2,
} from "lucide-react";
import { Button, Badge, AlertNotice } from "../components/common";
import { supabase } from "../lib/supabase";
import { invalidateFinanceCache } from "../utils/queryCache";
import { requireInstituteId } from "../utils/tenantContext";
import { studentsService } from "../services/studentsService";
import { schoolsService } from "../services/schoolsService";
import { getLocalIsoDate } from "../utils/dateHelpers";
import {
  buildStudentImportPreview,
  extractTextFromPdfBuffer,
  parseCsvStudentRows,
  type StudentImportPreviewItem,
  type StudentImportPreviewSummary,
} from "../utils/studentImportParser";
import type { School, Student } from "../types";

type MigrationCategory = "students" | "teachers" | "batches" | "timetables" | "fees";

interface CategoryMeta {
  label: string;
  tableName: string;
  headers: string[];
  sampleRows: string[][];
  description: string;
}

const CATEGORIES: Record<MigrationCategory, CategoryMeta> = {
  students: {
    label: "Students Directory",
    tableName: "students",
    headers: [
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
      "parent_phone",
      "address",
      "city",
    ],
    sampleRows: [
      [
        "Student Sample One",
        "PC-2026-1010",
        "2026-04-01",
        "10th",
        "Class 10th Foundation",
        "Seth M.R. Jaipuria School",
        "CBSE",
        "English",
        "male",
        "2011-05-14",
        "9876543210",
        "Guardian One",
        "9876543211",
        "",
        "",
        "9876543211",
        "Krishna Nagar",
        "Mathura",
      ],
      [
        "Student Sample Two",
        "PC-2026-1011",
        "2026-04-05",
        "9th",
        "Class 9th Foundation",
        "Kanha Makhan Public School (K.M.P.S. Main Branch)",
        "CBSE",
        "English",
        "female",
        "2012-09-22",
        "9876543220",
        "Guardian Two",
        "9876543221",
        "",
        "",
        "9876543221",
        "Sonkh Road",
        "Mathura",
      ],
    ],
    description:
      "Import students from UTF-8 CSV or text-selectable PDF with Registration Date, duplicate detection, school matching, and review-before-commit.",
  },
  teachers: {
    label: "Faculty & Staff",
    tableName: "teachers",
    headers: ["full_name", "subject", "phone"],
    sampleRows: [
      [
        "Faculty Sample One",
        "Physics",
        "9812345678",
      ],
      [
        "Faculty Sample Two",
        "Mathematics",
        "9812345679",
      ],
    ],
    description: "Import teaching faculty roster with primary subject and contact mobile.",
  },
  batches: {
    label: "Classroom Batches",
    tableName: "batches",
    headers: ["name", "course_name", "academic_year", "max_capacity", "timing", "room_number"],
    sampleRows: [
      [
        "Foundation 2026",
        "Class 9 & 10 Boards",
        "2026-2027",
        "40",
        "04:00 PM - 06:30 PM",
        "Senior wing",
      ],
      [
        "NEET Droppers 2026",
        "Medical Intensive",
        "2026-2027",
        "35",
        "08:30 AM - 01:30 PM",
        "Junior wing",
      ],
    ],
    description: "Create course batches, classroom wing allocations, and capacity limits.",
  },
  timetables: {
    label: "Timetable Slots",
    tableName: "timetables",
    headers: [
      "batch_name",
      "teacher_name",
      "subject",
      "day_of_week",
      "start_time",
      "end_time",
      "room_number",
    ],
    sampleRows: [
      [
        "JEE Advanced 2026",
        "Dr. Rajesh Sharma",
        "Physics - Optics",
        "Thursday",
        "09:00",
        "10:30",
        "Room 101",
      ],
      [
        "NEET Medical 2026",
        "Prof. Sunita Patil",
        "Chemistry - Solutions",
        "Thursday",
        "11:00",
        "12:30",
        "Room 102",
      ],
    ],
    description: "Weekly schedule slots with automatic conflict guard (24h time format).",
  },
  fees: {
    label: "Fee Invoices & Dues",
    tableName: "fee_records",
    headers: ["admission_no", "title", "amount", "due_date"],
    sampleRows: [
      ["PC-2026-1002", "Term 2 Tuition Fee", "15000", "2026-12-15"],
      ["PC-2026-1003", "Test Series & Study Material", "5000", "2026-12-10"],
    ],
    description: "Upload student fee invoices, installment schedules, and payment dues.",
  },
};

export const DataMigration: React.FC = () => {
  const [selectedCategory, setSelectedCategory] = useState<MigrationCategory>("students");
  const [isDryRun, setIsDryRun] = useState(true);
  const [parsedData, setParsedData] = useState<any[]>([]);
  const [parsedHeaders, setParsedHeaders] = useState<string[]>([]);
  const [fileName, setFileName] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Student Review-and-Merge State
  const [studentPreview, setStudentPreview] = useState<StudentImportPreviewItem[]>([]);
  const [studentPreviewSummary, setStudentPreviewSummary] =
    useState<StudentImportPreviewSummary | null>(null);
  const [pdfWarning, setPdfWarning] = useState<string | null>(null);
  const [existingStudentsCache, setExistingStudentsCache] = useState<Student[]>([]);
  const [masterSchoolsCache, setMasterSchoolsCache] = useState<School[]>([]);

  const [importSummary, setImportSummary] = useState<{
    total: number;
    valid: number;
    duplicates: number;
    inserted: number;
    schoolsAdded?: number;
    flagged?: number;
    errors: string[];
  } | null>(null);

  const meta = CATEGORIES[selectedCategory];

  const handleDownloadTemplate = () => {
    const csvContent = [
      meta.headers.join(","),
      ...meta.sampleRows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")),
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pradeep_classes_${selectedCategory}_template.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const refreshStudentPreview = (
    items: StudentImportPreviewItem[],
    existing: Student[],
    schools: School[]
  ) => {
    const rebuilt = buildStudentImportPreview(items, existing, schools);
    // Preserve explicit manual include toggles where row is still valid
    const merged = rebuilt.items.map((item, idx) => ({
      ...item,
      include: items[idx] ? items[idx].include && Boolean(item.full_name.trim()) : item.include,
    }));
    setStudentPreview(merged);
    setStudentPreviewSummary({
      ...rebuilt.summary,
      readyToImport: merged.filter((m) => m.include).length,
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorNotice(null);
    setSuccessNotice(null);
    setPdfWarning(null);
    setImportSummary(null);
    setStudentPreview([]);
    setStudentPreviewSummary(null);
    setParsedData([]);
    setParsedHeaders([]);
    setFileName(file.name);

    const isPdf = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";

    if (selectedCategory === "students") {
      try {
        const [studentsRes, schoolsRes] = await Promise.all([
          studentsService.getAllStudentsPaginated({}),
          schoolsService.getSchools(),
        ]);
        const existing = studentsRes.data || [];
        const schools = schoolsRes.data || [];
        setExistingStudentsCache(existing);
        setMasterSchoolsCache(schools);

        if (isPdf) {
          const buffer = await file.arrayBuffer();
          const extracted = extractTextFromPdfBuffer(new Uint8Array(buffer));
          if (extracted.warning) {
            setPdfWarning(extracted.warning);
          }
          if (extracted.rows.length > 0) {
            const preview = buildStudentImportPreview(extracted.rows, existing, schools);
            setStudentPreview(preview.items);
            setStudentPreviewSummary(preview.summary);
          }
          return;
        }

        const text = await file.text();
        const parsed = parseCsvStudentRows(text);
        if (parsed.rows.length === 0) {
          setErrorNotice("CSV file must contain a header row and at least one student row.");
          return;
        }
        setParsedHeaders(parsed.headers);
        const preview = buildStudentImportPreview(parsed.rows, existing, schools);
        setStudentPreview(preview.items);
        setStudentPreviewSummary(preview.summary);
      } catch (err: any) {
        setErrorNotice(err?.message || "Failed to read uploaded file.");
      }
      return;
    }

    if (isPdf) {
      setErrorNotice("PDF extraction is available for the Students Directory category only.");
      return;
    }

    // Standard CSV parser for teachers / batches / timetables / fees
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (!text) return;

      const lines = text
        .split(/\r\n|\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      if (lines.length < 2) {
        setErrorNotice("CSV file must contain a header row and at least one data row.");
        return;
      }

      const rawHeaders = lines[0]
        .split(",")
        .map((h) => h.replace(/^"|"$/g, "").trim().toLowerCase());
      setParsedHeaders(rawHeaders);

      const missing = meta.headers.filter((req) => !rawHeaders.includes(req.toLowerCase()));
      if (missing.length > 0) {
        setErrorNotice(
          `Missing required columns: ${missing.join(", ")}. Please use the official template.`
        );
      }

      const parseCsvLine = (line: string): string[] => {
        const result: string[] = [];
        let current = "";
        let inQuotes = false;
        for (let c = 0; c < line.length; c++) {
          const ch = line[c];
          if (ch === '"') {
            if (inQuotes && line[c + 1] === '"') {
              current += '"';
              c++;
            } else {
              inQuotes = !inQuotes;
            }
          } else if (ch === "," && !inQuotes) {
            result.push(current.trim());
            current = "";
          } else {
            current += ch;
          }
        }
        result.push(current.trim());
        return result;
      };

      const rows: any[] = [];
      for (let i = 1; i < lines.length; i++) {
        const matches = parseCsvLine(lines[i]);
        const rowObj: Record<string, string> = {};
        rawHeaders.forEach((h, idx) => {
          rowObj[h] = matches[idx] ?? "";
        });
        rows.push(rowObj);
      }

      setParsedData(rows);
    };

    reader.readAsText(file);
  };

  const handleUpdateStudentPreviewCell = (
    idx: number,
    field: keyof StudentImportPreviewItem,
    value: any
  ) => {
    const next = studentPreview.map((item, i) => (i === idx ? { ...item, [field]: value } : item));
    if (field === "include") {
      setStudentPreview(next);
      if (studentPreviewSummary) {
        setStudentPreviewSummary({
          ...studentPreviewSummary,
          readyToImport: next.filter((m) => m.include).length,
        });
      }
    } else {
      refreshStudentPreview(next, existingStudentsCache, masterSchoolsCache);
    }
  };

  const handleDownloadImportReport = () => {
    if (!importSummary) return;
    const payload = {
      category: selectedCategory,
      sourceFile: fileName,
      mode: isDryRun ? "dry_run" : "live_commit",
      generatedAt: new Date().toISOString(),
      summary: importSummary,
      studentPreviewSummary,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `import_report_${selectedCategory}_${getLocalIsoDate()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Execute Dry-Run or Live Database Import
  const handleExecuteMigration = async () => {
    if (selectedCategory === "students") {
      if (studentPreview.length === 0) {
        setErrorNotice("No student rows loaded for import.");
        return;
      }
      if (!supabase) {
        setErrorNotice("Database client not available.");
        return;
      }

      setIsProcessing(true);
      setErrorNotice(null);
      setSuccessNotice(null);

      const summary = {
        total: studentPreview.length,
        valid: 0,
        duplicates: studentPreview.filter((r) => r.duplicateStatus !== "none").length,
        inserted: 0,
        schoolsAdded: 0,
        flagged: studentPreview.filter((r) => r.flags.length > 0).length,
        errors: [] as string[],
      };

      try {
        const batches = await studentsService.getLiveBatches();
        const batchMap = new Map(batches.map((b) => [b.name.toLowerCase().trim(), b]));
        const defaultBatch = batches.find((b) => b.is_available) || batches[0];

        // Auto-register any confirmed new schools cleanly before inserting students (live mode only)
        const createdSchoolMap = new Map<string, string>();
        if (!isDryRun && studentPreviewSummary?.newSchoolsToAdd.length) {
          for (const schoolLabel of studentPreviewSummary.newSchoolsToAdd) {
            const hasIncludedRow = studentPreview.some(
              (row) => row.include && row.normalizedSchoolName === schoolLabel
            );
            if (!hasIncludedRow) continue;
            const res = await schoolsService.createSchool({
              name: schoolLabel,
            });
            if (res.data && !res.data.is_local_fallback) {
              createdSchoolMap.set(schoolLabel, res.data.id);
              if (res.persistedToDb) summary.schoolsAdded++;
            }
          }
        }

        for (const row of studentPreview) {
          if (!row.include) continue;
          if (!row.full_name.trim()) {
            summary.errors.push(`Row ${row.rowNumber}: Missing required student full_name`);
            continue;
          }

          summary.valid++;
          if (isDryRun) continue;

          const matchedBatch =
            (row.batch_name && batchMap.get(row.batch_name.toLowerCase().trim())) || defaultBatch;
          const schoolId =
            row.matchedSchoolId ||
            (row.normalizedSchoolName ? createdSchoolMap.get(row.normalizedSchoolName) : undefined);

          const createRes = await studentsService.createStudent({
            admission_no: row.admission_no?.trim() ? row.admission_no.trim().toUpperCase() : undefined,
            full_name: row.full_name.trim(),
            phone: row.phone.trim() || row.parent_phone.trim() || "",
            alternate_phone: row.alternate_phone?.trim() || undefined,
            email: row.email.trim() || undefined,
            gender:
              row.gender.toLowerCase() === "female"
                ? "female"
                : row.gender.toLowerCase() === "other"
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
            parent_phone: row.parent_phone.trim() || undefined,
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

          if (createRes.error || !createRes.data) {
            summary.errors.push(
              `Row ${row.rowNumber} (${row.full_name}): ${createRes.error || "Insert failed"}`
            );
          } else {
            summary.inserted++;
          }
        }

        setImportSummary(summary);
        if (isDryRun) {
          setSuccessNotice(
            `Dry-Run Complete: ${summary.valid} students ready to import, ${summary.duplicates} duplicates safely skipped, ${summary.flagged} flagged for review. No database rows modified.`
          );
        } else {
          setSuccessNotice(
            `Live Student Import Complete: ${summary.inserted} student record(s) committed and ${summary.schoolsAdded} new school(s) added to the School Master List.`
          );
        }
      } catch (err: any) {
        setErrorNotice(err?.message || "An unexpected error occurred during student import.");
      } finally {
        setIsProcessing(false);
      }
      return;
    }

    if (parsedData.length === 0) {
      setErrorNotice("No data parsed to import.");
      return;
    }

    if (!supabase) {
      setErrorNotice("Database client not available.");
      return;
    }

    setIsProcessing(true);
    setErrorNotice(null);
    setSuccessNotice(null);

    const summary = {
      total: parsedData.length,
      valid: 0,
      duplicates: 0,
      inserted: 0,
      errors: [] as string[],
    };

    try {
      const instituteId = await requireInstituteId(supabase);

      if (selectedCategory === "teachers") {
        const { data: existing } = await supabase
          .from("teachers")
          .select("full_name, phone");
        const existingNamePhones = new Set(
          (existing || []).map((t: any) =>
            `${(t.full_name || "").toLowerCase().trim()}|${(t.phone || "").replace(/\D/g, "").slice(-10)}`
          )
        );

        for (const [idx, row] of parsedData.entries()) {
          const name = (row.full_name || "").trim();
          const subject = (row.subject || row.specialization || "General Faculty").trim();
          const phone = (row.phone || "").trim();

          if (!name) {
            summary.errors.push(`Row ${idx + 2}: Missing teacher full_name`);
            continue;
          }

          const dedupeKey = `${name.toLowerCase()}|${phone.replace(/\D/g, "").slice(-10)}`;
          if (existingNamePhones.has(dedupeKey)) {
            summary.duplicates++;
            summary.errors.push(`Row ${idx + 2}: Faculty "${name}" is already registered`);
            continue;
          }

          summary.valid++;

          if (!isDryRun) {
            const { error: insErr } = await supabase.from("teachers").insert({
              institute_id: instituteId,
              full_name: name,
              subject,
              phone: phone || null,
              is_active: true,
              status: "active",
            });

            if (insErr) {
              summary.errors.push(`Row ${idx + 2}: ${insErr.message}`);
            } else {
              summary.inserted++;
              existingNamePhones.add(dedupeKey);
            }
          }
        }
      } else if (selectedCategory === "batches") {
        const { data: existingBatches } = await supabase.from("batches").select("name");
        const existingBatchNames = new Set(
          (existingBatches || []).map((b) => (b.name || "").toLowerCase().trim()).filter(Boolean)
        );

        for (const [idx, row] of parsedData.entries()) {
          const name = (row.name || "").trim();
          if (!name) {
            summary.errors.push(`Row ${idx + 2}: Missing batch name`);
            continue;
          }
          if (existingBatchNames.has(name.toLowerCase())) {
            summary.duplicates++;
            summary.errors.push(`Row ${idx + 2}: Batch "${name}" already exists`);
            continue;
          }

          summary.valid++;
          if (!isDryRun) {
            const { error: insErr } = await supabase.from("batches").insert({
              institute_id: instituteId,
              name: name,
              course_name: (row.course_name || "General Coaching").trim(),
              academic_year: (row.academic_year || row.academic_session || "2026-2027").trim(),
              max_capacity: Number(row.max_capacity) || 40,
              timing: (row.timing || "09:00 AM - 12:00 PM").trim(),
              room_number: (row.room_number || "Senior wing").trim(),
              status: "active",
              is_active: true,
            });

            if (insErr) {
              summary.errors.push(`Row ${idx + 2}: ${insErr.message}`);
            } else {
              summary.inserted++;
              existingBatchNames.add(name.toLowerCase());
            }
          }
        }
      } else if (selectedCategory === "timetables") {
        const VALID_DAYS = new Map([
          ["monday", "Monday"],
          ["tuesday", "Tuesday"],
          ["wednesday", "Wednesday"],
          ["thursday", "Thursday"],
          ["friday", "Friday"],
          ["saturday", "Saturday"],
          ["sunday", "Sunday"],
        ]);

        const [{ data: batches }, { data: teachers }, { data: existingSlots }] = await Promise.all([
          supabase.from("batches").select("id, name"),
          supabase.from("teachers").select("id, full_name"),
          supabase.from("timetables").select("batch_id, day_of_week, start_time"),
        ]);

        const batchMap = new Map(
          (batches || []).map((b) => [(b.name || "").toLowerCase().trim(), b.id])
        );
        const teacherMap = new Map(
          (teachers || []).map((t) => [(t.full_name || "").toLowerCase().trim(), t.id])
        );
        const existingSlotKeys = new Set(
          (existingSlots || []).map(
            (s) =>
              `${s.batch_id}|${(s.day_of_week || "").toLowerCase()}|${(s.start_time || "").slice(0, 5)}`
          )
        );

        for (const [idx, row] of parsedData.entries()) {
          const batchName = (row.batch_name || "").trim();
          const teacherName = (row.teacher_name || "").trim();
          const subject = (row.subject || "").trim();
          const normalizedDay = VALID_DAYS.get((row.day_of_week || "").toLowerCase().trim());
          const startTime = (row.start_time || "").trim().slice(0, 5);
          const endTime = (row.end_time || "").trim().slice(0, 5);

          const batchId = batchName ? batchMap.get(batchName.toLowerCase()) : undefined;
          if (!batchId) {
            summary.errors.push(`Row ${idx + 2}: Batch "${batchName || "empty"}" not found`);
            continue;
          }
          if (!subject || !normalizedDay || !startTime || !endTime) {
            summary.errors.push(
              `Row ${idx + 2}: Missing valid subject, day_of_week, start_time, or end_time`
            );
            continue;
          }
          if (startTime >= endTime) {
            summary.errors.push(
              `Row ${idx + 2}: start_time (${startTime}) must be before end_time (${endTime})`
            );
            continue;
          }

          let teacherId: string | null = null;
          if (teacherName) {
            teacherId = teacherMap.get(teacherName.toLowerCase()) || null;
            if (!teacherId) {
              summary.errors.push(`Row ${idx + 2}: Faculty "${teacherName}" not found`);
              continue;
            }
          }

          const slotKey = `${batchId}|${normalizedDay.toLowerCase()}|${startTime}`;
          if (existingSlotKeys.has(slotKey)) {
            summary.duplicates++;
            summary.errors.push(
              `Row ${idx + 2}: Slot for "${batchName}" on ${normalizedDay} at ${startTime} already exists`
            );
            continue;
          }

          summary.valid++;
          if (!isDryRun) {
            const { error: insErr } = await supabase.from("timetables").insert({
              institute_id: instituteId,
              batch_id: batchId,
              teacher_id: teacherId,
              subject,
              day_of_week: normalizedDay,
              start_time: startTime,
              end_time: endTime,
              room_number: (row.room_number || "").trim() || null,
            });
            if (insErr) {
              summary.errors.push(`Row ${idx + 2}: ${insErr.message}`);
            } else {
              summary.inserted++;
              existingSlotKeys.add(slotKey);
            }
          }
        }
      } else if (selectedCategory === "fees") {
        const [{ data: students }, { data: existingFees }] = await Promise.all([
          supabase.from("students").select("id, admission_no"),
          supabase.from("fee_records").select("student_id, title, due_date"),
        ]);

        const studentMap = new Map(
          (students || []).map((s) => [(s.admission_no || "").toLowerCase().trim(), s.id])
        );
        const existingInvoiceKeys = new Set(
          (existingFees || []).map(
            (f) => `${f.student_id}|${(f.title || "").toLowerCase().trim()}|${f.due_date || ""}`
          )
        );

        for (const [idx, row] of parsedData.entries()) {
          const adm = (row.admission_no || "").trim();
          const title = (row.title || "").trim();
          const amount = Number(row.amount);
          const dueDate = (row.due_date || "").trim();

          const studentId = adm ? studentMap.get(adm.toLowerCase()) : undefined;
          if (!studentId) {
            summary.errors.push(
              `Row ${idx + 2}: Student with admission_no "${adm || "empty"}" not found`
            );
            continue;
          }
          if (!title) {
            summary.errors.push(`Row ${idx + 2}: Missing fee title`);
            continue;
          }
          if (!Number.isFinite(amount) || amount <= 0) {
            summary.errors.push(`Row ${idx + 2}: Fee amount must be greater than zero`);
            continue;
          }
          if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
            summary.errors.push(
              `Row ${idx + 2}: Invalid due_date "${dueDate}" (expected YYYY-MM-DD)`
            );
            continue;
          }

          const invoiceKey = `${studentId}|${title.toLowerCase()}|${dueDate}`;
          if (existingInvoiceKeys.has(invoiceKey)) {
            summary.duplicates++;
            summary.errors.push(
              `Row ${idx + 2}: Fee invoice "${title}" for "${adm}" on ${dueDate} already exists`
            );
            continue;
          }

          summary.valid++;
          if (!isDryRun) {
            const { error: insErr } = await supabase.from("fee_records").insert({
              institute_id: instituteId,
              student_id: studentId,
              title,
              amount,
              paid_amount: 0,
              discount_amount: 0,
              status: "pending",
              due_date: dueDate,
            });
            if (insErr) {
              summary.errors.push(`Row ${idx + 2}: ${insErr.message}`);
            } else {
              summary.inserted++;
              existingInvoiceKeys.add(invoiceKey);
            }
          }
        }

        if (!isDryRun && summary.inserted > 0) {
          invalidateFinanceCache();
        }
      }

      setImportSummary(summary);
      if (isDryRun) {
        setSuccessNotice(
          `Dry-Run Simulation Complete: ${summary.valid} valid records, ${summary.duplicates} duplicates, ${summary.errors.length} warnings detected. No database rows were modified.`
        );
      } else {
        setSuccessNotice(
          `Live Import Complete: ${summary.inserted} new records successfully committed to database!`
        );
      }
    } catch (err: any) {
      setErrorNotice(err.message || "An unexpected error occurred during data migration.");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="eyebrow">INSTITUTE DATA MIGRATION &amp; BULK ONBOARDING</div>
          <h1 className="text-2xl font-extrabold text-[#102f50]">Data Migration Center</h1>
          <p className="text-sm text-slate-500">
            Import student registers (CSV or text-selectable PDF), review school matches, prevent
            duplicates, and migrate institute records safely.
          </p>
        </div>

        <Button
          variant="outline"
          icon={<Download size={16} />}
          onClick={handleDownloadTemplate}
        >
          Download {meta.label} Template (.csv)
        </Button>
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

      {/* Step 1: Select Category */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <span className="w-6 h-6 rounded-full bg-[#102f50] text-white flex items-center justify-center text-xs font-bold">
            1
          </span>
          <h3 className="font-bold text-slate-800 text-sm">Select Migration Category</h3>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {(Object.keys(CATEGORIES) as MigrationCategory[]).map((catKey) => {
            const item = CATEGORIES[catKey];
            const isSelected = selectedCategory === catKey;
            return (
              <button
                key={catKey}
                type="button"
                onClick={() => {
                  setSelectedCategory(catKey);
                  setParsedData([]);
                  setParsedHeaders([]);
                  setStudentPreview([]);
                  setStudentPreviewSummary(null);
                  setPdfWarning(null);
                  setImportSummary(null);
                  setFileName("");
                }}
                className={`p-3.5 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer ${
                  isSelected
                    ? "border-[#16466f] bg-blue-50/50 shadow-sm"
                    : "border-slate-200 hover:border-slate-300 bg-white"
                }`}
              >
                <div>
                  <div
                    className={`font-bold text-xs ${
                      isSelected ? "text-[#16466f]" : "text-slate-800"
                    }`}
                  >
                    {item.label}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                    {item.description}
                  </div>
                </div>
                <Badge variant={isSelected ? "blue" : "neutral"} size="sm" className="mt-3 self-start">
                  {item.tableName}
                </Badge>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Upload CSV or PDF */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#102f50] text-white flex items-center justify-center text-xs font-bold">
              2
            </span>
            <h3 className="font-bold text-slate-800 text-sm">
              {selectedCategory === "students"
                ? "Upload Student CSV or Registration PDF"
                : "Upload Populated CSV File"}
            </h3>
          </div>
          <span className="text-xs text-slate-400">
            Target columns: <code>{meta.headers.slice(0, 6).join(", ")}...</code>
          </span>
        </div>

        <div className="border-2 border-dashed border-slate-200 rounded-xl p-8 text-center hover:border-[#16466f] transition bg-slate-50/50">
          <input
            type="file"
            id="csv-file-input"
            accept={selectedCategory === "students" ? ".csv,.pdf" : ".csv"}
            onChange={handleFileUpload}
            className="hidden"
          />
          <label htmlFor="csv-file-input" className="cursor-pointer flex flex-col items-center">
            {selectedCategory === "students" ? (
              <FileText size={32} className="text-[#16466f] mb-2" />
            ) : (
              <Upload size={32} className="text-[#16466f] mb-2" />
            )}
            <span className="font-bold text-sm text-slate-700">
              {fileName
                ? fileName
                : selectedCategory === "students"
                ? "Click to select Student .CSV or .PDF file"
                : "Click to select CSV file or drag and drop here"}
            </span>
            <span className="text-xs text-slate-400 mt-1">
              {selectedCategory === "students"
                ? "Supports UTF-8 .csv spreadsheets and text-selectable .pdf student registers. Scanned image PDFs are detected and flagged for OCR."
                : "Supports standard UTF-8 encoded .csv files up to 10MB"}
            </span>
          </label>
        </div>

        {pdfWarning && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-start gap-2.5">
            <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">PDF Inspection Notice ({fileName})</div>
              <p>{pdfWarning}</p>
            </div>
          </div>
        )}
      </div>

      {/* Step 3A: Student Review & Merge Workflow */}
      {selectedCategory === "students" && studentPreview.length > 0 && studentPreviewSummary && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-[#102f50] text-white flex items-center justify-center text-xs font-bold">
                3
              </span>
              <h3 className="font-bold text-slate-800 text-sm">
                Review, Correct &amp; Merge Student Records ({studentPreviewSummary.extracted}{" "}
                extracted)
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={isDryRun}
                  onChange={(e) => setIsDryRun(e.target.checked)}
                  className="rounded text-[#16466f] focus:ring-[#16466f]"
                />
                <span>Dry-Run Validation Mode</span>
              </label>

              <Button
                variant={isDryRun ? "outline" : "primary"}
                isLoading={isProcessing}
                icon={isDryRun ? <Play size={15} /> : <Database size={15} />}
                onClick={handleExecuteMigration}
              >
                {isDryRun
                  ? `Run Dry-Run (${studentPreviewSummary.readyToImport} selected)`
                  : `Confirm & Import (${studentPreviewSummary.readyToImport})`}
              </Button>
            </div>
          </div>

          {/* Summary KPI strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">Extracted</div>
              <div className="text-lg font-extrabold text-[#102f50]">
                {studentPreviewSummary.extracted}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-[10px] font-bold uppercase text-emerald-700">Ready to Import</div>
              <div className="text-lg font-extrabold text-emerald-800">
                {studentPreviewSummary.readyToImport}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
              <div className="text-[10px] font-bold uppercase text-blue-700">Schools Matched</div>
              <div className="text-lg font-extrabold text-blue-800">
                {studentPreviewSummary.matchedSchools}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
              <div className="text-[10px] font-bold uppercase text-amber-700">
                Duplicates Skipped
              </div>
              <div className="text-lg font-extrabold text-amber-800">
                {studentPreviewSummary.duplicatesSkipped}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
              <div className="text-[10px] font-bold uppercase text-rose-700">Flagged Review</div>
              <div className="text-lg font-extrabold text-rose-800">
                {studentPreviewSummary.flaggedForReview}
              </div>
            </div>
          </div>

          {studentPreviewSummary.newSchoolsToAdd.length > 0 && (
            <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-[#102f50] flex items-start gap-2">
              <Building2 size={15} className="text-[#16466f] shrink-0 mt-0.5" />
              <div>
                <strong>
                  {studentPreviewSummary.newSchoolsToAdd.length} new verified school(s)
                </strong>{" "}
                will be added cleanly to the School Master List upon live import:{" "}
                {studentPreviewSummary.newSchoolsToAdd.join(", ")}
              </div>
            </div>
          )}

          {/* Editable Review Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-96">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold uppercase text-[10px] sticky top-0 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-2.5">Import</th>
                  <th className="py-2.5 px-2.5">Student Name</th>
                  <th className="py-2.5 px-2.5">Class</th>
                  <th className="py-2.5 px-2.5">Admit Date</th>
                  <th className="py-2.5 px-2.5">School Name (Master Match)</th>
                  <th className="py-2.5 px-2.5">Mobile</th>
                  <th className="py-2.5 px-2.5">Review Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {studentPreview.map((row, idx) => (
                  <tr
                    key={`${row.rowNumber}-${idx}`}
                    className={
                      row.duplicateStatus !== "none"
                        ? "bg-amber-50/40"
                        : row.include
                        ? "bg-white"
                        : "bg-slate-50/60 opacity-70"
                    }
                  >
                    <td className="py-2 px-2.5">
                      <input
                        type="checkbox"
                        checked={row.include}
                        onChange={(e) =>
                          handleUpdateStudentPreviewCell(idx, "include", e.target.checked)
                        }
                        className="rounded border-slate-300 text-[#16466f]"
                      />
                    </td>
                    <td className="py-2 px-2.5">
                      <input
                        type="text"
                        value={row.full_name}
                        onChange={(e) =>
                          handleUpdateStudentPreviewCell(idx, "full_name", e.target.value)
                        }
                        className="w-40 px-2 py-1 rounded border border-slate-200 text-xs font-semibold text-slate-800"
                      />
                    </td>
                    <td className="py-2 px-2.5">
                      <input
                        type="text"
                        value={row.class_name}
                        onChange={(e) =>
                          handleUpdateStudentPreviewCell(idx, "class_name", e.target.value)
                        }
                        placeholder="e.g. 10th"
                        className="w-20 px-2 py-1 rounded border border-slate-200 text-xs"
                      />
                    </td>
                    <td className="py-2 px-2.5">
                      <input
                        type="date"
                        value={row.joined_on}
                        onChange={(e) =>
                          handleUpdateStudentPreviewCell(idx, "joined_on", e.target.value)
                        }
                        className="w-32 px-2 py-1 rounded border border-slate-200 text-xs"
                      />
                    </td>
                    <td className="py-2 px-2.5 space-y-1">
                      <input
                        type="text"
                        value={row.school_name}
                        onChange={(e) =>
                          handleUpdateStudentPreviewCell(idx, "school_name", e.target.value)
                        }
                        placeholder="Not provided"
                        className="w-48 px-2 py-1 rounded border border-slate-200 text-xs"
                      />
                      <div>
                        {row.schoolMatchStatus === "matched" && (
                          <span className="text-[10px] font-bold text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 size={10} /> Matched: {row.normalizedSchoolName}
                          </span>
                        )}
                        {row.schoolMatchStatus === "new_school" && (
                          <span className="text-[10px] font-bold text-blue-700">
                            + New master school
                          </span>
                        )}
                        {row.schoolMatchStatus === "not_provided" && (
                          <span className="text-[10px] font-semibold text-amber-700">
                            Not provided
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-2.5">
                      <input
                        type="text"
                        value={row.phone}
                        onChange={(e) =>
                          handleUpdateStudentPreviewCell(idx, "phone", e.target.value)
                        }
                        placeholder="Mobile"
                        className="w-28 px-2 py-1 rounded border border-slate-200 text-xs font-mono"
                      />
                    </td>
                    <td className="py-2 px-2.5 space-y-1 min-w-[170px]">
                      {row.duplicateStatus !== "none" && (
                        <Badge variant="amber" size="sm">
                          Duplicate: {row.duplicateReason}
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

          {importSummary && (
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-bold text-slate-800 text-xs">Student Import Report</h4>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="green" size="sm">
                    Valid: {importSummary.valid}
                  </Badge>
                  <Badge variant={importSummary.duplicates > 0 ? "amber" : "neutral"} size="sm">
                    Duplicates Skipped: {importSummary.duplicates}
                  </Badge>
                  <Badge variant={importSummary.inserted > 0 ? "blue" : "neutral"} size="sm">
                    Committed: {importSummary.inserted}
                  </Badge>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={<Download size={12} />}
                    onClick={handleDownloadImportReport}
                  >
                    Download Report (.json)
                  </Button>
                </div>
              </div>

              {importSummary.errors.length > 0 && (
                <div className="p-3 bg-rose-50 rounded-lg border border-rose-200 text-xs text-rose-800 space-y-1 max-h-40 overflow-y-auto">
                  <b>Warnings / Errors:</b>
                  {importSummary.errors.map((err, i) => (
                    <div key={i} className="text-[11px]">
                      • {err}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Step 3B: Standard Preview for Teachers / Batches / Timetables / Fees */}
      {selectedCategory !== "students" && parsedData.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-[#102f50] text-white flex items-center justify-center text-xs font-bold">
                3
              </span>
              <h3 className="font-bold text-slate-800 text-sm">
                File Preview &amp; Execution Mode ({parsedData.length} records parsed)
              </h3>
            </div>

            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={isDryRun}
                  onChange={(e) => setIsDryRun(e.target.checked)}
                  className="rounded text-[#16466f] focus:ring-[#16466f]"
                />
                <span>Dry-Run Simulation Mode (Safe Validation)</span>
              </label>

              <Button
                variant={isDryRun ? "outline" : "primary"}
                isLoading={isProcessing}
                icon={isDryRun ? <Play size={15} /> : <Database size={15} />}
                onClick={handleExecuteMigration}
              >
                {isDryRun ? "Run Dry-Run Check" : "Commit Live Import to DB"}
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-72">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold uppercase text-[10px] sticky top-0 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3">#</th>
                  {parsedHeaders.map((h) => (
                    <th key={h} className="py-2 px-3">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {parsedData.slice(0, 10).map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/50">
                    <td className="py-2 px-3 text-slate-400 font-mono">{idx + 1}</td>
                    {parsedHeaders.map((h) => (
                      <td key={h} className="py-2 px-3 text-slate-700">
                        {row[h] || "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {parsedData.length > 10 && (
            <p className="text-[11px] text-slate-400 text-right">
              Showing first 10 of {parsedData.length} total rows.
            </p>
          )}

          {importSummary && (
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-800 text-xs">Migration Execution Audit</h4>
                <div className="flex gap-2">
                  <Badge variant="green" size="sm">
                    Valid: {importSummary.valid}
                  </Badge>
                  <Badge variant={importSummary.duplicates > 0 ? "amber" : "neutral"} size="sm">
                    Duplicates: {importSummary.duplicates}
                  </Badge>
                  <Badge variant={importSummary.inserted > 0 ? "blue" : "neutral"} size="sm">
                    Committed: {importSummary.inserted}
                  </Badge>
                </div>
              </div>

              {importSummary.errors.length > 0 && (
                <div className="p-3 bg-rose-50 rounded-lg border border-rose-200 text-xs text-rose-800 space-y-1 max-h-40 overflow-y-auto">
                  <b>Warnings / Conflicts:</b>
                  {importSummary.errors.map((err, i) => (
                    <div key={i} className="text-[11px]">
                      • {err}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
