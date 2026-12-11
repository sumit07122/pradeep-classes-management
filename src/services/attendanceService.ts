import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { sanitizeCsvCell } from '../utils/sanitize';
import { invalidateQueryCache } from '../utils/queryCache';
import { resolveInstituteId } from '../utils/tenantContext';
import type {
  AttendanceSession,
  RollCallStudent,
  AttendanceSummary,
  SaveAttendancePayload,
  StudentAttendanceStats,
  BatchDefaulter,
  AttendanceDefaulter,
  AttendanceStatus,
} from '../types';

export const attendanceService = {
  /**
   * Loads batch roll call for a given date, merging active batch students with any existing records.
   */
  async getBatchRollCall(
    batchId: string,
    sessionDate: string
  ): Promise<{
    session: AttendanceSession | null;
    students: RollCallStudent[];
    summary: AttendanceSummary;
  }> {
    if (!supabase) {
      throw new Error('Supabase client is not initialized');
    }

    // 1. Fetch all active students enrolled in this batch
    const { data: studentsData, error: studentsErr } = await supabase
      .from('students')
      .select('id, full_name, admission_no, roll_no, class_name, status, phone, parent_name, parent_phone, parent_relation')
      .eq('batch_id', batchId)
      .eq('status', 'active')
      .order('full_name', { ascending: true });

    if (studentsErr) {
      console.error('Error fetching batch students for roll call:', studentsErr);
      throw studentsErr;
    }

    const enrolledStudents = studentsData || [];

    // 2. Fetch attendance session for this batch and date
    const { data: sessionData, error: sessionErr } = await supabase
      .from('attendance_sessions')
      .select('id, batch_id, session_date, taken_by, institute_id, created_at, profiles(full_name)')
      .eq('batch_id', batchId)
      .eq('session_date', sessionDate)
      .maybeSingle();

    if (sessionErr) {
      console.error('Error fetching attendance session:', sessionErr);
      throw sessionErr;
    }

    let recordsMap = new Map<string, { id: string; status: AttendanceStatus; note: string | null }>();

    let session: AttendanceSession | null = null;
    if (sessionData) {
      session = {
        id: sessionData.id,
        batch_id: sessionData.batch_id,
        session_date: sessionData.session_date,
        taken_by: sessionData.taken_by,
        institute_id: sessionData.institute_id,
        created_at: sessionData.created_at,
        taken_by_name: (sessionData.profiles as any)?.full_name || undefined,
      };

      // 3. Fetch attendance records for this session
      const { data: recordsData, error: recordsErr } = await supabase
        .from('attendance_records')
        .select('id, student_id, status, note')
        .eq('session_id', sessionData.id);

      if (recordsErr) {
        console.error('Error fetching attendance records:', recordsErr);
        throw recordsErr;
      }

      if (recordsData) {
        recordsData.forEach((r) => {
          recordsMap.set(r.student_id, {
            id: r.id,
            status: r.status as AttendanceStatus,
            note: r.note,
          });
        });
      }
    }

    // 4. Merge students with records
    let presentCount = 0;
    let absentCount = 0;
    let lateCount = 0;
    let leaveCount = 0;

    const rollCallList: RollCallStudent[] = enrolledStudents.map((s) => {
      const existing = recordsMap.get(s.id);
      const status: AttendanceStatus = existing ? existing.status : 'present'; // default present
      const note = existing?.note || undefined;

      if (status === 'present') presentCount++;
      else if (status === 'absent') absentCount++;
      else if (status === 'late') lateCount++;
      else if (status === 'leave') leaveCount++;

      return {
        student_id: s.id,
        full_name: s.full_name,
        admission_no: s.admission_no,
        roll_no: s.roll_no || undefined,
        class_name: (s as any).class_name || undefined,
        status,
        note,
        record_id: existing?.id,
        phone: (s as any).phone || undefined,
        parent_name: (s as any).parent_name || undefined,
        parent_phone: (s as any).parent_phone || undefined,
        parent_relation: (s as any).parent_relation || undefined,
      };
    });

    const totalEnrolled = enrolledStudents.length;
    const attendedCount = presentCount + lateCount;
    const attendanceRate = totalEnrolled > 0 ? Math.round((attendedCount / totalEnrolled) * 100) : 100;

    return {
      session,
      students: rollCallList,
      summary: {
        total_enrolled: totalEnrolled,
        present_count: presentCount,
        absent_count: absentCount,
        late_count: lateCount,
        leave_count: leaveCount,
        attendance_rate: attendanceRate,
      },
    };
  },

  /**
   * Saves or updates full batch roll call using the atomic PostgreSQL RPC.
   */
  async saveBatchAttendance(payload: SaveAttendancePayload): Promise<{
    success: boolean;
    session_id: string;
    total_marked: number;
    present_count: number;
    absent_count: number;
    late_count: number;
    leave_count: number;
  }> {
    if (!supabase) {
      throw new Error('Supabase client is not initialized');
    }
    if (!payload.batch_id) {
      throw new Error('Please select a batch before saving attendance.');
    }
    if (!payload.session_date || !/^\d{4}-\d{2}-\d{2}$/.test(payload.session_date)) {
      throw new Error('Invalid session date format.');
    }
    if (!payload.records || payload.records.length === 0) {
      throw new Error('No student attendance records to submit.');
    }

    const { data, error } = await supabase.rpc('submit_batch_attendance', {
      p_batch_id: payload.batch_id,
      p_session_date: payload.session_date,
      p_records: payload.records,
    });

    if (error) {
      console.error('Error submitting batch attendance RPC:', error);
      throw error;
    }

    invalidateQueryCache();
    return data as any;
  },

  /**
   * Fetches students with attendance below threshold (default 75%).
   */
  async getBatchDefaulters(batchId: string, threshold: number = 75.0): Promise<BatchDefaulter[]> {
    if (!supabase) {
      throw new Error('Supabase client is not initialized');
    }

    const { data, error } = await supabase.rpc('get_batch_attendance_defaulters', {
      p_batch_id: batchId,
      p_threshold: threshold,
    });

    if (error) {
      console.error('Error fetching batch defaulters RPC:', error);
      throw error;
    }

    return (data || []) as BatchDefaulter[];
  },

  /**
   * Fetches overall attendance summary for a student.
   */
  async getStudentAttendanceSummary(studentId: string): Promise<StudentAttendanceStats> {
    if (!supabase) {
      throw new Error('Supabase client is not initialized');
    }

    const { data, error } = await supabase.rpc('get_student_attendance_summary', {
      p_student_id: studentId,
    });

    if (error) {
      console.error('Error fetching student attendance summary RPC:', error);
      throw error;
    }

    return data as StudentAttendanceStats;
  },

  /**
   * Fetches recent attendance logs for a student (for Student/Parent portal).
   */
  async getStudentRecentAttendance(
    studentId: string,
    limit: number = 10
  ): Promise<
    {
      id: string;
      session_date: string;
      batch_name: string;
      status: AttendanceStatus;
      note: string | null;
      marked_at: string;
    }[]
  > {
    if (!supabase) {
      throw new Error('Supabase client is not initialized');
    }

    const { data, error } = await supabase
      .from('attendance_records')
      .select('id, status, note, marked_at, attendance_sessions(session_date, batches(name))')
      .eq('student_id', studentId)
      .order('marked_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Error fetching student recent attendance:', error);
      throw error;
    }

    return (data || []).map((r: any) => ({
      id: r.id,
      session_date: r.attendance_sessions?.session_date || '',
      batch_name: r.attendance_sessions?.batches?.name || 'Assigned Batch',
      status: r.status as AttendanceStatus,
      note: r.note,
      marked_at: r.marked_at,
    }));
  },

  /**
   * Fetches institute-wide attendance defaulters below a given percentage threshold.
   */
  async getAttendanceDefaulters(threshold = 75.0): Promise<AttendanceDefaulter[]> {
    if (!isSupabaseConfigured || !supabase) {
      return [];
    }

    try {
      const { data, error } = await supabase.rpc('get_institute_attendance_defaulters', {
        p_threshold: threshold,
      });

      if (error) throw error;
      return (data || []).map((row: any) => ({
        student_id: row.student_id,
        student_name: row.full_name,
        admission_no: row.admission_no,
        batch_name: row.batch_name,
        attended_sessions: row.attended_sessions,
        total_sessions: row.total_sessions,
        percentage: Number(row.attendance_percentage) || 0,
        is_defaulter: true,
      }));
    } catch (err: any) {
      console.warn('Failed to load institute attendance defaulters RPC:', err);
      return [];
    }
  },

  /**
   * Exports roll call records to CSV.
   */
  exportAttendanceToCsv(batchName: string, sessionDate: string, students: RollCallStudent[]): void {
    const headers = ['Admission No', 'Student Name', 'Roll No', 'Attendance Status', 'Notes'];
    const rows = students.map((s) => [
      sanitizeCsvCell(s.admission_no),
      sanitizeCsvCell(s.full_name),
      sanitizeCsvCell(s.roll_no || ''),
      sanitizeCsvCell(s.status.toUpperCase()),
      sanitizeCsvCell(s.note || ''),
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeBatch = batchName.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Batch';
    link.download = `Attendance_${safeBatch}_${sessionDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  /**
   * Teacher attendance roll call methods
   */
  async getTeacherAttendance(date: string): Promise<{
    teachers: Array<{
      id: string;
      full_name: string;
      subject: string;
      phone: string;
      status: 'present' | 'absent' | 'late' | 'half_day' | 'on_leave';
      remarks?: string;
    }>;
    summary: {
      total: number;
      present: number;
      absent: number;
      rate: number;
    };
  }> {
    if (!supabase) throw new Error('Supabase client is not initialized');

    const { data: teachersData, error: tErr } = await supabase
      .from('teachers')
      .select('id, full_name, subject, phone')
      .eq('is_active', true)
      .order('full_name', { ascending: true });

    if (tErr) throw tErr;
    const teachersList = teachersData || [];

    const recordsMap: Record<string, any> = {};
    const { data: recData, error: recErr } = await supabase
      .from('teacher_attendance_records')
      .select('*')
      .eq('attendance_date', date);

    if (recErr) {
      throw new Error(`Failed to load teacher attendance: ${recErr.message}`);
    }

    if (recData && Array.isArray(recData)) {
      recData.forEach((r: any) => {
        recordsMap[r.teacher_id] = r;
      });
    }

    const merged = teachersList.map((t: any) => {
      const rec = recordsMap[t.id];
      return {
        id: t.id,
        full_name: t.full_name,
        subject: t.subject || 'General Faculty',
        phone: t.phone || '',
        status: (rec?.status as any) || 'present',
        remarks: rec?.remarks || '',
      };
    });

    const presentCount = merged.filter((m: any) => m.status === 'present' || m.status === 'late').length;
    const halfDayCount = merged.filter((m: any) => m.status === 'half_day').length;
    const absentCount = merged.filter((m: any) => m.status === 'absent' || m.status === 'on_leave').length;
    const rate =
      merged.length > 0
        ? Math.round(((presentCount + halfDayCount * 0.5) / merged.length) * 100)
        : 100;

    return {
      teachers: merged,
      summary: {
        total: merged.length,
        present: presentCount,
        absent: absentCount,
        rate,
      },
    };
  },

  async saveTeacherAttendance(
    date: string,
    records: Array<{ teacher_id: string; status: string; remarks?: string }>
  ): Promise<{ success: boolean; error?: string }> {
    if (!supabase) return { success: false, error: 'Database service is not configured.' };
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return { success: false, error: 'Invalid attendance date.' };
    }
    if (!records || records.length === 0) {
      return { success: false, error: 'No faculty records available to save.' };
    }

    try {
      const instituteId = await resolveInstituteId(supabase);
      const payload = records.map((r) => ({
        ...(instituteId ? { institute_id: instituteId } : {}),
        teacher_id: r.teacher_id,
        attendance_date: date,
        status: r.status,
        remarks: r.remarks?.trim() || null,
      }));

      const { error: upsertErr } = await supabase
        .from('teacher_attendance_records')
        .upsert(payload, { onConflict: 'teacher_id,attendance_date' });
      if (upsertErr) {
        return { success: false, error: upsertErr.message };
      }

      invalidateQueryCache();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to save teacher attendance' };
    }
  },
};
