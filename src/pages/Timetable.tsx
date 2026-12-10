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
  Input,
  Select,
  Badge,
  LoadingSpinner,
  AlertNotice,
  Modal,
} from "../components/common";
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
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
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

  const canEdit = role === "owner" || role === "admin";

  const requestSeqRef = useRef(0);

  useEffect(() => {
    loadData();
  }, [selectedBatchId]);

  const loadData = async () => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    try {
      const [tRes, bRes, teachRes, instRes] = await Promise.all([
        timetableService.getTimetable(selectedBatchId === "all" ? undefined : selectedBatchId),
        batchesService.getBatches(),
        teachersService.getTeachers(),
        settingsService.getInstituteSettings(),
      ]);

      if (reqId !== requestSeqRef.current) return;
      const sortedBatches = [...(bRes.data || [])].sort((a, b) =>
        a.name.localeCompare(b.name, "en", { numeric: true })
      );
      const sortedTeachers = [...(teachRes.data || [])].sort((a, b) =>
        a.full_name.localeCompare(b.full_name, "en")
      );

      setEntries(tRes.data);
      setBatches(sortedBatches);
      setTeachers(sortedTeachers);

      if (instRes.data) {
        setSundayHoliday(instRes.data.sunday_holiday ?? true);
        if (instRes.data.timetable_slots && instRes.data.timetable_slots.length > 0) {
          setCustomSlots(instRes.data.timetable_slots);
        }
      }

      if (sortedBatches.length > 0 && !formData.batch_id) {
        setFormData((prev) => ({
          ...prev,
          batch_id: sortedBatches[0].id,
          teacher_id: sortedTeachers[0]?.id || "",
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
      teacher_id: teachers[0]?.id || "",
      room_number: "Junior wing",
    });
    setErrorNotice(null);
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
    setErrorNotice(null);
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
    const curStart = formData.start_time.length === 5 ? `${formData.start_time}:00` : formData.start_time;
    const curEnd = formData.end_time.length === 5 ? `${formData.end_time}:00` : formData.end_time;

    for (const item of entries) {
      if (editingId && item.id === editingId) continue;
      if (item.day_of_week !== formData.day_of_week) continue;

      const isOverlap = curStart < item.end_time && curEnd > item.start_time;
      if (isOverlap) {
        if (formData.teacher_id && item.teacher_id === formData.teacher_id) {
          return {
            type: "faculty",
            message: `Faculty Conflict: ${item.teacher_name} is already teaching "${item.batch_name}" on ${item.day_of_week} (${item.start_time.slice(0, 5)}–${item.end_time.slice(0, 5)}).`,
          };
        }
        if (
          formData.room_number &&
          item.room_number &&
          formData.room_number.toLowerCase().trim() === item.room_number.toLowerCase().trim()
        ) {
          return {
            type: "room",
            message: `Room Conflict: ${item.room_number} is occupied by "${item.batch_name}" on ${item.day_of_week} (${item.start_time.slice(0, 5)}–${item.end_time.slice(0, 5)}).`,
          };
        }
      }
    }
    return null;
  }, [formData, entries, editingId, sundayHoliday]);

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.batch_id || !formData.subject || !formData.start_time || !formData.end_time) {
      setErrorNotice("Please fill in all required fields.");
      return;
    }
    if (formData.start_time >= formData.end_time) {
      setErrorNotice("End time must be after start time (24-hour format).");
      return;
    }
    if (liveConflict) {
      setErrorNotice(liveConflict.message);
      return;
    }

    setIsSubmitting(true);
    setErrorNotice(null);
    setSuccessNotice(null);

    try {
      const payload = {
        batch_id: formData.batch_id,
        subject: formData.subject,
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
        setErrorNotice(result.error);
      } else {
        setSuccessNotice(editingId ? "Timetable slot updated." : "Timetable slot added.");
        setIsModalOpen(false);
        setEditingId(null);
        loadData();
      }
    } catch (err: any) {
      setErrorNotice(err?.message || "Failed to save timetable slot.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    if (!window.confirm("Remove this timetable entry?")) return;
    const res = await timetableService.deleteEntry(id);
    if (res.success) {
      setSuccessNotice("Timetable slot removed.");
      loadData();
    } else {
      setErrorNotice(res.error || "Failed to delete entry.");
    }
  };

  const handleAutoSyncWeeklySchedule = async () => {
    if (
      !window.confirm(
        "Auto-sync official coaching schedule across Monday–Saturday for active batches and 4 classrooms?"
      )
    ) {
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
      setErrorNotice("End time must be after start time for a custom time slot.");
      return;
    }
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
    if (customSlots.some((s) => s.start === nextSlot.start && s.end === nextSlot.end)) return;
    setCustomSlots((prev) =>
      [...prev, nextSlot].sort((a, b) => a.start.localeCompare(b.start))
    );
  };

  const handleSaveTimetableSettings = async () => {
    setIsSavingSettings(true);
    setErrorNotice(null);
    try {
      const res = await settingsService.updateInstituteSettings({
        sunday_holiday: sundayHoliday,
        timetable_slots: customSlots,
      });
      if (res.error) {
        setErrorNotice(res.error);
      } else {
        setSuccessNotice("Timetable settings (Sunday holiday & custom time slots) saved.");
        setIsSettingsOpen(false);
      }
    } catch (err: any) {
      setErrorNotice(err?.message || "Failed to save timetable settings.");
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
          <div className="flex rounded-lg bg-slate-100 p-1 border border-slate-200 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode("builder")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md transition cursor-pointer ${
                viewMode === "builder" ? "bg-white text-[#102f50] shadow-sm" : "text-slate-600"
              }`}
            >
              <LayoutGrid size={13} />
              Grid Builder
            </button>
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md transition cursor-pointer ${
                viewMode === "cards" ? "bg-white text-[#102f50] shadow-sm" : "text-slate-600"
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
        <div className="bg-amber-50/90 border border-amber-200 rounded-xl px-4 py-2.5 text-xs text-amber-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Palmtree size={15} className="text-amber-700 shrink-0" />
            <span>
              <strong>Sunday Weekly Holiday Active:</strong> Classes run Monday through Saturday. Sunday is marked off.
            </span>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="text-xs font-bold text-[#16466f] hover:underline whitespace-nowrap cursor-pointer"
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
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 font-display">
                Custom Timetable Maker Grid
              </h3>
              <p className="text-xs text-slate-500">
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
            <table className="w-full text-left border-collapse text-xs min-w-[980px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <th className="py-3 px-3 w-36 border-r border-slate-200">Time Slot</th>
                  {DAYS_OF_WEEK.map((day) => {
                    const isSunHoliday = day === "Sunday" && sundayHoliday;
                    return (
                      <th
                        key={day}
                        className={`py-3 px-3 border-r last:border-r-0 border-slate-200 text-center ${
                          isSunHoliday ? "bg-amber-50/80 text-amber-800" : ""
                        }`}
                      >
                        <div>{day}</div>
                        {isSunHoliday && (
                          <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-200/70 text-amber-900">
                            HOLIDAY
                          </span>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {builderSlots.map((slot) => (
                  <tr key={`${slot.start}-${slot.end}`} className="align-top">
                    <td className="p-3 bg-slate-50/60 border-r border-slate-200 font-semibold text-slate-700 whitespace-nowrap tabular-nums">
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
                            className="p-2.5 border-r last:border-r-0 border-slate-200 bg-amber-50/40 text-center align-middle"
                          >
                            <span className="text-[10px] font-semibold text-amber-700/80">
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
                          className="p-2 border-r last:border-r-0 border-slate-200 min-w-[130px] space-y-1.5 bg-white"
                        >
                          {cellEntries.map((item) => (
                            <div
                              key={item.id}
                              onClick={() => canEdit && handleStartEdit(item)}
                              className={`p-2 rounded-lg border border-slate-200 bg-slate-50/80 hover:border-[#16466f] transition space-y-0.5 ${
                                canEdit ? "cursor-pointer" : ""
                              }`}
                            >
                              <div className="flex items-start justify-between gap-1">
                                <span className="font-bold text-[#102f50] text-[11px] leading-tight">
                                  {item.subject}
                                </span>
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      handleDeleteEntry(item.id);
                                    }}
                                    className="text-slate-400 hover:text-rose-600 p-0.5"
                                    title="Remove slot"
                                  >
                                    <Trash2 size={11} />
                                  </button>
                                )}
                              </div>
                              <div className="text-[10px] font-semibold text-slate-600 truncate">
                                {item.batch_name}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">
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
                              className="w-full py-1.5 rounded-lg border border-dashed border-slate-300 hover:border-[#16466f] hover:bg-slate-50 text-[11px] font-semibold text-slate-400 hover:text-[#16466f] transition flex items-center justify-center gap-1 cursor-pointer"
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
                    ? "bg-amber-50/60 border-amber-200"
                    : "bg-white border-slate-200"
                }`}
              >
                <div
                  className={`p-3 border-b rounded-t-xl flex items-center justify-between ${
                    isSunHoliday
                      ? "bg-amber-100/70 border-amber-200"
                      : "bg-slate-50 border-slate-200"
                  }`}
                >
                  <span
                    className={`font-bold text-xs uppercase tracking-wider ${
                      isSunHoliday ? "text-amber-900" : "text-slate-700"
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
                      <div className="w-11 h-11 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center">
                        <Palmtree size={20} />
                      </div>
                      <div className="text-xs font-bold text-amber-900">Sunday Holiday</div>
                      <p className="text-[11px] text-amber-800/80 leading-relaxed">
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
                          className="text-[11px] font-bold text-[#16466f] hover:underline cursor-pointer"
                        >
                          + Schedule on {day}
                        </button>
                      )}
                    </div>
                  ) : (
                    dayEntries.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-lg border border-slate-200/90 bg-white hover:border-[#16466f]/40 transition shadow-sm hover:shadow"
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-bold text-[#16466f] flex items-center gap-1 tabular-nums">
                            <Clock size={12} />
                            {item.start_time.slice(0, 5)} - {item.end_time.slice(0, 5)}
                          </span>
                          {canEdit && (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleStartEdit(item)}
                                className="p-1 text-slate-400 hover:text-[#16466f] hover:bg-slate-100 rounded transition"
                                title="Edit Slot"
                              >
                                <Edit2 size={12} />
                              </button>
                              <button
                                onClick={() => handleDeleteEntry(item.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                                title="Delete Slot"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          )}
                        </div>

                        <h4 className="text-xs font-bold text-slate-900 leading-snug">
                          {item.subject}
                        </h4>

                        <div className="mt-2 pt-2 border-t border-slate-100 space-y-1 text-[11px] text-slate-500">
                          <div className="flex items-center gap-1.5 truncate">
                            <BookOpen size={12} className="text-slate-400 shrink-0" />
                            <span className="truncate font-medium text-slate-700">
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
        onClose={() => setIsSettingsOpen(false)}
        title="Timetable Settings & Custom Slots"
        subtitle="SCHEDULE CONFIGURATION"
        maxWidth="lg"
      >
        <div className="space-y-5">
          {/* Sunday Holiday Toggle */}
          <label className="flex items-center justify-between gap-4 p-4 rounded-xl bg-amber-50/70 border border-amber-200 cursor-pointer">
            <div>
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Palmtree size={15} className="text-amber-700" />
                Sunday Weekly Holiday
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5">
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
          <div className="space-y-3">
            <div>
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Custom Timetable Grid Rows (Time Slots)
              </h4>
              <p className="text-[11px] text-slate-500">
                Add or remove the standard coaching class time blocks shown in the Custom Timetable Maker Grid.
              </p>
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {customSlots.map((slot, idx) => (
                <div
                  key={`${slot.start}-${slot.end}-${idx}`}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {slot.start} – {slot.end}
                    </span>
                    <span className="text-slate-500 ml-2 text-[11px]">({slot.label})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCustomSlots((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="p-1 text-slate-400 hover:text-rose-600 rounded"
                    title="Remove time slot"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 items-end pt-2 border-t border-slate-100">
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
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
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
        </div>
      </Modal>

      {/* Schedule / Edit Slot Modal */}
      {isModalOpen && (
        <Modal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setEditingId(null);
          }}
          title={editingId ? "Edit Class Slot" : "Schedule Class Slot"}
        >
          <form onSubmit={handleSaveEntry} className="space-y-4">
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

            <div className="grid grid-cols-2 gap-3">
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

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Quick Time Slots:
              </label>
              <div className="flex flex-wrap gap-1.5">
                {customSlots.map((p) => (
                  <button
                    key={`${p.start}-${p.end}`}
                    type="button"
                    onClick={() => setFormData({ ...formData, start_time: p.start, end_time: p.end })}
                    className={`px-2.5 py-1 text-[11px] rounded-md border transition font-medium cursor-pointer ${
                      formData.start_time === p.start && formData.end_time === p.end
                        ? "bg-[#16466f] text-white border-[#16466f]"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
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
                ...teachers.map((t) => ({ value: t.id, label: `${t.full_name} (${t.subject})` })),
              ]}
              value={formData.teacher_id}
              onChange={(e) => setFormData({ ...formData, teacher_id: e.target.value })}
            />

            {liveConflict ? (
              <div className="p-3 bg-rose-50 rounded-lg border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-600" />
                <span>
                  <b>Schedule Conflict Detected:</b> {liveConflict.message}
                </span>
              </div>
            ) : (
              <div className="p-2.5 bg-emerald-50 rounded-lg border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                <span>Slot is available with no faculty or room overlaps on {formData.day_of_week}.</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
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
                variant="primary"
                isLoading={isSubmitting}
                disabled={
                  Boolean(liveConflict) || !formData.subject.trim() || formData.start_time >= formData.end_time
                }
              >
                {editingId ? "Save Changes" : "Confirm & Schedule"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
