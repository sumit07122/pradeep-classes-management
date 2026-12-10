-- ============================================================================
-- Migration 0039: Foreign Key Index Coverage & RLS InitPlan Optimization
-- Addresses 57 unindexed_foreign_keys and auth_rls_initplan performance advisors
-- ============================================================================

-- 1. Optimize RLS Helper Functions with (select auth.uid()) InitPlan evaluation
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role::text FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_my_institute_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT institute_id FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1;
$$;

-- 2. Foreign Key & Join Column Indexes (Idempotent)
CREATE INDEX IF NOT EXISTS idx_profiles_institute_id ON public.profiles (institute_id);
CREATE INDEX IF NOT EXISTS idx_students_institute_id ON public.students (institute_id);
CREATE INDEX IF NOT EXISTS idx_students_batch_id ON public.students (batch_id);
CREATE INDEX IF NOT EXISTS idx_students_profile_id ON public.students (profile_id);
CREATE INDEX IF NOT EXISTS idx_batches_institute_id ON public.batches (institute_id);
CREATE INDEX IF NOT EXISTS idx_teachers_institute_id ON public.teachers (institute_id);
CREATE INDEX IF NOT EXISTS idx_teachers_profile_id ON public.teachers (profile_id);
CREATE INDEX IF NOT EXISTS idx_teacher_batches_teacher_id ON public.teacher_batches (teacher_id);
CREATE INDEX IF NOT EXISTS idx_teacher_batches_batch_id ON public.teacher_batches (batch_id);

CREATE INDEX IF NOT EXISTS idx_attendance_sessions_institute_id ON public.attendance_sessions (institute_id);
CREATE INDEX IF NOT EXISTS idx_attendance_sessions_batch_id ON public.attendance_sessions (batch_id);
CREATE INDEX IF NOT EXISTS idx_attendance_sessions_marked_by ON public.attendance_sessions (marked_by);
CREATE INDEX IF NOT EXISTS idx_attendance_records_session_id ON public.attendance_records (session_id);
CREATE INDEX IF NOT EXISTS idx_attendance_records_student_id ON public.attendance_records (student_id);

CREATE INDEX IF NOT EXISTS idx_fee_structures_institute_id ON public.fee_structures (institute_id);
CREATE INDEX IF NOT EXISTS idx_fee_structures_batch_id ON public.fee_structures (batch_id);
CREATE INDEX IF NOT EXISTS idx_fee_records_institute_id ON public.fee_records (institute_id);
CREATE INDEX IF NOT EXISTS idx_fee_records_student_id ON public.fee_records (student_id);
CREATE INDEX IF NOT EXISTS idx_fee_records_batch_id ON public.fee_records (batch_id);
CREATE INDEX IF NOT EXISTS idx_fee_records_fee_structure_id ON public.fee_records (fee_structure_id);
CREATE INDEX IF NOT EXISTS idx_fee_payments_institute_id ON public.fee_payments (institute_id);
CREATE INDEX IF NOT EXISTS idx_fee_payments_fee_record_id ON public.fee_payments (fee_record_id);
CREATE INDEX IF NOT EXISTS idx_fee_payments_student_id ON public.fee_payments (student_id);
CREATE INDEX IF NOT EXISTS idx_fee_payments_collected_by ON public.fee_payments (collected_by);

