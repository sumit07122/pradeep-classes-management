import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Clock,
  Plus,
  MapPin,
  User,
  BookOpen,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Edit2,
  Zap,
  Settings,
  LayoutGrid,
  CalendarDays,
  Palmtree,
} from "lucide-react";
import {
  Button,
  FormSection,
  Input,
  Select,
  Badge,
  LoadingSpinner,
  AlertNotice,
  Modal,
} from "../components/common";
import { confirmAction } from "../components/common/ConfirmDialog";
import { timetableService, COACHING_CLASSROOMS } from "../services/timetableService";
import { batchesService } from "../services/batchesService";
import { teachersService } from "../services/teachersService";
import { settingsService } from "../services/settingsService";
import { useAuth } from "../hooks/useAuth";
import type { TimetableEntry, DayOfWeek } from "../types/timetable";
import type { TimetableSlotConfig } from "../types/settings";
import type { Batch, Teacher } from "../types";

const DAYS_OF_WEEK: DayOfWeek[] = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const DEFAULT_SLOTS: TimetableSlotConfig[] = [
  { start: "09:00", end: "10:30", label: "09:00 AM - 10:30 AM" },
  { start: "11:00", end: "12:30", label: "11:00 AM - 12:30 PM" },
  { start: "14:00", end: "15:30", label: "02:00 PM - 03:30 PM" },
  { start: "16:00", end: "17:30", label: "04:00 PM - 05:30 PM" },
  { start: "18:00", end: "19:30", label: "06:00 PM - 07:30 PM" },
];

