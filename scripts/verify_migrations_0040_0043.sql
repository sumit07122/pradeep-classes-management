-- ============================================================================
-- Read-Only Post-Migration Verification Script (Migrations 0040 - 0043)
-- Safe to run in Supabase SQL Editor against staging or production.
-- Makes ZERO data or schema mutations.
-- ============================================================================

-- 1. Confirm new Migration 0043 tables exist and have Row Level Security ON
SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'schools',
    'student_admission_date_audits',
    'institute_onboarding_progress',
    'students',
    'student_documents',
    'auth_login_attempts',
    'whatsapp_secrets'
  )
ORDER BY c.relname;

-- 2. Confirm extended student admission & school columns exist on public.students
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'students'
  AND column_name IN (
    'school_id',
    'school_name',
    'school_board',
    'school_type',
    'school_address',
    'school_district',
    'previous_school_name',
    'previous_class',
    'academic_session',
    'admission_type',
    'admission_source',
    'subjects_enrolled',
    'alternate_phone',
    'blood_group',
    'nationality',
    'district',
    'state',
    'pincode',
    'father_name',
    'father_phone',
    'father_occupation',
    'mother_name',
    'mother_phone',
    'mother_occupation',
    'guardian_address'
  )
ORDER BY column_name;

-- 3. Confirm student-documents bucket is PRIVATE (public = false)
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id IN ('student-documents', 'student-photos')
ORDER BY id;

-- 4. Confirm tenant-isolated storage RLS policies exist on storage.objects
SELECT policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND policyname LIKE 'student_docs_%'
ORDER BY policyname;

-- 5. Confirm zero legacy super_admin references remain in any public RLS policy
SELECT schemaname, tablename, policyname
FROM pg_policies
WHERE schemaname = 'public'
  AND (
    policyname ILIKE '%super_admin%'
    OR qual ILIKE '%super_admin%'
    OR with_check ILIKE '%super_admin%'
  );

-- 6. Confirm atomic login rate-limit RPCs exist and are restricted from anon/authenticated
SELECT
  p.proname AS function_name,
  p.prosecdef AS security_definer,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_can_exec,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_can_exec
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'auth_check_rate_limit',
    'auth_record_failed_login',
    'auth_clear_login_attempts',
    'resolve_public_institute_id'
  )
ORDER BY p.proname;
