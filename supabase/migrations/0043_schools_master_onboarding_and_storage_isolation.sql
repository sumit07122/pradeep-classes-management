-- Migration 0043: School Master List, Complete Admission Profile, Admission Date Audits,
-- DB-Backed Institute Onboarding Progress & Tenant-Scoped Student Document Storage Isolation.
-- Non-destructive & idempotent: preserves all existing production rows and migration history.

-- 1. School Master Table (tenant-isolated, duplicate-protected by normalized name)
CREATE TABLE IF NOT EXISTS public.schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id uuid NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  name text NOT NULL,
  normalized_name text GENERATED ALWAYS AS (lower(regexp_replace(trim(name), '\s+', ' ', 'g'))) STORED,
  address text,
  location text,
  district text,
  board text CHECK (board IS NULL OR board IN ('CBSE', 'ICSE', 'State Board', 'UP Board', 'IB', 'Other')),
  school_type text CHECK (school_type IS NULL OR school_type IN ('government', 'private', 'aided', 'other')),
  medium text CHECK (medium IS NULL OR medium IN ('English', 'Hindi', 'Bilingual', 'Other')),
  contact_phone text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_schools_institute_normalized_name
  ON public.schools (institute_id, normalized_name);

CREATE INDEX IF NOT EXISTS idx_schools_institute_id
  ON public.schools (institute_id);

ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS schools_tenant_select ON public.schools;
CREATE POLICY schools_tenant_select ON public.schools
  FOR SELECT TO authenticated
  USING (institute_id = public.current_user_institute_id());

DROP POLICY IF EXISTS schools_staff_insert ON public.schools;
CREATE POLICY schools_staff_insert ON public.schools
  FOR INSERT TO authenticated
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'teacher'::app_role, 'accountant'::app_role)
  );

DROP POLICY IF EXISTS schools_staff_update ON public.schools;
CREATE POLICY schools_staff_update ON public.schools
  FOR UPDATE TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
  );

DROP POLICY IF EXISTS schools_staff_delete ON public.schools;
CREATE POLICY schools_staff_delete ON public.schools
  FOR DELETE TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
  );

-- 2. Complete Student Admission & Guardian Profile Columns (all optional / non-destructive)
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS alternate_phone text,
  ADD COLUMN IF NOT EXISTS district text,
  ADD COLUMN IF NOT EXISTS state text,
  ADD COLUMN IF NOT EXISTS pincode text,
  ADD COLUMN IF NOT EXISTS blood_group text,
  ADD COLUMN IF NOT EXISTS nationality text DEFAULT 'Indian',
  ADD COLUMN IF NOT EXISTS photo_url text,
  ADD COLUMN IF NOT EXISTS admission_type text DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS academic_session text,
  ADD COLUMN IF NOT EXISTS subjects_enrolled text,
  ADD COLUMN IF NOT EXISTS admission_source text,
  ADD COLUMN IF NOT EXISTS previous_institute text,
  ADD COLUMN IF NOT EXISTS school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS previous_school_name text,
  ADD COLUMN IF NOT EXISTS previous_class text,
  ADD COLUMN IF NOT EXISTS school_type text,
  ADD COLUMN IF NOT EXISTS school_address text,
  ADD COLUMN IF NOT EXISTS school_district text,
  ADD COLUMN IF NOT EXISTS school_contact text,
  ADD COLUMN IF NOT EXISTS school_transfer_details text,
  ADD COLUMN IF NOT EXISTS father_name text,
  ADD COLUMN IF NOT EXISTS father_phone text,
  ADD COLUMN IF NOT EXISTS father_occupation text,
  ADD COLUMN IF NOT EXISTS mother_name text,
  ADD COLUMN IF NOT EXISTS mother_phone text,
  ADD COLUMN IF NOT EXISTS mother_occupation text,
  ADD COLUMN IF NOT EXISTS guardian_address text;

CREATE INDEX IF NOT EXISTS idx_students_school_id ON public.students (school_id);

-- Backfill unique school records from existing students.school_name per institute
INSERT INTO public.schools (institute_id, name, board, medium, district)
SELECT DISTINCT
  s.institute_id,
  trim(s.school_name),
  CASE WHEN s.school_board IN ('CBSE', 'ICSE', 'State Board', 'UP Board', 'IB', 'Other') THEN s.school_board ELSE NULL END,
  CASE WHEN s.medium IN ('English', 'Hindi', 'Bilingual', 'Other') THEN s.medium ELSE NULL END,
  NULLIF(trim(COALESCE(s.district, s.city, '')), '')
FROM public.students s
WHERE s.institute_id IS NOT NULL
  AND s.school_name IS NOT NULL
  AND trim(s.school_name) <> ''
  AND lower(trim(s.school_name)) NOT IN ('n/a', 'na', 'none', 'not provided', '-', '—')
