import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { getLocalIsoDate } from "../utils/dateHelpers";
import { requireInstituteId } from "../utils/tenantContext";
import type {
  ClassSession,
  CreateClassDiaryDTO,
  SyllabusChapter,
  StudentStreak,
  StudentBadge,
  StudentPointsRecord,
  StudentCertificate,
} from "../types/diary";

export const diaryService = {
  /**
   * Fetch conducted and scheduled class sessions with their linked class diary
   */
  async getClassSessions(batchId?: string): Promise<{ data: ClassSession[]; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: [] };
    }

    try {
      let query = supabase
        .from("class_sessions")
        .select(`
          *,
          batches ( name ),
          teachers ( full_name ),
          class_diaries ( * )
        `)
        .order("session_date", { ascending: false })
        .limit(300);

      if (batchId && batchId !== "all") {
        query = query.eq("batch_id", batchId);
      }

      const { data, error } = await query;
      if (error) throw error;

      const sessions: ClassSession[] = (data || []).map((row: any) => ({
        id: row.id,
        institute_id: row.institute_id,
        batch_id: row.batch_id,
        batch_name: row.batches?.name || "Assigned Batch",
        teacher_id: row.teacher_id,
        teacher_name: row.teachers?.full_name || "Faculty Member",
        subject: row.subject,
        session_date: row.session_date,
        start_time: row.start_time,
        end_time: row.end_time,
        actual_duration_minutes: row.actual_duration_minutes || 90,
        status: row.status,
        diary: row.class_diaries && row.class_diaries.length > 0 ? row.class_diaries[0] : undefined,
        created_at: row.created_at,
      }));

      return { data: sessions };
    } catch (err: any) {
      console.error("Error fetching class sessions:", err);
      return { data: [], error: err.message || "Failed to load class sessions" };
    }
  },

  /**
   * Submit an official Class Diary record for a conducted lecture
   */
  async submitClassDiary(dto: CreateClassDiaryDTO): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database not configured" };
    }

    if (!dto.batch_id || !dto.subject?.trim() || !dto.session_date) {
      return { success: false, error: "Batch, subject, and session date are required." };
    }
    if (!dto.chapter_name?.trim() || !dto.topics_covered?.trim()) {
      return { success: false, error: "Chapter name and topics covered are required." };
    }
    if (dto.start_time && dto.end_time && dto.start_time >= dto.end_time) {
      return { success: false, error: "End time must be after start time." };
    }
    const durationMins = Number(dto.actual_duration_minutes ?? 90);
    if (!Number.isFinite(durationMins) || durationMins <= 0) {
      return { success: false, error: "Duration must be a positive number of minutes." };
    }

    try {
      const instituteId = await requireInstituteId(supabase);
      const { data: userRes } = await supabase.auth.getUser();
      const userId = userRes.user?.id;

      // Find teacher_id if not explicitly provided
      let teacherId = dto.teacher_id;
      if (!teacherId && userId) {
        const { data: tData } = await supabase
          .from("teachers")
          .select("id")
          .eq("institute_id", instituteId)
          .eq("profile_id", userId)
          .maybeSingle();
        teacherId = tData?.id;
      }

      // If still not found (e.g. admin/admin logging diary), fetch an active teacher from the same institute
      if (!teacherId) {
        const { data: anyTeacher } = await supabase
          .from("teachers")
          .select("id")
          .eq("institute_id", instituteId)
          .eq("is_active", true)
          .limit(1)
          .maybeSingle();
        teacherId = anyTeacher?.id;
      }

      if (!teacherId) {
        return {
          success: false,
          error: "At least one active teacher profile is required before recording a class diary.",
        };
      }

      // 1. Create class session
      const { data: session, error: sessErr } = await supabase
        .from("class_sessions")
        .insert({
          institute_id: instituteId,
          batch_id: dto.batch_id,
          teacher_id: teacherId,
          subject: dto.subject.trim(),
          session_date: dto.session_date,
          start_time: dto.start_time,
          end_time: dto.end_time,
          actual_duration_minutes: durationMins,
          status: "conducted",
        })
        .select()
        .single();

      if (sessErr) throw sessErr;

      // 2. Create class diary entry (clean up session if diary fails to prevent orphaned lecture rows)
      const { error: diaryErr } = await supabase
        .from("class_diaries")
        .insert({
          institute_id: instituteId,
          session_id: session.id,
          chapter_name: dto.chapter_name.trim(),
          topics_covered: dto.topics_covered.trim(),
          teaching_remarks: dto.teaching_remarks?.trim() || null,
          next_planned_topic: dto.next_planned_topic?.trim() || null,
          homework_notes: dto.homework_notes?.trim() || null,
          is_draft: false,
          created_by: userId,
        });

      if (diaryErr) {
        await supabase.from("class_sessions").delete().eq("id", session.id);
        throw diaryErr;
      }

      return { success: true };
    } catch (err: any) {
      console.error("Error submitting class diary:", err);
      return { success: false, error: err.message || "Failed to record class diary" };
    }
  },

  /**
   * Update an existing Class Session and linked Class Diary record
   */
  async updateClassDiary(
    sessionId: string,
    diaryId?: string,
    dto?: Partial<CreateClassDiaryDTO>
  ): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database not configured" };
    }
    if (!sessionId) {
      return { success: false, error: "Session ID is required" };
    }
    if (dto?.start_time && dto?.end_time && dto.start_time >= dto.end_time) {
      return { success: false, error: "End time must be after start time." };
    }
    if (dto?.actual_duration_minutes !== undefined) {
      const dur = Number(dto.actual_duration_minutes);
      if (!Number.isFinite(dur) || dur <= 0) {
        return { success: false, error: "Duration must be a positive number of minutes." };
      }
    }

    try {
      if (dto) {
        // 1. Update session fields
        if (
          dto.batch_id ||
          dto.subject ||
          dto.session_date ||
          dto.start_time ||
          dto.end_time ||
          dto.actual_duration_minutes !== undefined
        ) {
          const { error: sessErr } = await supabase
            .from("class_sessions")
            .update({
              ...(dto.batch_id && { batch_id: dto.batch_id }),
              ...(dto.subject && { subject: dto.subject.trim() }),
              ...(dto.session_date && { session_date: dto.session_date }),
              ...(dto.start_time && { start_time: dto.start_time }),
              ...(dto.end_time && { end_time: dto.end_time }),
              ...(dto.actual_duration_minutes !== undefined && {
                actual_duration_minutes: Number(dto.actual_duration_minutes),
              }),
            })
            .eq("id", sessionId);

          if (sessErr) throw sessErr;
        }

        // 2. Update diary fields (or create diary if session previously had none)
        if (diaryId) {
          const { error: diaryErr } = await supabase
            .from("class_diaries")
            .update({
              ...(dto.chapter_name !== undefined && { chapter_name: dto.chapter_name.trim() }),
              ...(dto.topics_covered !== undefined && { topics_covered: dto.topics_covered.trim() }),
              ...(dto.teaching_remarks !== undefined && {
                teaching_remarks: dto.teaching_remarks?.trim() || null,
              }),
              ...(dto.next_planned_topic !== undefined && {
                next_planned_topic: dto.next_planned_topic?.trim() || null,
              }),
              ...(dto.homework_notes !== undefined && {
                homework_notes: dto.homework_notes?.trim() || null,
              }),
              updated_at: new Date().toISOString(),
            })
            .eq("id", diaryId);

          if (diaryErr) throw diaryErr;
        } else if (dto.chapter_name || dto.topics_covered) {
          const instituteId = await requireInstituteId(supabase);
          const { error: diaryErr } = await supabase
            .from("class_diaries")
            .insert({
              institute_id: instituteId,
              session_id: sessionId,
              chapter_name: dto.chapter_name?.trim() || "General Lecture",
              topics_covered: dto.topics_covered?.trim() || "Topics covered",
              teaching_remarks: dto.teaching_remarks?.trim() || null,
              next_planned_topic: dto.next_planned_topic?.trim() || null,
              homework_notes: dto.homework_notes?.trim() || null,
              is_draft: false,
            });

          if (diaryErr) throw diaryErr;
        }
      }

      return { success: true };
    } catch (err: any) {
      console.error("Error updating class diary:", err);
      return { success: false, error: err.message || "Failed to update class diary" };
    }
  },

  /**
   * Delete a Class Session and its cascaded Class Diary record
   */
  async deleteClassDiary(sessionId: string): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database not configured" };
    }

    try {
      const { error } = await supabase
        .from("class_sessions")
        .delete()
        .eq("id", sessionId);

      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      console.error("Error deleting class diary:", err);
      return { success: false, error: err.message || "Failed to delete class diary" };
    }
  },

  /**
   * Fetch complete syllabus chapters & topics with batch progress
   */
  async getSyllabusWithProgress(batchId?: string): Promise<{ data: SyllabusChapter[]; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: [] };
    }

    try {
      const [chapRes, topRes, progRes] = await Promise.all([
        supabase.from("syllabus_chapters").select("*").order("chapter_no"),
        supabase.from("syllabus_topics").select("*").order("topic_no"),
        batchId && batchId !== "all"
          ? supabase.from("batch_topic_progress").select("*").eq("batch_id", batchId)
          : supabase.from("batch_topic_progress").select("*"),
      ]);

      if (chapRes.error) throw chapRes.error;
      if (topRes.error) throw topRes.error;
      if (progRes.error) throw progRes.error;

      const progressMap = new Map<string, any>();
      (progRes.data || []).forEach((p: any) => {
        progressMap.set(p.topic_id, p);
      });

      const chapters: SyllabusChapter[] = (chapRes.data || []).map((ch: any) => {
        const topics = (topRes.data || [])
          .filter((t: any) => t.chapter_id === ch.id)
          .map((t: any) => {
            const prog = progressMap.get(t.id);
            return {
              id: t.id,
              chapter_id: t.chapter_id,
              topic_no: t.topic_no,
              title: t.title,
              description: t.description,
              status: prog?.status || "not_started",
              completed_on: prog?.completed_on || null,
            };
          });

        return {
          id: ch.id,
          course_name: ch.course_name,
          subject: ch.subject,
          chapter_no: ch.chapter_no,
          title: ch.title,
          total_estimated_hours: Number(ch.total_estimated_hours) || 10,
          topics,
        };
      });

      return { data: chapters };
    } catch (err: any) {
      console.error("Error loading syllabus:", err);
      return { data: [], error: err.message || "Failed to load syllabus" };
    }
  },

  /**
   * Update progress status of a specific syllabus topic for a batch
   */
  async updateTopicProgress(
    batchId: string,
    topicId: string,
    status: string,
    remarks?: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database not configured" };
    }
    if (!batchId || batchId === "all" || !topicId) {
      return { success: false, error: "Select a specific batch before updating topic progress." };
    }

    try {
      const instituteId = await requireInstituteId(supabase);
      const { error } = await supabase
        .from("batch_topic_progress")
        .upsert(
          {
            institute_id: instituteId,
            batch_id: batchId,
            topic_id: topicId,
            status,
            completed_on: status === "completed" ? getLocalIsoDate() : null,
            teacher_remarks: remarks || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "batch_id,topic_id" }
        );

      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  },

  /**
   * Create a custom syllabus chapter
   */
  async createSyllabusChapter(payload: {
    course_name: string;
    subject: string;
    chapter_no: number;
    title: string;
    total_estimated_hours: number;
  }): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database not configured" };
    }
    if (!payload.course_name?.trim() || !payload.subject?.trim() || !payload.title?.trim()) {
      return { success: false, error: "Course, subject, and chapter title are required." };
    }
    const chapterNo = Number(payload.chapter_no);
    const estHours = Number(payload.total_estimated_hours);
    if (!Number.isFinite(chapterNo) || chapterNo <= 0) {
      return { success: false, error: "Chapter number must be at least 1." };
    }
    if (!Number.isFinite(estHours) || estHours < 0) {
      return { success: false, error: "Estimated hours must be non-negative." };
    }

    try {
      const instituteId = await requireInstituteId(supabase);
      const { error } = await supabase.from("syllabus_chapters").insert({
        institute_id: instituteId,
        course_name: payload.course_name.trim(),
        subject: payload.subject.trim(),
        chapter_no: chapterNo,
        title: payload.title.trim(),
        total_estimated_hours: estHours,
      });
      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to add chapter" };
    }
  },

  /**
   * Update a syllabus chapter
   */
  async updateSyllabusChapter(
    chapterId: string,
    updates: Partial<{
      course_name: string;
      subject: string;
      chapter_no: number;
      title: string;
      total_estimated_hours: number;
    }>
  ): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database not configured" };
    }
    if (updates.title !== undefined && !updates.title.trim()) {
      return { success: false, error: "Chapter title cannot be empty." };
    }
    if (updates.chapter_no !== undefined && (!Number.isFinite(Number(updates.chapter_no)) || Number(updates.chapter_no) <= 0)) {
      return { success: false, error: "Chapter number must be at least 1." };
    }
    if (updates.total_estimated_hours !== undefined && (!Number.isFinite(Number(updates.total_estimated_hours)) || Number(updates.total_estimated_hours) < 0)) {
      return { success: false, error: "Estimated hours must be non-negative." };
    }
    try {
      const cleanUpdates: Record<string, any> = {};
      if (updates.course_name !== undefined) cleanUpdates.course_name = updates.course_name.trim();
      if (updates.subject !== undefined) cleanUpdates.subject = updates.subject.trim();
      if (updates.chapter_no !== undefined) cleanUpdates.chapter_no = Number(updates.chapter_no);
      if (updates.title !== undefined) cleanUpdates.title = updates.title.trim();
      if (updates.total_estimated_hours !== undefined) cleanUpdates.total_estimated_hours = Number(updates.total_estimated_hours);

      const { error } = await supabase
        .from("syllabus_chapters")
        .update(cleanUpdates)
        .eq("id", chapterId);
      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to update chapter" };
    }
  },

  /**
   * Delete a syllabus chapter (cascades topics)
   */
  async deleteSyllabusChapter(chapterId: string): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database not configured" };
    }
    try {
      const { error: topErr } = await supabase.from("syllabus_topics").delete().eq("chapter_id", chapterId);
      if (topErr) throw topErr;
      const { error } = await supabase.from("syllabus_chapters").delete().eq("id", chapterId);
      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to delete chapter" };
    }
  },

  /**
   * Create a topic inside a syllabus chapter
   */
  async createSyllabusTopic(payload: {
    chapter_id: string;
    topic_no: number;
    title: string;
    description?: string;
  }): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database not configured" };
    }
    if (!payload.chapter_id || !payload.title?.trim()) {
      return { success: false, error: "Topic title is required." };
    }
    const topicNo = Number(payload.topic_no);
    if (!Number.isFinite(topicNo) || topicNo <= 0) {
      return { success: false, error: "Topic number must be at least 1." };
    }
    try {
      const { error } = await supabase.from("syllabus_topics").insert({
        chapter_id: payload.chapter_id,
        topic_no: topicNo,
        title: payload.title.trim(),
        description: payload.description?.trim() || null,
      });
      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to add topic" };
    }
  },

  /**
   * Delete a syllabus topic
   */
  async deleteSyllabusTopic(topicId: string): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database not configured" };
    }
    try {
      const { error } = await supabase.from("syllabus_topics").delete().eq("id", topicId);
      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to delete topic" };
    }
  },

  /**
   * Fetch student streaks, badges, and points history
   */
  async getStudentGamification(studentId: string): Promise<{
    streak: StudentStreak | null;
    badges: StudentBadge[];
    points: StudentPointsRecord[];
    totalPoints: number;
  }> {
    if (!isSupabaseConfigured || !supabase) {
      return { streak: null, badges: [], points: [], totalPoints: 0 };
    }

    try {
      const [streakRes, badgeRes, pointRes] = await Promise.all([
        supabase.from("student_streaks").select("*").eq("student_id", studentId).maybeSingle(),
        supabase.from("student_badges").select("*").eq("student_id", studentId).order("earned_at", { ascending: false }),
        supabase.from("student_points_ledger").select("*").eq("student_id", studentId).order("created_at", { ascending: false }),
      ]);

      const points = (pointRes.data || []).map((p: any) => ({
        id: p.id,
        points: Number(p.points),
        event_type: p.event_type,
        reason: p.reason,
        created_at: p.created_at,
      }));

      const totalPoints = points.reduce((sum, p) => sum + p.points, 0);

      return {
        streak: streakRes.data
          ? {
              current_attendance_streak: streakRes.data.current_attendance_streak,
              longest_attendance_streak: streakRes.data.longest_attendance_streak,
              last_attended_date: streakRes.data.last_attended_date,
            }
          : null,
        badges: badgeRes.data || [],
        points,
        totalPoints,
      };
    } catch (err) {
      console.error("Error loading student gamification:", err);
      return { streak: null, badges: [], points: [], totalPoints: 0 };
    }
  },

  /**
   * Fetch verified student certificates
   */
  async getStudentCertificates(studentId: string): Promise<StudentCertificate[]> {
    if (!isSupabaseConfigured || !supabase) return [];

    try {
      const { data, error } = await supabase
        .from("student_certificates")
        .select("*")
        .eq("student_id", studentId)
        .order("issue_date", { ascending: false });

      if (error) throw error;
      return (data || []).map((c: any) => ({
        id: c.id,
        certificate_no: c.certificate_no,
        certificate_type: c.certificate_type,
        title: c.title,
        course_name: c.course_name,
        issue_date: c.issue_date,
        signatory_title: c.signatory_title,
        verification_token: c.verification_token,
      }));
    } catch (err) {
      console.error("Error loading certificates:", err);
      return [];
    }
  },
};
