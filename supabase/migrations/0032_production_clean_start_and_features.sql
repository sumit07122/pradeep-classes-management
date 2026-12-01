-- Migration: 0032_production_clean_start_and_features.sql
-- Description:
--   1. Add timetable settings (sunday_holiday, timetable_slots) to institute_settings
--   2. Add update_own_student_profile RPC so students can update their own email & birthday
--   3. Allow teachers to add/edit syllabus chapters & topics and super_admin to edit timetables

ALTER TABLE public.institute_settings
  ADD COLUMN IF NOT EXISTS sunday_holiday BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS timetable_slots JSONB NOT NULL DEFAULT '[{"start":"09:00","end":"10:30","label":"09:00 AM - 10:30 AM"},{"start":"11:00","end":"12:30","label":"11:00 AM - 12:30 PM"},{"start":"14:00","end":"15:30","label":"02:00 PM - 03:30 PM"},{"start":"16:00","end":"17:30","label":"04:00 PM - 05:30 PM"},{"start":"18:00","end":"19:30","label":"06:00 PM - 07:30 PM"}]'::jsonb;

CREATE OR REPLACE FUNCTION public.update_own_student_profile(
  p_email TEXT DEFAULT NULL,
  p_date_of_birth DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_student_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthenticated';
  END IF;

  SELECT role::text INTO v_role FROM public.profiles WHERE id = v_uid;
  IF v_role IS NULL OR v_role NOT IN ('student', 'owner', 'admin', 'super_admin') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT id INTO v_student_id FROM public.students WHERE profile_id = v_uid LIMIT 1;
  IF v_student_id IS NULL THEN
    RAISE EXCEPTION 'Linked student record not found';
  END IF;

  UPDATE public.students
  SET
    email = CASE WHEN p_email IS NOT NULL THEN NULLIF(TRIM(p_email), '') ELSE email END,
    date_of_birth = COALESCE(p_date_of_birth, date_of_birth),
    updated_at = now()
  WHERE id = v_student_id;

  RETURN jsonb_build_object(
    'success', true,
    'student_id', v_student_id,
    'email', NULLIF(TRIM(COALESCE(p_email, '')), ''),
    'date_of_birth', p_date_of_birth
  );
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='syllabus_chapters' AND policyname='syllabus_chapters_teacher_write') THEN
    CREATE POLICY syllabus_chapters_teacher_write ON public.syllabus_chapters FOR ALL TO authenticated
      USING (public.current_user_role() IN ('super_admin'::app_role, 'owner'::app_role, 'admin'::app_role, 'teacher'::app_role))
      WITH CHECK (public.current_user_role() IN ('super_admin'::app_role, 'owner'::app_role, 'admin'::app_role, 'teacher'::app_role));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='syllabus_topics' AND policyname='syllabus_topics_teacher_write') THEN
    CREATE POLICY syllabus_topics_teacher_write ON public.syllabus_topics FOR ALL TO authenticated
      USING (public.current_user_role() IN ('super_admin'::app_role, 'owner'::app_role, 'admin'::app_role, 'teacher'::app_role))
      WITH CHECK (public.current_user_role() IN ('super_admin'::app_role, 'owner'::app_role, 'admin'::app_role, 'teacher'::app_role));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='timetables' AND policyname='timetables_super_admin_all') THEN
    CREATE POLICY timetables_super_admin_all ON public.timetables FOR ALL TO authenticated
      USING (public.current_user_role() = 'super_admin'::app_role)
      WITH CHECK (public.current_user_role() = 'super_admin'::app_role);
  END IF;
END $$;