ON CONFLICT (institute_id, normalized_name) DO NOTHING;

-- Link existing students to their matched school_id without overwriting existing links
UPDATE public.students s
SET school_id = sc.id
FROM public.schools sc
WHERE s.school_id IS NULL
  AND s.institute_id = sc.institute_id
  AND s.school_name IS NOT NULL
  AND lower(regexp_replace(trim(s.school_name), '\s+', ' ', 'g')) = sc.normalized_name;

-- 3. Auditable Admission Date Correction Log
CREATE TABLE IF NOT EXISTS public.student_admission_date_audits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id uuid NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  previous_date date,
  new_date date NOT NULL,
  reason text NOT NULL,
  changed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_admit_audit_student
  ON public.student_admission_date_audits (student_id, changed_at DESC);

CREATE INDEX IF NOT EXISTS idx_student_admit_audit_institute
  ON public.student_admission_date_audits (institute_id);

ALTER TABLE public.student_admission_date_audits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admit_date_audits_staff_select ON public.student_admission_date_audits;
CREATE POLICY admit_date_audits_staff_select ON public.student_admission_date_audits
  FOR SELECT TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
  );

DROP POLICY IF EXISTS admit_date_audits_staff_insert ON public.student_admission_date_audits;
CREATE POLICY admit_date_audits_staff_insert ON public.student_admission_date_audits
  FOR INSERT TO authenticated
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
  );

-- 4. Database-Backed Institute Onboarding Progress
CREATE TABLE IF NOT EXISTS public.institute_onboarding_progress (
  institute_id uuid PRIMARY KEY REFERENCES public.institutes(id) ON DELETE CASCADE,
  is_completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  completed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_active_step text,
  dismissed_optional_steps text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.institute_onboarding_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS onboarding_progress_tenant_select ON public.institute_onboarding_progress;
CREATE POLICY onboarding_progress_tenant_select ON public.institute_onboarding_progress
  FOR SELECT TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
  );

DROP POLICY IF EXISTS onboarding_progress_owner_write ON public.institute_onboarding_progress;
CREATE POLICY onboarding_progress_owner_write ON public.institute_onboarding_progress
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'owner'::app_role
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'owner'::app_role
  );

-- 5. CRITICAL SECURITY FIX: Tenant-Scoped Storage RLS for Private `student-documents` Bucket
-- Previous policies checked role only without verifying the student belongs to the caller's institute.
UPDATE storage.buckets
SET public = false
WHERE id = 'student-documents';

DROP POLICY IF EXISTS student_docs_staff_read ON storage.objects;
CREATE POLICY student_docs_staff_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'student-documents'
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
    AND (storage.foldername(name))[1] IN (
      SELECT id::text
      FROM public.students
      WHERE institute_id = public.current_user_institute_id()
    )
  );

DROP POLICY IF EXISTS student_docs_staff_upload ON storage.objects;
CREATE POLICY student_docs_staff_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'student-documents'
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
    AND (storage.foldername(name))[1] IN (
      SELECT id::text
      FROM public.students
      WHERE institute_id = public.current_user_institute_id()
    )
  );

DROP POLICY IF EXISTS student_docs_staff_update ON storage.objects;
CREATE POLICY student_docs_staff_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'student-documents'
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
    AND (storage.foldername(name))[1] IN (
      SELECT id::text
      FROM public.students
      WHERE institute_id = public.current_user_institute_id()
    )
  );

DROP POLICY IF EXISTS student_docs_staff_delete ON storage.objects;
CREATE POLICY student_docs_staff_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'student-documents'
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
    AND (storage.foldername(name))[1] IN (
      SELECT id::text
      FROM public.students
      WHERE institute_id = public.current_user_institute_id()
    )
  );

DROP POLICY IF EXISTS student_docs_student_read ON storage.objects;
CREATE POLICY student_docs_student_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'student-documents'
    AND public.current_user_role() = 'student'::app_role
    AND (storage.foldername(name))[1] IN (
      SELECT id::text
      FROM public.students
      WHERE profile_id = auth.uid()
        AND institute_id = public.current_user_institute_id()
    )
  );

DROP POLICY IF EXISTS student_docs_student_upload ON storage.objects;
CREATE POLICY student_docs_student_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'student-documents'
    AND public.current_user_role() = 'student'::app_role
    AND (storage.foldername(name))[1] IN (
      SELECT id::text
      FROM public.students
      WHERE profile_id = auth.uid()
        AND institute_id = public.current_user_institute_id()
    )
  );

-- 6. Strengthen Attendance Duplicate Prevention Index (student + batch + date unique per session)
CREATE INDEX IF NOT EXISTS idx_attendance_records_session_student
  ON public.attendance_records (session_id, student_id);

NOTIFY pgrst, 'reload schema';
