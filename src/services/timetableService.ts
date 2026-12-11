import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { requireInstituteId } from "../utils/tenantContext";
import type { TimetableEntry } from "../types";

export const COACHING_CLASSROOMS = ["Junior wing", "Senior wing", "Office-IN", "Office-OUT"] as const;

export const timetableService = {
  async getTimetables(batchId?: string): Promise<{ data: TimetableEntry[]; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { data: [] };

    try {
      let query = supabase
        .from("timetables")
        .select(`
          id, institute_id, batch_id, teacher_id, subject,
          day_of_week, start_time, end_time, room_number, is_active, created_at,
          batches ( name ),
          teachers ( full_name )
        `)
        .eq("is_active", true)
        .order("start_time");

      if (batchId) {
        query = query.eq("batch_id", batchId);
      }

      const { data, error } = await query;
      if (error) throw error;

      const entries: TimetableEntry[] = (data || []).map((row: any) => ({
        id: row.id,
        institute_id: row.institute_id,
        batch_id: row.batch_id,
        batch_name: row.batches?.name || "Assigned Batch",
        teacher_id: row.teacher_id,
        teacher_name: row.teachers?.full_name || "Assigned Faculty",
        subject: row.subject,
        day_of_week: row.day_of_week,
        start_time: row.start_time,
        end_time: row.end_time,
        room_number: row.room_number || "Classroom",
        is_active: row.is_active,
        created_at: row.created_at,
      }));

      return { data: entries };
    } catch (err: any) {
      return { data: [], error: err.message || "Failed to load timetables" };
    }
  },

  async createTimetableEntry(
    entry: Omit<TimetableEntry, "id" | "created_at" | "institute_id">
  ): Promise<{ data: TimetableEntry | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { data: null, error: "Database not configured" };

    if (!entry.batch_id || !entry.subject?.trim()) {
      return { data: null, error: "Batch and subject are required." };
    }
    if (!entry.start_time || !entry.end_time || entry.start_time.slice(0, 5) >= entry.end_time.slice(0, 5)) {
      return { data: null, error: "End time must be after start time." };
    }

    try {
      const instId = await requireInstituteId(supabase);

      const { data, error } = await supabase
        .from("timetables")
        .insert({
          institute_id: instId,
          batch_id: entry.batch_id,
          teacher_id: entry.teacher_id || null,
          subject: entry.subject.trim(),
          day_of_week: entry.day_of_week,
          start_time: entry.start_time,
          end_time: entry.end_time,
          room_number: entry.room_number?.trim() || null,
          is_active: true,
        })
        .select("*, batches(name), teachers(full_name)")
        .single();

      if (error) throw error;

      return {
        data: {
          id: data.id,
          institute_id: data.institute_id,
          batch_id: data.batch_id,
          batch_name: data.batches?.name || "Assigned Batch",
          teacher_id: data.teacher_id,
          teacher_name: data.teachers?.full_name || "Faculty",
          subject: data.subject,
          day_of_week: data.day_of_week,
          start_time: data.start_time,
          end_time: data.end_time,
          room_number: data.room_number || "Classroom",
          is_active: data.is_active,
          created_at: data.created_at,
        },
      };
    } catch (err: any) {
      return { data: null, error: err.message || "Failed to schedule class session" };
    }
  },

  async updateTimetableEntry(
    id: string,
    entry: Partial<Omit<TimetableEntry, "id" | "created_at" | "institute_id">>
  ): Promise<{ data: TimetableEntry | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { data: null, error: "Database not configured" };

    if (
      entry.start_time !== undefined &&
      entry.end_time !== undefined &&
      entry.start_time.slice(0, 5) >= entry.end_time.slice(0, 5)
    ) {
      return { data: null, error: "End time must be after start time." };
    }

    try {
      const payload: Record<string, any> = {};
      if (entry.batch_id !== undefined) payload.batch_id = entry.batch_id;
      if (entry.subject !== undefined) payload.subject = entry.subject.trim();
      if (entry.day_of_week !== undefined) payload.day_of_week = entry.day_of_week;
      if (entry.start_time !== undefined) payload.start_time = entry.start_time;
      if (entry.end_time !== undefined) payload.end_time = entry.end_time;
      if (entry.teacher_id !== undefined) payload.teacher_id = entry.teacher_id || null;
      if (entry.room_number !== undefined) payload.room_number = entry.room_number?.trim() || null;
      if (entry.is_active !== undefined) payload.is_active = entry.is_active;

      const { data, error } = await supabase
        .from("timetables")
        .update(payload)
        .eq("id", id)
        .select("*, batches(name), teachers(full_name)")
        .single();

      if (error) throw error;

      return {
        data: {
          id: data.id,
          institute_id: data.institute_id,
          batch_id: data.batch_id,
          batch_name: data.batches?.name || "Assigned Batch",
          teacher_id: data.teacher_id,
          teacher_name: data.teachers?.full_name || "Faculty",
          subject: data.subject,
          day_of_week: data.day_of_week,
          start_time: data.start_time,
          end_time: data.end_time,
          room_number: data.room_number || "Classroom",
          is_active: data.is_active,
          created_at: data.created_at,
        },
      };
    } catch (err: any) {
      return { data: null, error: err.message || "Failed to update timetable entry" };
    }
  },

  async deleteTimetableEntry(id: string): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { success: false };

    try {
      const { error } = await supabase.from("timetables").delete().eq("id", id);
      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to remove timetable entry" };
    }
  },

  async getTimetable(batchId?: string): Promise<{ data: TimetableEntry[]; error?: string }> {
    return this.getTimetables(batchId);
  },

  async createEntry(
    entry: Omit<TimetableEntry, "id" | "created_at" | "institute_id">
  ): Promise<{ data: TimetableEntry | null; error?: string }> {
    return this.createTimetableEntry(entry);
  },

  async updateEntry(
    id: string,
    entry: Partial<Omit<TimetableEntry, "id" | "created_at" | "institute_id">>
  ): Promise<{ data: TimetableEntry | null; error?: string }> {
    return this.updateTimetableEntry(id, entry);
  },

  async deleteEntry(id: string): Promise<{ success: boolean; error?: string }> {
    return this.deleteTimetableEntry(id);
  },

  /**
   * Check if a proposed slot clashes with another lecture in the same physical room
   */
  checkRoomClash(
    slot: { room: string; day: string; start: string; end: string; excludeId?: string },
    existingList: TimetableEntry[]
  ): { hasClash: boolean; conflictingEntry?: TimetableEntry } {
    const sRoom = slot.room.trim().toLowerCase();
    if (!sRoom) return { hasClash: false };
    const sDay = slot.day.trim().toLowerCase();
    const sStart = slot.start.slice(0, 5);
    const sEnd = slot.end.slice(0, 5);

    for (const item of existingList) {
      if (slot.excludeId && item.id === slot.excludeId) continue;
      if (item.day_of_week.trim().toLowerCase() !== sDay) continue;
      if (!item.room_number || item.room_number.trim().toLowerCase() !== sRoom) continue;

      const itemStart = item.start_time.slice(0, 5);
      const itemEnd = item.end_time.slice(0, 5);

      if (sStart < itemEnd && itemStart < sEnd) {
        return { hasClash: true, conflictingEntry: item };
      }
    }
    return { hasClash: false };
  },

  /**
   * Check if a proposed slot clashes with the same teacher or same batch at overlapping times
   */
  checkSlotConflict(
    slot: {
      batchId: string;
      teacherId?: string | null;
      room?: string | null;
      day: string;
      start: string;
      end: string;
      excludeId?: string;
    },
    existingList: TimetableEntry[]
  ): { type: "batch" | "faculty" | "room"; conflictingEntry: TimetableEntry; message: string } | null {
    const sDay = slot.day.trim().toLowerCase();
    const sStart = slot.start.slice(0, 5);
    const sEnd = slot.end.slice(0, 5);
    const sRoom = (slot.room || "").trim().toLowerCase();

    for (const item of existingList) {
      if (slot.excludeId && item.id === slot.excludeId) continue;
      if (item.day_of_week.trim().toLowerCase() !== sDay) continue;

      const itemStart = item.start_time.slice(0, 5);
      const itemEnd = item.end_time.slice(0, 5);
      if (!(sStart < itemEnd && itemStart < sEnd)) continue;

      if (slot.batchId && item.batch_id === slot.batchId) {
        return {
          type: "batch",
          conflictingEntry: item,
          message: `Batch Conflict: "${item.batch_name || "Selected batch"}" already has "${item.subject}" on ${item.day_of_week} (${itemStart}–${itemEnd}).`,
        };
      }
      if (slot.teacherId && item.teacher_id === slot.teacherId) {
        return {
          type: "faculty",
          conflictingEntry: item,
          message: `Faculty Conflict: ${item.teacher_name || "Assigned faculty"} is already teaching "${item.batch_name || "another batch"}" on ${item.day_of_week} (${itemStart}–${itemEnd}).`,
        };
      }
      if (sRoom && item.room_number && item.room_number.trim().toLowerCase() === sRoom) {
        return {
          type: "room",
          conflictingEntry: item,
          message: `Room Conflict: ${item.room_number} is occupied by "${item.batch_name || "another batch"}" on ${item.day_of_week} (${itemStart}–${itemEnd}).`,
        };
      }
    }
    return null;
  },

  /**
   * Replicates source day lectures across target days (Monday through Saturday)
   */
  async syncScheduleToWeek(
    sourceDay: string = "Monday",
    targetDays: string[] = ["Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
  ): Promise<{ success: boolean; createdCount: number; failedCount?: number; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { success: false, createdCount: 0, error: "Database not configured" };

    try {
      const { data: fetchedEntries, error } = await this.getTimetables();
      if (error) throw new Error(error);

      const allEntries = [...fetchedEntries];
      const sourceEntries = allEntries.filter(
        (e) => e.day_of_week.trim().toLowerCase() === sourceDay.trim().toLowerCase()
      );

      if (sourceEntries.length === 0) {
        return { success: false, createdCount: 0, error: `No lectures found on ${sourceDay} to replicate.` };
      }

      let created = 0;
      let failed = 0;
      let firstError: string | undefined;

      for (const targetDay of targetDays) {
        for (const src of sourceEntries) {
          const exists = allEntries.some(
            (e) =>
              e.day_of_week.trim().toLowerCase() === targetDay.trim().toLowerCase() &&
              e.batch_id === src.batch_id &&
              e.start_time.slice(0, 5) === src.start_time.slice(0, 5)
          );

          if (!exists) {
            const conflict = this.checkSlotConflict(
              {
                batchId: src.batch_id,
                teacherId: src.teacher_id,
                room: src.room_number,
                day: targetDay,
                start: src.start_time,
                end: src.end_time,
              },
              allEntries
            );

            if (!conflict) {
              const createdRes = await this.createTimetableEntry({
                batch_id: src.batch_id,
                subject: src.subject,
                day_of_week: targetDay as any,
                start_time: src.start_time,
                end_time: src.end_time,
                teacher_id: src.teacher_id,
                room_number: src.room_number,
                is_active: true,
              });
              if (createdRes.error || !createdRes.data) {
                failed++;
                if (!firstError) firstError = createdRes.error || "Insert failed";
              } else {
                created++;
                allEntries.push(createdRes.data);
              }
            }
          }
        }
      }

      if (failed > 0 && created === 0) {
        return {
          success: false,
          createdCount: 0,
          failedCount: failed,
          error: `Could not sync schedule (${failed} failed): ${firstError}`,
        };
      }

      return {
        success: failed === 0,
        createdCount: created,
        failedCount: failed,
        error: failed > 0 ? `${created} slots synced, but ${failed} failed (${firstError}).` : undefined,
      };
    } catch (err: any) {
      return { success: false, createdCount: 0, error: err.message || "Failed to auto-sync schedule" };
    }
  },

  /**
   * Automatically populates the official Pradeep Classes weekly timetable
   * for the 7 batches across the 4 physical classrooms (Mon - Sat)
   */
  async populateCoachingWeeklyTimetable(
    batches: Array<{ id: string; name: string }>
  ): Promise<{ success: boolean; createdCount: number; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, createdCount: 0, error: "Database not configured" };
    }

    const batchScheduleMapping = [
      {
        pattern: /k\.?g.*2nd/i,
        room: "Office-IN",
        start: "16:00",
        end: "17:00",
        subject: "Primary Foundation (Maths & English)",
      },
      {
        pattern: /3rd.*4th/i,
        room: "Office-IN",
        start: "17:00",
        end: "18:00",
        subject: "Junior Mathematics & Environmental Science",
      },
      {
        pattern: /entrance.*4th.*6th/i,
        room: "Senior wing",
        start: "16:00",
        end: "18:00",
        subject: "Navodaya & Sainik Entrance (Maths & Reasoning)",
      },
      {
        pattern: /entrance.*7th.*8th/i,
        room: "Junior wing",
        start: "16:00",
        end: "18:00",
        subject: "Middle School Entrance & Foundation",
      },
      {
        pattern: /special.*target/i,
        room: "Office-OUT",
        start: "17:00",
        end: "18:00",
        subject: "Senior Target & Board Mentorship (11th/12th)",
      },
      {
        pattern: /batch.*9th/i,
        room: "Senior wing",
        start: "18:00",
        end: "20:00",
        subject: "Foundation 9th - Physics, Chem & Maths",
      },
      {
        pattern: /batch.*10th/i,
        room: "Junior wing",
        start: "18:00",
        end: "20:00",
        subject: "Foundation 10th - Board Mastery & Science",
      },
    ];

    const weekDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    let inserted = 0;
    let failed = 0;
    let firstError: string | undefined;

    try {
      const { data: fetchedExisting, error: loadErr } = await this.getTimetables();
      if (loadErr) {
        return { success: false, createdCount: 0, error: loadErr };
      }

      const existing = [...fetchedExisting];

      for (const b of batches) {
        const matchedConfig = batchScheduleMapping.find((m) => m.pattern.test(b.name));
        if (!matchedConfig) continue;

        for (const day of weekDays) {
          const already = existing.some(
            (e) =>
              e.batch_id === b.id &&
              e.day_of_week.toLowerCase() === day.toLowerCase() &&
              e.start_time.slice(0, 5) === matchedConfig.start
          );

          if (!already) {
            const insRes = await this.createTimetableEntry({
              batch_id: b.id,
              subject: matchedConfig.subject,
              day_of_week: day as any,
              start_time: matchedConfig.start,
              end_time: matchedConfig.end,
              room_number: matchedConfig.room,
              is_active: true,
            });
            if (insRes.error || !insRes.data) {
              failed++;
              if (!firstError) firstError = insRes.error || "Insert failed";
            } else {
              inserted++;
              existing.push(insRes.data);
            }
          }
        }
      }

      if (failed > 0 && inserted === 0) {
        return {
          success: false,
          createdCount: 0,
          error: `Auto-sync failed (${failed} slots rejected): ${firstError}`,
        };
      }

      return {
        success: failed === 0,
        createdCount: inserted,
        error: failed > 0 ? `${inserted} slots created, ${failed} failed (${firstError}).` : undefined,
      };
    } catch (err: any) {
      return { success: false, createdCount: inserted, error: err.message };
    }
  },
};