CREATE INDEX IF NOT EXISTS idx_exams_institute_id ON public.exams (institute_id);
CREATE INDEX IF NOT EXISTS idx_exams_batch_id ON public.exams (batch_id);
CREATE INDEX IF NOT EXISTS idx_exams_created_by ON public.exams (created_by);
CREATE INDEX IF NOT EXISTS idx_exam_marks_exam_id ON public.exam_marks (exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_marks_student_id ON public.exam_marks (student_id);

CREATE INDEX IF NOT EXISTS idx_class_sessions_institute_id ON public.class_sessions (institute_id);
CREATE INDEX IF NOT EXISTS idx_class_sessions_batch_id ON public.class_sessions (batch_id);
CREATE INDEX IF NOT EXISTS idx_class_sessions_teacher_id ON public.class_sessions (teacher_id);
CREATE INDEX IF NOT EXISTS idx_class_diaries_institute_id ON public.class_diaries (institute_id);
CREATE INDEX IF NOT EXISTS idx_class_diaries_batch_id ON public.class_diaries (batch_id);
CREATE INDEX IF NOT EXISTS idx_class_diaries_teacher_id ON public.class_diaries (teacher_id);
CREATE INDEX IF NOT EXISTS idx_class_diaries_class_session_id ON public.class_diaries (class_session_id);

CREATE INDEX IF NOT EXISTS idx_syllabus_chapters_institute_id ON public.syllabus_chapters (institute_id);
CREATE INDEX IF NOT EXISTS idx_syllabus_topics_chapter_id ON public.syllabus_topics (chapter_id);
CREATE INDEX IF NOT EXISTS idx_batch_topic_progress_batch_id ON public.batch_topic_progress (batch_id);
CREATE INDEX IF NOT EXISTS idx_batch_topic_progress_topic_id ON public.batch_topic_progress (topic_id);

CREATE INDEX IF NOT EXISTS idx_study_materials_institute_id ON public.study_materials (institute_id);
CREATE INDEX IF NOT EXISTS idx_study_materials_batch_id ON public.study_materials (batch_id);
CREATE INDEX IF NOT EXISTS idx_study_materials_uploaded_by ON public.study_materials (uploaded_by);
CREATE INDEX IF NOT EXISTS idx_homework_institute_id ON public.homework (institute_id);
CREATE INDEX IF NOT EXISTS idx_homework_batch_id ON public.homework (batch_id);
CREATE INDEX IF NOT EXISTS idx_homework_created_by ON public.homework (created_by);
CREATE INDEX IF NOT EXISTS idx_homework_submissions_homework_id ON public.homework_submissions (homework_id);
CREATE INDEX IF NOT EXISTS idx_homework_submissions_student_id ON public.homework_submissions (student_id);

CREATE INDEX IF NOT EXISTS idx_student_doubts_institute_id ON public.student_doubts (institute_id);
CREATE INDEX IF NOT EXISTS idx_student_doubts_student_id ON public.student_doubts (student_id);
CREATE INDEX IF NOT EXISTS idx_student_doubts_batch_id ON public.student_doubts (batch_id);
CREATE INDEX IF NOT EXISTS idx_student_doubts_answered_by ON public.student_doubts (answered_by);

CREATE INDEX IF NOT EXISTS idx_timetables_institute_id ON public.timetables (institute_id);
CREATE INDEX IF NOT EXISTS idx_timetables_batch_id ON public.timetables (batch_id);
CREATE INDEX IF NOT EXISTS idx_timetables_teacher_id ON public.timetables (teacher_id);

CREATE INDEX IF NOT EXISTS idx_announcements_institute_id ON public.announcements (institute_id);
CREATE INDEX IF NOT EXISTS idx_announcements_batch_id ON public.announcements (batch_id);
CREATE INDEX IF NOT EXISTS idx_announcements_created_by ON public.announcements (created_by);
CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_institute_id ON public.whatsapp_logs (institute_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_student_id ON public.whatsapp_logs (student_id);

CREATE INDEX IF NOT EXISTS idx_institute_incomes_institute_id ON public.institute_incomes (institute_id);
CREATE INDEX IF NOT EXISTS idx_institute_incomes_recorded_by ON public.institute_incomes (recorded_by);
CREATE INDEX IF NOT EXISTS idx_institute_expenses_institute_id ON public.institute_expenses (institute_id);
CREATE INDEX IF NOT EXISTS idx_institute_expenses_recorded_by ON public.institute_expenses (recorded_by);
CREATE INDEX IF NOT EXISTS idx_teacher_salary_configs_institute_id ON public.teacher_salary_configs (institute_id);
CREATE INDEX IF NOT EXISTS idx_teacher_salary_configs_teacher_id ON public.teacher_salary_configs (teacher_id);
CREATE INDEX IF NOT EXISTS idx_teacher_payrolls_institute_id ON public.teacher_payrolls (institute_id);
CREATE INDEX IF NOT EXISTS idx_teacher_payrolls_teacher_id ON public.teacher_payrolls (teacher_id);

CREATE INDEX IF NOT EXISTS idx_institute_stock_items_institute_id ON public.institute_stock_items (institute_id);
CREATE INDEX IF NOT EXISTS idx_institute_stock_movements_institute_id ON public.institute_stock_movements (institute_id);
CREATE INDEX IF NOT EXISTS idx_institute_stock_movements_stock_item_id ON public.institute_stock_movements (stock_item_id);
CREATE INDEX IF NOT EXISTS idx_admission_enquiries_institute_id ON public.admission_enquiries (institute_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_institute_id ON public.audit_logs (institute_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id ON public.audit_logs (actor_id);