export const Timetable: React.FC = () => {
  const { role } = useAuth();
  const [allEntries, setAllEntries] = useState<TimetableEntry[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"builder" | "cards">("builder");

  // Timetable Settings state (persisted in institute_settings)
  const [sundayHoliday, setSundayHoliday] = useState<boolean>(true);
  const [customSlots, setCustomSlots] = useState<TimetableSlotConfig[]>(DEFAULT_SLOTS);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [newSlotStart, setNewSlotStart] = useState("08:00");
  const [newSlotEnd, setNewSlotEnd] = useState("09:00");
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [formData, setFormData] = useState<{
    batch_id: string;
    subject: string;
    day_of_week: DayOfWeek;
    start_time: string;
    end_time: string;
    teacher_id: string;
    room_number: string;
  }>({
    batch_id: "",
    subject: "",
    day_of_week: "Monday",
    start_time: "09:00",
    end_time: "10:30",
    teacher_id: "",
    room_number: "Junior wing",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSyncingWeek, setIsSyncingWeek] = useState(false);

  const canEdit = role === "admin";

  const requestSeqRef = useRef(0);

  const entries = useMemo(() => {
    if (selectedBatchId === "all") return allEntries;
    return allEntries.filter((e) => e.batch_id === selectedBatchId);
  }, [allEntries, selectedBatchId]);

  const activeTeachers = useMemo(
    () => teachers.filter((t) => t.status !== "relieved" && t.is_active !== false),
    [teachers]
  );

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    try {
      const [tRes, bRes, teachRes, instRes] = await Promise.all([
        timetableService.getTimetable(),
        batchesService.getBatches(),
        teachersService.getTeachers(),
        settingsService.getInstituteSettings(),
      ]);

      if (reqId !== requestSeqRef.current) return;
      const firstErr = tRes.error || bRes.error || teachRes.error;
      if (firstErr) {
        setErrorNotice(firstErr);
      }

      const sortedBatches = [...(bRes.data || [])].sort((a, b) =>
        a.name.localeCompare(b.name, "en", { numeric: true })
      );
      const sortedTeachers = [...(teachRes.data || [])].sort((a, b) =>
        a.full_name.localeCompare(b.full_name, "en")
      );

      setAllEntries(tRes.data);
      setBatches(sortedBatches);
      setTeachers(sortedTeachers);

      if (instRes.data) {
        setSundayHoliday(instRes.data.sunday_holiday ?? true);
        if (instRes.data.timetable_slots && instRes.data.timetable_slots.length > 0) {
          setCustomSlots(instRes.data.timetable_slots);
        }
      }

      const firstActiveTeacher = sortedTeachers.find((t) => t.status !== "relieved" && t.is_active !== false);
      if (sortedBatches.length > 0 && !formData.batch_id) {
        setFormData((prev) => ({
          ...prev,
          batch_id: sortedBatches[0].id,
          teacher_id: firstActiveTeacher?.id || "",
        }));
      }
    } catch (err: any) {
      if (reqId !== requestSeqRef.current) return;
      setErrorNotice(err.message || "Failed to load timetable data");
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  // Combine configured custom slots with any ad-hoc slots present in DB entries
  const builderSlots = useMemo(() => {
    const map = new Map<string, TimetableSlotConfig>();
    customSlots.forEach((s) => map.set(`${s.start}-${s.end}`, s));
    entries.forEach((e) => {
      const st = e.start_time.slice(0, 5);
      const en = e.end_time.slice(0, 5);
      const key = `${st}-${en}`;
      if (!map.has(key)) {
        map.set(key, { start: st, end: en, label: `${st} - ${en}` });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.start.localeCompare(b.start));
  }, [customSlots, entries]);

  const handleOpenCreate = (preset?: {
    day?: DayOfWeek;
    start?: string;
    end?: string;
  }) => {
    if (preset?.day === "Sunday" && sundayHoliday) {
      setErrorNotice(
        "Sunday is marked as an Institute Holiday. Disable 'Sunday Holiday' in Timetable Settings to schedule Sunday classes."
      );
      return;
    }
    setEditingId(null);
    setFormData({
      batch_id: selectedBatchId !== "all" ? selectedBatchId : batches[0]?.id || "",
      subject: "",
      day_of_week: preset?.day || "Monday",
      start_time: preset?.start || customSlots[0]?.start || "09:00",
      end_time: preset?.end || customSlots[0]?.end || "10:30",
      teacher_id: activeTeachers[0]?.id || "",
      room_number: "Junior wing",
    });
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleStartEdit = (item: TimetableEntry) => {
    setEditingId(item.id);
    setFormData({
      batch_id: item.batch_id,
      subject: item.subject,
      day_of_week: item.day_of_week as DayOfWeek,
      start_time: item.start_time.slice(0, 5),
      end_time: item.end_time.slice(0, 5),
      teacher_id: item.teacher_id || "",
      room_number: item.room_number || "Junior wing",
    });
    setModalError(null);
    setIsModalOpen(true);
  };

  const liveConflict = useMemo(() => {
    if (formData.day_of_week === "Sunday" && sundayHoliday) {
      return {
        type: "holiday",
        message: "Sunday is currently configured as an official Weekly Holiday in Timetable Settings.",
      };
    }
    if (!formData.day_of_week || !formData.start_time || !formData.end_time) return null;
    if (formData.start_time >= formData.end_time) return null;

    const conflict = timetableService.checkSlotConflict(
      {
        batchId: formData.batch_id,
        teacherId: formData.teacher_id || null,
        room: formData.room_number || null,
        day: formData.day_of_week,
        start: formData.start_time,
        end: formData.end_time,
        excludeId: editingId || undefined,
      },
      allEntries
    );
    return conflict ? { type: conflict.type, message: conflict.message } : null;
  }, [formData, allEntries, editingId, sundayHoliday]);

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.batch_id || !formData.subject.trim() || !formData.start_time || !formData.end_time) {
      setModalError("Please fill in all required fields.");
      return;
    }
    if (formData.start_time >= formData.end_time) {
      setModalError("End time must be after start time (24-hour format).");
      return;
    }
    if (liveConflict) {
      setModalError(liveConflict.message);
      return;
    }

    setIsSubmitting(true);
    setModalError(null);
    setSuccessNotice(null);

    try {
      const payload = {
        batch_id: formData.batch_id,
        subject: formData.subject.trim(),
        day_of_week: formData.day_of_week,
        start_time: formData.start_time,
        end_time: formData.end_time,
        teacher_id: formData.teacher_id || null,
        room_number: formData.room_number || null,
        is_active: true,
      };

      const result = editingId
        ? await timetableService.updateEntry(editingId, payload)
        : await timetableService.createEntry(payload);

      if (result.error) {
        setModalError(result.error);
      } else {
        setSuccessNotice(editingId ? "Timetable slot updated." : "Timetable slot added.");
        setIsModalOpen(false);
        setEditingId(null);
        loadData();
      }
    } catch (err: any) {
      setModalError(err?.message || "Failed to save timetable slot.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    const ok = await confirmAction({
      title: "Remove Timetable Entry",
      message: "Remove this timetable entry?",
      confirmLabel: "Remove",
      variant: "danger",
    });
    if (!ok) return;
    const res = await timetableService.deleteEntry(id);
    if (res.success) {
      setSuccessNotice("Timetable slot removed.");
      loadData();
    } else {
      setErrorNotice(res.error || "Failed to delete entry.");
    }
  };

  const handleAutoSyncWeeklySchedule = async () => {
    const ok = await confirmAction({
      title: "Auto-Sync Weekly Schedule",
      message: "Auto-sync official coaching schedule across Monday–Saturday for active batches and 4 classrooms?",
      confirmLabel: "Auto-Sync Schedule",
      variant: "primary",
    });
    if (!ok) {
      return;
    }
    setIsSyncingWeek(true);
    setErrorNotice(null);
    setSuccessNotice(null);
    try {
      const res = await timetableService.populateCoachingWeeklyTimetable(batches);
      if (res.error) throw new Error(res.error);
      setSuccessNotice(
        `Weekly timetable synced! ${
          res.createdCount > 0 ? `${res.createdCount} new class slots generated.` : "All slots up to date."
        }`
      );
      await loadData();
    } catch (err: any) {
      setErrorNotice(err.message || "Failed to auto-sync weekly timetable");
    } finally {
      setIsSyncingWeek(false);
    }
  };

  const handleAddCustomSlot = () => {
    if (!newSlotStart || !newSlotEnd || newSlotStart >= newSlotEnd) {
      setSettingsError("End time must be after start time for a custom time slot.");
      return;
    }
    setSettingsError(null);
    const fmt = (hhmm: string) => {
      const [h, m] = hhmm.split(":").map(Number);
      const ampm = h >= 12 ? "PM" : "AM";
      const hr12 = h % 12 === 0 ? 12 : h % 12;
      return `${String(hr12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
    };
    const nextSlot: TimetableSlotConfig = {
      start: newSlotStart,
      end: newSlotEnd,
      label: `${fmt(newSlotStart)} - ${fmt(newSlotEnd)}`,
    };
    if (customSlots.some((s) => s.start === nextSlot.start && s.end === nextSlot.end)) {
      setSettingsError("This time slot already exists.");
      return;
    }
    setCustomSlots((prev) =>
      [...prev, nextSlot].sort((a, b) => a.start.localeCompare(b.start))
    );
  };

  const handleSaveTimetableSettings = async () => {
    if (customSlots.length === 0) {
      setSettingsError("Keep at least one time slot configured for the timetable grid.");
      return;
    }
    setIsSavingSettings(true);
    setSettingsError(null);
    try {
      const res = await settingsService.updateInstituteSettings({
        sunday_holiday: sundayHoliday,
        timetable_slots: customSlots,
      });
      if (res.error) {
        setSettingsError(res.error);
      } else {
        setSuccessNotice("Timetable settings (Sunday holiday & custom time slots) saved.");
        setIsSettingsOpen(false);
      }
    } catch (err: any) {
      setSettingsError(err?.message || "Failed to save timetable settings.");
    } finally {
      setIsSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="welcome-row">
        <div>
          <div className="eyebrow">ACADEMIC SCHEDULE &amp; TIMETABLE BUILDER</div>
          <h1>Institute Timetable</h1>
          <p>
            Weekly class schedules with Sunday holiday mode, interactive custom slot grid builder, and conflict detection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Batch Filter */}
          <div className="w-48">
            <Select
              options={[
                { value: "all", label: "All Batches" },
                ...batches.map((b) => ({ value: b.id, label: b.name })),
              ]}
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
            />
          </div>

          {/* View Mode Toggle */}
          <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode("builder")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                viewMode === "builder" ? "bg-white dark:bg-[#111c2e] text-[#102f50] dark:text-slate-100 shadow-sm" : "text-slate-600 dark:text-slate-300"
              }`}
            >
              <LayoutGrid size={13} />
              Grid Builder
            </button>
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                viewMode === "cards" ? "bg-white dark:bg-[#111c2e] text-[#102f50] dark:text-slate-100 shadow-sm" : "text-slate-600 dark:text-slate-300"
              }`}
            >
              <CalendarDays size={13} />
              Day Cards
            </button>
          </div>

          {canEdit && (
            <>
              <Button
                variant="outline"
                size="sm"
                icon={<Settings size={14} />}
                onClick={() => setIsSettingsOpen(true)}
              >
                Timetable Settings
              </Button>

              <Button
                variant="secondary"
                size="sm"
                icon={<Zap size={14} className="text-amber-400" />}
                isLoading={isSyncingWeek}
                onClick={handleAutoSyncWeeklySchedule}
                className="bg-[#102f50] text-white hover:bg-[#16466f]"
              >
                Auto-Sync Mon–Sat
              </Button>

              <Button
                variant="primary"
                size="sm"
                icon={<Plus size={15} />}
                onClick={() => handleOpenCreate()}
              >
                Add Class Slot
              </Button>
            </>
          )}
        </div>
      </div>

      {sundayHoliday && (
        <div className="bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-xl px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Palmtree size={15} className="text-amber-700 dark:text-amber-400 shrink-0" />
            <span>
              <strong>Sunday Weekly Holiday Active:</strong> Classes run Monday through Saturday. Sunday is marked off.
            </span>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="text-xs font-bold text-[#16466f] dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Configure →
            </button>
          )}
        </div>
      )}

      {errorNotice && (
        <AlertNotice type="error" message={errorNotice} onDismiss={() => setErrorNotice(null)} />
      )}

      {successNotice && (
        <AlertNotice type="success" message={successNotice} onDismiss={() => setSuccessNotice(null)} />
      )}

      {loading ? (
        <LoadingSpinner label="Loading weekly schedules..." size="lg" />
      ) : viewMode === "builder" ? (
        /* Interactive Custom Timetable Grid Builder */
        <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50/80 dark:bg-[#0f1a2c] border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-['Manrope']">
                Custom Timetable Maker Grid
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {canEdit
                  ? "Click '+ Add' inside any day/time cell to schedule directly, or click any existing slot to edit."
                  : "Weekly slot-by-slot schedule across active batches."}
              </p>
            </div>
            {canEdit && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsSettingsOpen(true)}
                icon={<Clock size={13} />}
              >
                Customize Time Slots ({customSlots.length})
              </Button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[980px] tabular-nums">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#0f1a2c] border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  <th className="py-3 px-3 w-36 border-r border-slate-200 dark:border-slate-800">Time Slot</th>
                  {DAYS_OF_WEEK.map((day) => {
                    const isSunHoliday = day === "Sunday" && sundayHoliday;
                    return (
                      <th
                        key={day}
                        className={`py-3 px-3 border-r last:border-r-0 border-slate-200 dark:border-slate-800 text-center ${
                          isSunHoliday ? "bg-amber-50/80 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300" : ""
                        }`}
                      >
                        <div>{day}</div>
                        {isSunHoliday && (
                          <span className="inline-block mt-0.5 px-2 py-0.5 rounded-md text-[9px] font-bold bg-amber-200/70 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200">
                            HOLIDAY
                          </span>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {builderSlots.map((slot) => (
                  <tr key={`${slot.start}-${slot.end}`} className="align-top">
                    <td className="p-3 bg-slate-50/60 dark:bg-[#0f1a2c] border-r border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap tabular-nums">
                      <div>{slot.start} – {slot.end}</div>
                      <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                        {slot.label}
                      </div>
                    </td>

                    {DAYS_OF_WEEK.map((day) => {
                      const isSunHoliday = day === "Sunday" && sundayHoliday;
                      if (isSunHoliday) {
                        return (
                          <td
                            key={day}
                            className="p-2.5 border-r last:border-r-0 border-slate-200 dark:border-slate-800 bg-amber-50/40 dark:bg-amber-950/20 text-center align-middle"
                          >
                            <span className="text-[10px] font-semibold text-amber-700/80 dark:text-amber-300/80">
                              Weekly Off
                            </span>
                          </td>
                        );
                      }

                      const cellEntries = entries.filter(
                        (e) =>
                          e.day_of_week.toLowerCase() === day.toLowerCase() &&
                          e.start_time.slice(0, 5) === slot.start &&
                          e.end_time.slice(0, 5) === slot.end
                      );

                      return (
                        <td
                          key={day}
                          className="p-2 border-r last:border-r-0 border-slate-200 dark:border-slate-800 min-w-[130px] space-y-1.5 bg-white dark:bg-[#111c2e]"
                        >
                          {cellEntries.map((item) => (
                            <div
                              key={item.id}
                              onClick={() => canEdit && handleStartEdit(item)}
                              className={`p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-[#0f1a2c] hover:border-[#16466f] dark:hover:border-blue-500 transition space-y-0.5 ${
                                canEdit ? "cursor-pointer" : ""
                              }`}
                            >
                              <div className="flex items-start justify-between gap-1">
                                <span className="font-bold text-[#102f50] dark:text-slate-100 text-[11px] leading-tight">
                                  {item.subject}
                                </span>
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      handleDeleteEntry(item.id);
                                    }}
                                    className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-0.5 cursor-pointer"
                                    title="Remove slot"
                                  >
                                    <Trash2 size={11} />
                                  </button>
                                )}
                              </div>
                              <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                                {item.batch_name}
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                {item.teacher_name || "Faculty"} • {item.room_number}
                              </div>
                            </div>
                          ))}

                          {canEdit && (
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenCreate({
                                  day,
                                  start: slot.start,
                                  end: slot.end,
                                })
                              }
                              className="w-full py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-[#16466f] dark:hover:border-blue-500 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-[11px] font-semibold text-slate-400 hover:text-[#16466f] dark:hover:text-blue-400 transition flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Plus size={12} /> Add
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Day Cards View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7 gap-4">
          {DAYS_OF_WEEK.map((day) => {
            const isSunHoliday = day === "Sunday" && sundayHoliday;
            const dayEntries = entries
              .filter((e) => e.day_of_week.toLowerCase() === day.toLowerCase())
              .sort((a, b) => a.start_time.localeCompare(b.start_time));

            return (
              <div
                key={day}
                className={`rounded-xl border shadow-sm flex flex-col h-full min-h-[380px] ${
                  isSunHoliday
                    ? "bg-amber-50/60 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70"
                    : "bg-white dark:bg-[#111c2e] border-slate-200 dark:border-slate-800"
                }`}
              >
                <div
                  className={`p-3 border-b rounded-t-xl flex items-center justify-between ${
                    isSunHoliday
                      ? "bg-amber-100/70 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70"
                      : "bg-slate-50 dark:bg-[#0f1a2c] border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <span
                    className={`font-bold text-xs uppercase tracking-wider ${
                      isSunHoliday ? "text-amber-900 dark:text-amber-200" : "text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    {day}
                  </span>
                  {isSunHoliday ? (
                    <Badge variant="amber" size="sm">
                      Holiday
                    </Badge>
                  ) : (
                    <Badge variant={dayEntries.length > 0 ? "blue" : "neutral"} size="sm">
                      {dayEntries.length} {dayEntries.length === 1 ? "Class" : "Classes"}
                    </Badge>
                  )}
                </div>

                <div className="p-2.5 flex-1 space-y-2.5 overflow-y-auto max-h-[600px]">
                  {isSunHoliday ? (
                    <div className="h-60 flex flex-col items-center justify-center text-center px-3 space-y-2">
                      <div className="w-11 h-11 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                        <Palmtree size={20} />
                      </div>
                      <div className="text-xs font-bold text-amber-900 dark:text-amber-200">Sunday Holiday</div>
                      <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 leading-relaxed">
                        Weekly institute holiday. Toggle off in Timetable Settings if extra classes are scheduled.
                      </p>
                    </div>
                  ) : dayEntries.length === 0 ? (
                    <div className="h-32 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                      <span>No classes scheduled</span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => handleOpenCreate({ day })}
                          className="text-[11px] font-bold text-[#16466f] dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          + Schedule on {day}
                        </button>
                      )}
                    </div>
                  ) : (
                    dayEntries.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] hover:border-[#16466f]/40 dark:hover:border-blue-500/50 transition shadow-sm hover:shadow"
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-bold text-[#16466f] dark:text-blue-400 flex items-center gap-1 tabular-nums">
                            <Clock size={12} />
                            {item.start_time.slice(0, 5)} - {item.end_time.slice(0, 5)}
                          </span>
                          {canEdit && (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleStartEdit(item)}
                                className="p-1 text-slate-400 hover:text-[#16466f] dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition cursor-pointer"
                                title="Edit Slot"
                              >
                                <Edit2 size={12} />
                              </button>
                              <button
                                onClick={() => handleDeleteEntry(item.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded transition cursor-pointer"
                                title="Delete Slot"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          )}
                        </div>

                        <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                          {item.subject}
                        </h4>

                        <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <div className="flex items-center gap-1.5 truncate">
                            <BookOpen size={12} className="text-slate-400 shrink-0" />
                            <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                              {item.batch_name || "Assigned Batch"}
                            </span>
                          </div>
                          {item.teacher_name && (
                            <div className="flex items-center gap-1.5 truncate">
                              <User size={12} className="text-slate-400 shrink-0" />
                              <span className="truncate">{item.teacher_name}</span>
                            </div>
                          )}
                          {item.room_number && (
                            <div className="flex items-center gap-1.5">
                              <MapPin size={12} className="text-slate-400 shrink-0" />
                              <span>{item.room_number}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Timetable Settings (Sunday Holiday & Custom Time Slots) */}
      <Modal
        isOpen={isSettingsOpen}
        onClose={() => {
          setIsSettingsOpen(false);
          setSettingsError(null);
        }}
        title="Timetable Settings & Custom Slots"
        subtitle="SCHEDULE CONFIGURATION"
        maxWidth="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsSettingsOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              isLoading={isSavingSettings}
              onClick={handleSaveTimetableSettings}
            >
              Save Timetable Settings
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {settingsError && (
            <AlertNotice type="error" message={settingsError} onDismiss={() => setSettingsError(null)} />
          )}
          {/* Sunday Holiday Toggle */}
          <label className="flex items-center justify-between gap-4 p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 cursor-pointer">
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Palmtree size={15} className="text-amber-700 dark:text-amber-400" />
                Sunday Weekly Holiday
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                Mark Sunday as an official institute holiday across both Timetable Grid Builder and Day Cards.
              </p>
            </div>
            <input
              type="checkbox"
              checked={sundayHoliday}
              onChange={(e) => setSundayHoliday(e.target.checked)}
              className="w-5 h-5 rounded text-[#16466f] cursor-pointer"
            />
          </label>

          {/* Custom Time Slots Builder */}
          <FormSection
            title="Custom Timetable Grid Rows (Time Slots)"
            description="Add or remove the standard coaching class time blocks shown in the Custom Timetable Maker Grid."
          >
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {customSlots.map((slot, idx) => (
                <div
                  key={`${slot.start}-${slot.end}-${idx}`}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-white dark:bg-[#0f1a2c] border border-slate-200 dark:border-slate-700 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {slot.start} – {slot.end}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 ml-2 text-[11px]">({slot.label})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCustomSlots((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded cursor-pointer"
                    title="Remove time slot"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 items-end pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <Input
                label="Start (24h)"
                type="time"
                value={newSlotStart}
                onChange={(e) => setNewSlotStart(e.target.value)}
              />
              <Input
                label="End (24h)"
                type="time"
                value={newSlotEnd}
                onChange={(e) => setNewSlotEnd(e.target.value)}
              />
              <Button type="button" variant="outline" onClick={handleAddCustomSlot} icon={<Plus size={14} />}>
                Add Slot
              </Button>
            </div>
          </FormSection>
        </div>
      </Modal>

      {/* Schedule / Edit Slot Modal */}
      {isModalOpen && (
        <Modal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setEditingId(null);
            setModalError(null);
          }}
          title={editingId ? "Edit Class Slot" : "Schedule Class Slot"}
          maxWidth="lg"
          footer={
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setIsModalOpen(false);
                  setEditingId(null);
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="timetable-slot-form"
                variant="primary"
                isLoading={isSubmitting}
                disabled={
                  Boolean(liveConflict) || !formData.subject.trim() || formData.start_time >= formData.end_time
                }
              >
                {editingId ? "Save Changes" : "Confirm & Schedule"}
              </Button>
            </div>
          }
        >
          <form id="timetable-slot-form" onSubmit={handleSaveEntry} className="space-y-4">
            {modalError && (
              <AlertNotice type="error" message={modalError} onDismiss={() => setModalError(null)} />
            )}

            <FormSection stepNumber={1} title="Class & Classroom">
              <Select
                label="Select Batch"
                required
                options={batches.map((b) => ({ value: b.id, label: `${b.name} (${b.course_name})` }))}
                value={formData.batch_id}
                onChange={(e) => setFormData({ ...formData, batch_id: e.target.value })}
              />

              <Input
                label="Subject / Topic"
                required
                placeholder="e.g. Physics - Electrostatics"
                value={formData.subject}
                onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Select
                  label="Day of Week"
                  required
                  options={DAYS_OF_WEEK.filter((d) => !(sundayHoliday && d === "Sunday")).map((d) => ({
                    value: d,
                    label: d,
                  }))}
                  value={formData.day_of_week}
                  onChange={(e) => setFormData({ ...formData, day_of_week: e.target.value as DayOfWeek })}
                />

                <Select
                  label="Physical Classroom"
                  required
                  options={COACHING_CLASSROOMS.map((c) => ({ value: c, label: c }))}
                  value={formData.room_number}
                  onChange={(e) => setFormData({ ...formData, room_number: e.target.value })}
                />
              </div>
            </FormSection>

            <FormSection stepNumber={2} title="Timing & Faculty Assignment">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200 block">
                  Quick Time Slots:
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {customSlots.map((p) => (
                    <button
                      key={`${p.start}-${p.end}`}
                      type="button"
                      onClick={() => setFormData({ ...formData, start_time: p.start, end_time: p.end })}
                      className={`px-2.5 py-1 text-[11px] rounded-lg border transition font-medium cursor-pointer ${
                        formData.start_time === p.start && formData.end_time === p.end
                          ? "bg-[#16466f] dark:bg-blue-600 text-white border-[#16466f] dark:border-blue-600"
                          : "bg-white dark:bg-[#0f1a2c] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Start Time (24h)"
                  type="time"
                  required
                  value={formData.start_time}
                  onChange={(e) => setFormData({ ...formData, start_time: e.target.value })}
                />
                <Input
                  label="End Time (24h)"
                  type="time"
                  required
                  value={formData.end_time}
                  onChange={(e) => setFormData({ ...formData, end_time: e.target.value })}
                />
              </div>

              <Select
                label="Assigned Faculty"
                options={[
                  { value: "", label: "No faculty assigned" },
                  ...teachers
                    .filter(
                      (t) =>
                        (t.status !== "relieved" && t.is_active !== false) ||
                        t.id === formData.teacher_id
                    )
                    .map((t) => ({
                      value: t.id,
                      label:
                        t.status === "relieved" || t.is_active === false
                          ? `${t.full_name} (${t.subject}) [Relieved]`
                          : `${t.full_name} (${t.subject})`,
                    })),
                ]}
                value={formData.teacher_id}
                onChange={(e) => setFormData({ ...formData, teacher_id: e.target.value })}
              />

              {liveConflict ? (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                  <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <span>
                    <b>Schedule Conflict Detected:</b> {liveConflict.message}
                  </span>
                </div>
              ) : (
                <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Slot is available with no faculty or room overlaps on {formData.day_of_week}.</span>
                </div>
              )}
            </FormSection>
          </form>
        </Modal>
      )}
    </div>
  );
};
