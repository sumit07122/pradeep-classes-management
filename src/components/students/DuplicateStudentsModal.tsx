import React, { useState, useEffect, useMemo } from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  CopyCheck,
  GitMerge,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Modal, Button, Badge, Input } from "../common";
import { studentsService } from "../../services/studentsService";
import {
  buildMergedStudentFieldPatch,
  describeMergedFieldPatch,
  findDuplicateStudentGroups,
  type DuplicateStudentGroup,
} from "../../utils/studentDeduplication";
import type { Student } from "../../types";

export interface DuplicateStudentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  students: Student[];
  onSuccess: (message: string) => void;
}

type DedupeMode = "merge_archive" | "archive" | "force_delete";

export const DuplicateStudentsModal: React.FC<DuplicateStudentsModalProps> = ({
  isOpen,
  onClose,
  students,
  onSuccess,
}) => {
  const [includeArchived, setIncludeArchived] = useState(false);
  const [mode, setMode] = useState<DedupeMode>("merge_archive");
  const [confirmText, setConfirmText] = useState("");
  const [keepOverrides, setKeepOverrides] = useState<Record<string, string>>({});
  const [approvedReviewGroups, setApprovedReviewGroups] = useState<Record<string, boolean>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const candidateStudents = useMemo(() => {
    if (includeArchived) return students;
    return students.filter((s) => {
      const st = (s.status || "active").toLowerCase().replace(/\s+/g, "_");
      return st !== "archived" && st !== "inactive";
    });
  }, [students, includeArchived]);

  const groups = useMemo<DuplicateStudentGroup[]>(
    () => findDuplicateStudentGroups(candidateStudents),
    [candidateStudents]
  );

  const definiteGroups = useMemo(
    () => groups.filter((g) => g.confidence === "definite"),
    [groups]
  );

  const reviewGroups = useMemo(
    () => groups.filter((g) => g.confidence !== "definite"),
    [groups]
  );

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setConfirmText("");
      setMode("merge_archive");
      setKeepOverrides({});
      setApprovedReviewGroups({});
    }
  }, [isOpen]);

  const getKeepId = (group: DuplicateStudentGroup): string => {
    const override = keepOverrides[group.key];
    if (override && group.students.some((s) => s.id === override)) {
      return override;
    }
    return group.recommendedKeepId;
  };

  const definiteDuplicatesCount = useMemo(
    () => definiteGroups.reduce((acc, g) => acc + Math.max(0, g.students.length - 1), 0),
    [definiteGroups]
  );

  const reviewDuplicatesCount = useMemo(
    () => reviewGroups.reduce((acc, g) => acc + Math.max(0, g.students.length - 1), 0),
    [reviewGroups]
  );

  const totalDuplicatesCount = definiteDuplicatesCount + reviewDuplicatesCount;

  const runMergeGroups = async (targetGroups: DuplicateStudentGroup[], label: string) => {
    setIsSubmitting(true);
    setError(null);
    let mergedCount = 0;
    let movedTotal = 0;
    let failedCount = 0;
    const errors: string[] = [];

    try {
      for (const group of targetGroups) {
        const keepId = getKeepId(group);
        const dupIds = group.students.filter((s) => s.id !== keepId).map((s) => s.id);
        for (const dupId of dupIds) {
          const res = await studentsService.mergeDuplicateStudent(
            keepId,
            dupId,
            `Merged verified duplicate (${group.reason})`
          );
          if (res.success) {
            mergedCount += 1;
            movedTotal +=
              Number(res.moved?.fees || 0) +
              Number(res.moved?.payments || 0) +
              Number(res.moved?.attendance || 0) +
              Number(res.moved?.documents || 0);
          } else {
            failedCount += 1;
            errors.push(res.error || `Failed to merge duplicate ${dupId}`);
          }
        }
      }

      if (failedCount > 0 && mergedCount === 0) {
        setError(
          `${errors[0] || "Merge RPC unavailable."} Tip: If migration 0045 has not been applied yet, switch to "Soft Archive" mode to safely clean up without losing history.`
        );
        return;
      }

      const movedText = movedTotal > 0 ? ` (${movedTotal} fee/attendance/document records re-linked)` : "";
      const partialNote =
        failedCount > 0 ? ` (${failedCount} failed: ${errors[0] || "check permissions"})` : "";
      onSuccess(
        `Merged and archived ${mergedCount} duplicate student(s) ${label}${movedText}.${partialNote}`
      );
      if (failedCount === 0 && targetGroups.length === groups.length) {
        onClose();
      }
    } catch (err: any) {
      setError(err?.message || "Failed to merge duplicate students.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const runRemoval = async (targetGroups: DuplicateStudentGroup[], label: string) => {
    if (targetGroups.length === 0) return;

    if (mode === "merge_archive") {
      await runMergeGroups(targetGroups, label);
      return;
    }

    const idsToRemove: string[] = [];
    targetGroups.forEach((group) => {
      const keepId = getKeepId(group);
      group.students.forEach((s) => {
        if (s.id !== keepId) idsToRemove.push(s.id);
      });
    });

    if (idsToRemove.length === 0) return;

    if (mode === "force_delete" && confirmText.trim() !== "DELETE") {
      setError("Please type DELETE in the confirmation box to permanently purge duplicate records.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const res = await studentsService.removeDuplicateStudents(
        idsToRemove,
        mode,
        "Duplicate student enrollment cleanup"
      );

      if (res.failedCount > 0 && res.removedCount === 0) {
        setError(res.errors[0] || "Failed to remove duplicate student records.");
        return;
      }

      const actionWord = mode === "force_delete" ? "permanently deleted" : "archived";
      const partialNote =
        res.failedCount > 0
          ? ` (${res.failedCount} failed: ${res.errors[0] || "check permissions"})`
          : "";

      onSuccess(
        `Successfully ${actionWord} ${res.removedCount} duplicate student record(s) ${label}.${partialNote}`
      );
      if (res.failedCount === 0 && idsToRemove.length === totalDuplicatesCount) {
        onClose();
      }
    } catch (err: any) {
      setError(err?.message || "Failed to remove duplicate students.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleActionSingleGroup = (group: DuplicateStudentGroup) => {
    if (group.confidence === "needs_review" && !approvedReviewGroups[group.key]) {
      setError(
        `Please tick the human-review confirmation checkbox for "${group.students[0]?.full_name}" before merging or removing.`
      );
      return;
    }
    runRemoval([group], `for ${group.students[0]?.full_name || "student"}`);
  };

  const handleBulkCleanDefinite = () => {
    if (definiteGroups.length === 0) return;
    runRemoval(definiteGroups, "across all confirmed definite duplicate groups");
  };

  const renderGroupCard = (group: DuplicateStudentGroup, idx: number, isReview: boolean) => {
    const keepId = getKeepId(group);
    const primaryStudent = group.students.find((s) => s.id === keepId) || group.students[0];
    const dupStudents = group.students.filter((s) => s.id !== keepId);
    const preservedLabels =
      mode === "merge_archive" && primaryStudent && dupStudents.length > 0
        ? describeMergedFieldPatch(buildMergedStudentFieldPatch(primaryStudent, dupStudents))
        : [];
    const reviewApproved = !isReview || Boolean(approvedReviewGroups[group.key]);
    const extraCount = group.students.length - 1;

    return (
      <div
        key={group.key}
        className={`rounded-xl border overflow-hidden shadow-sm bg-white ${
          isReview ? "border-amber-300" : "border-slate-200"
        }`}
      >
        <div
          className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
            isReview ? "bg-amber-50/70 border-amber-200" : "bg-slate-50 border-slate-200"
          }`}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-800">
                #{idx + 1}: {group.students[0]?.full_name}
              </span>
              <Badge variant={isReview ? "warning" : "red"} size="sm">
                {isReview ? "Needs Human Review" : "Definite Duplicate"}
              </Badge>
              <Badge variant="amber" size="sm">
                {group.reason}
              </Badge>
            </div>
            {group.matchedSignals && group.matchedSignals.length > 0 && (
              <div className="text-[10px] text-slate-500">
                Signals: {group.matchedSignals.join(" · ")}
              </div>
            )}
          </div>

          <Button
            type="button"
            size="sm"
            variant={mode === "force_delete" ? "danger" : "outline"}
            disabled={
              isSubmitting ||
              !reviewApproved ||
              (mode === "force_delete" && confirmText.trim() !== "DELETE")
            }
            onClick={() => handleActionSingleGroup(group)}
          >
            {mode === "merge_archive"
              ? `Merge & Archive (${extraCount})`
              : mode === "force_delete"
              ? `Delete ${extraCount} Duplicate`
              : `Archive ${extraCount} Duplicate`}
          </Button>
        </div>

        <div className="divide-y divide-slate-100">
          {group.students.map((st) => {
            const isKeep = st.id === keepId;
            return (
              <label
                key={st.id}
                className={`p-3 flex items-center justify-between gap-3 text-xs cursor-pointer transition ${
                  isKeep ? "bg-emerald-50/60" : "hover:bg-rose-50/40"
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <input
                    type="radio"
                    name={`keep-${group.key}`}
                    checked={isKeep}
                    onChange={() =>
                      setKeepOverrides((prev) => ({ ...prev, [group.key]: st.id }))
                    }
                    className="mt-1 text-emerald-600 focus:ring-emerald-600"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900">{st.full_name}</span>
                      <span className="font-mono text-[11px] text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                        {st.admission_no || "No ID"}
                      </span>
                      {st.id === group.recommendedKeepId && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#16466f] bg-blue-50 px-1.5 py-0.5 rounded">
                          <Sparkles size={10} />
                          Recommended Primary
                        </span>
                      )}
                      {st.profile_id && (
                        <Badge variant="blue" size="sm">
                          Portal Linked
                        </Badge>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Class: <strong>{st.class_name || "—"}</strong> • Batch:{" "}
                      <strong>{st.batch_name || "Unassigned"}</strong> • Mobile:{" "}
                      <span className="font-mono">
                        {st.phone || st.parent_phone || "Missing"}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                      <span>Father: <strong>{st.father_name || st.parent_name || "—"}</strong></span>
                      <span>DOB: <strong>{st.date_of_birth || "—"}</strong></span>
                      <span>School: <strong>{st.school_name || "—"}</strong></span>
                      <span>Admit Date: <strong>{st.joined_on || "—"}</strong></span>
                    </div>
                  </div>
                </div>

                <div className="shrink-0">
                  {isKeep ? (
                    <Badge variant="success" size="sm">
                      KEEP PRIMARY
                    </Badge>
                  ) : (
                    <Badge variant={mode === "merge_archive" ? "amber" : "red"} size="sm">
                      {mode === "merge_archive" ? "MERGE & ARCHIVE" : "REMOVE"}
                    </Badge>
                  )}
                </div>
              </label>
            );
          })}
        </div>

        {preservedLabels.length > 0 && (
          <div className="px-4 py-2 bg-blue-50/70 border-t border-blue-200/70 text-[11px] text-[#102f50]">
            <strong>Profile Enrichment on Merge:</strong> Missing{" "}
            {preservedLabels.join(", ")} will be copied onto{" "}
            <strong>{primaryStudent.admission_no || primaryStudent.full_name}</strong>.
          </div>
        )}

        {isReview && (
          <div className="px-4 py-2.5 bg-amber-50/40 border-t border-amber-200/80">
            <label className="flex items-center gap-2 text-[11px] font-semibold text-amber-950 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(approvedReviewGroups[group.key])}
                onChange={(e) =>
                  setApprovedReviewGroups((prev) => ({
                    ...prev,
                    [group.key]: e.target.checked,
                  }))
                }
                className="rounded border-amber-400 text-[#16466f]"
              />
              <span>
                I verified Father&apos;s Name, DOB, and School — confirm these entries belong to the same student
              </span>
            </label>
          </div>
        )}
      </div>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Safe Student Deduplication & Merge"
      subtitle="ENROLLMENT DEDUPLICATION"
      maxWidth="2xl"
    >
      <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs flex items-start gap-2">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Controls Bar */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <CopyCheck size={15} className="text-[#16466f]" />
              <span>
                {groups.length === 0
                  ? "No duplicate enrollments found"
                  : `${definiteGroups.length} definite group(s) · ${reviewGroups.length} flagged for human review`}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Siblings sharing a parent mobile number with different names are never flagged as duplicates.
            </p>
            <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
                className="rounded border-slate-300 text-[#16466f]"
              />
              <span>Include already archived students in scan</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setMode("merge_archive");
                setError(null);
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
                mode === "merge_archive"
                  ? "bg-blue-50 border-[#16466f] text-[#102f50]"
                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <GitMerge size={13} />
              Merge &amp; Archive
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("archive");
                setError(null);
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
                mode === "archive"
                  ? "bg-emerald-50 border-emerald-400 text-emerald-800"
                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Archive size={13} />
              Soft Archive
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("force_delete");
                setError(null);
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
                mode === "force_delete"
                  ? "bg-rose-50 border-rose-400 text-rose-800"
                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Trash2 size={13} />
              Delete Permanently
            </button>
          </div>
        </div>

        {mode === "merge_archive" && groups.length > 0 && (
          <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl text-xs text-[#102f50]">
            <strong>Recommended Safe Merge:</strong> Re-links all fees, payment receipts, attendance records, exam marks, and documents from duplicate entries onto the chosen <strong>KEEP PRIMARY</strong> student, then safely archives the duplicate record and disables its extra login.
          </div>
        )}

        {mode === "force_delete" && groups.length > 0 && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-2">
            <div className="flex items-start gap-2 text-xs text-rose-800">
              <ShieldAlert size={16} className="text-rose-600 shrink-0 mt-0.5" />
              <span>
                <strong>Permanent Cascade Purge:</strong> Records with paid fee payments are protected by the database financial lock and cannot be hard-deleted. Use <strong>Merge &amp; Archive</strong> or <strong>Soft Archive</strong> instead.
              </span>
            </div>
            <Input
              label="Type DELETE to enable permanent duplicate purge"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="DELETE"
            />
          </div>
        )}

        {groups.length === 0 ? (
          <div className="py-10 text-center bg-white border border-slate-200 rounded-xl space-y-2">
            <CheckCircle2 size={32} className="mx-auto text-emerald-500" />
            <div className="font-bold text-slate-800 text-sm">
              Clean Roster — Zero Duplicates Detected
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Every scanned student has a unique Admission ID and verified personal identity profile.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {definiteGroups.length > 0 && (
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-rose-700">
                  Confirmed Definite Duplicates ({definiteGroups.length} group
                  {definiteGroups.length === 1 ? "" : "s"} · {definiteDuplicatesCount} extra record
                  {definiteDuplicatesCount === 1 ? "" : "s"})
                </h4>
                {definiteGroups.map((group, idx) => renderGroupCard(group, idx, false))}
              </div>
            )}

            {reviewGroups.length > 0 && (
              <div className="space-y-3">
                <div className="space-y-0.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-800">
                    Needs Human Review ({reviewGroups.length} group
                    {reviewGroups.length === 1 ? "" : "s"} — Never Auto-Selected)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    These students share a normalized name and class/school, or share partial identifiers. Verify Father&apos;s Name, DOB, and School individually before taking action.
                  </p>
                </div>
                {reviewGroups.map((group, idx) => renderGroupCard(group, idx, true))}
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Close
          </Button>

          {definiteGroups.length > 0 && (
            <Button
              type="button"
              variant={mode === "force_delete" ? "danger" : "primary"}
              isLoading={isSubmitting}
              disabled={
                isSubmitting ||
                (mode === "force_delete" && confirmText.trim() !== "DELETE")
              }
              onClick={handleBulkCleanDefinite}
              icon={
                mode === "merge_archive" ? (
                  <GitMerge size={14} />
                ) : mode === "force_delete" ? (
                  <Trash2 size={14} />
                ) : (
                  <Archive size={14} />
                )
              }
            >
              {mode === "merge_archive"
                ? `Merge & Archive All ${definiteDuplicatesCount} Definite Duplicate(s)`
                : mode === "force_delete"
                ? `Permanently Delete ${definiteDuplicatesCount} Definite Duplicate(s)`
                : `Soft Archive All ${definiteDuplicatesCount} Definite Duplicate(s)`}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
};
