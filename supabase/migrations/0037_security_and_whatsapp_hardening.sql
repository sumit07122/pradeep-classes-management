-- Migration 0037: Security Hardening (Server-Side Auth Lookup, Rate Limiting & WhatsApp Secret Isolation)
-- Non-destructive migration: preserves all existing institute, student, academic, and financial records.

-- ----------------------------------------------------------------------------
-- 1. Lock down resolve_login_identifier strictly to service_role (zero client enumeration)
--    and remove hardcoded year / guessed email fallbacks.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_login_identifier(p_input text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_cleaned text;
  v_digits text;
  v_matched_email text;
  v_search_name text;
  v_normalized text;
  v_phone_digits text;
BEGIN
  IF p_input IS NULL THEN
    RETURN NULL;
  END IF;

  v_cleaned := lower(trim(regexp_replace(p_input, '[%_\\]', '', 'g')));
  IF length(v_cleaned) = 0 OR length(v_cleaned) > 120 THEN
    RETURN NULL;
  END IF;

  -- 1. Email input: look up exact case-insensitive user email
  IF v_cleaned LIKE '%@%' THEN
    SELECT lower(email) INTO v_matched_email
    FROM auth.users
    WHERE lower(email) = v_cleaned
    LIMIT 1;
    RETURN v_matched_email;
  END IF;

  -- 2. Direct username prefix match on provisioned auth.users (active institute emails)
  v_normalized := regexp_replace(v_cleaned, '[^a-z0-9._-]', '.', 'g');
  SELECT lower(u.email) INTO v_matched_email
  FROM auth.users u
  JOIN public.profiles p ON p.id = u.id
  WHERE coalesce(p.is_active, true) = true
    AND p.role::text IN ('owner', 'admin', 'accountant', 'teacher', 'student')
    AND (
      lower(split_part(u.email, '@', 1)) = v_cleaned
      OR lower(split_part(u.email, '@', 1)) = v_normalized
    )
  LIMIT 1;

  IF v_matched_email IS NOT NULL THEN
    RETURN v_matched_email;
  END IF;

  -- 3. Student admission number lookup (database-backed only, no hardcoded year guesses)
  v_digits := regexp_replace(v_cleaned, '[^0-9]', '', 'g');
  IF v_cleaned LIKE 'pc%' OR (v_cleaned ~ '^[0-9]+$' AND length(v_digits) <= 8) THEN
    SELECT lower(u.email) INTO v_matched_email
    FROM public.students s
    JOIN public.profiles p ON p.id = s.profile_id
    JOIN auth.users u ON u.id = p.id
    WHERE coalesce(p.is_active, true) = true
      AND (
        lower(s.admission_no) = v_cleaned
        OR replace(lower(s.admission_no), '-', '') = replace(v_cleaned, '-', '')
        OR (length(v_digits) > 0 AND regexp_replace(s.admission_no, '[^0-9]', '', 'g') = lpad(v_digits, 4, '0'))
      )
    LIMIT 1;

    IF v_matched_email IS NOT NULL THEN
      RETURN v_matched_email;
    END IF;
  END IF;

  -- 4. Phone number lookup (last 10 digits on active profiles or students)
  v_phone_digits := right(regexp_replace(v_cleaned, '[^0-9]', '', 'g'), 10);
  IF length(v_phone_digits) = 10 THEN
    SELECT lower(u.email) INTO v_matched_email
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
    WHERE coalesce(p.is_active, true) = true
      AND p.role::text IN ('owner', 'admin', 'accountant', 'teacher', 'student')
      AND right(regexp_replace(coalesce(p.phone, u.phone, ''), '[^0-9]', '', 'g'), 10) = v_phone_digits
    LIMIT 1;

    IF v_matched_email IS NOT NULL THEN
      RETURN v_matched_email;
    END IF;
  END IF;

  -- 5. Faculty full name lookup (exact or prefix match, minimum 3 chars)
  v_search_name := trim(regexp_replace(v_cleaned, '(^mr\.?\s+|^dr\.?\s+|\s+sir$)', '', 'gi'));
  v_search_name := regexp_replace(v_search_name, '[^a-z0-9\s.]', '', 'g');

  IF length(v_search_name) >= 3 THEN
    SELECT lower(u.email) INTO v_matched_email
    FROM public.teachers t
    JOIN public.profiles p ON p.id = t.profile_id
    JOIN auth.users u ON u.id = p.id
    WHERE coalesce(p.is_active, true) = true
      AND (
        lower(t.full_name) = v_cleaned
        OR lower(t.full_name) ILIKE v_search_name || '%'
        OR lower(regexp_replace(t.full_name, '(^mr\.?\s+|^dr\.?\s+|\s+sir$)', '', 'gi')) ILIKE v_search_name || '%'
      )
    ORDER BY CASE WHEN lower(t.full_name) = v_cleaned THEN 1 ELSE 2 END
    LIMIT 1;

    IF v_matched_email IS NOT NULL THEN
      RETURN v_matched_email;
    END IF;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_login_identifier(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_login_identifier(text) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. Server-side Login Rate Limiting Table (service_role only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auth_login_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier_hash text NOT NULL,
  ip_hash text NOT NULL,
  failed_count integer NOT NULL DEFAULT 0,
  first_failed_at timestamptz NOT NULL DEFAULT now(),
  last_failed_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  UNIQUE (identifier_hash, ip_hash)
);

CREATE INDEX IF NOT EXISTS idx_auth_login_attempts_locked_until
  ON public.auth_login_attempts (locked_until)
  WHERE locked_until IS NOT NULL;

ALTER TABLE public.auth_login_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.auth_login_attempts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.auth_login_attempts TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Isolate WhatsApp API Secrets out of client-readable whatsapp_settings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_secrets (
  institute_id uuid PRIMARY KEY,
  encrypted_api_token text NOT NULL,
  token_last4 text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

ALTER TABLE public.whatsapp_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.whatsapp_secrets FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.whatsapp_secrets TO service_role;

ALTER TABLE IF EXISTS public.whatsapp_settings
  ADD COLUMN IF NOT EXISTS has_api_token boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS token_last4 text;

-- Preserve any existing configured token into isolated secrets table before dropping plaintext column
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'whatsapp_settings'
      AND column_name = 'api_token'
  ) THEN
    INSERT INTO public.whatsapp_secrets (institute_id, encrypted_api_token, token_last4, updated_at)
    SELECT
      institute_id,
      'legacy:' || trim(api_token),
      right(trim(api_token), 4),
      now()
    FROM public.whatsapp_settings
    WHERE api_token IS NOT NULL AND length(trim(api_token)) > 0
    ON CONFLICT (institute_id) DO UPDATE
      SET encrypted_api_token = EXCLUDED.encrypted_api_token,
          token_last4 = EXCLUDED.token_last4,
          updated_at = now();

    UPDATE public.whatsapp_settings
    SET has_api_token = true,
        token_last4 = right(trim(api_token), 4)
    WHERE api_token IS NOT NULL AND length(trim(api_token)) > 0;

    ALTER TABLE public.whatsapp_settings DROP COLUMN IF EXISTS api_token;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 4. Remove super_admin privileges from remaining authorization helpers/policies
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_create_institute_user(
  p_email text,
  p_password text,
  p_full_name text,
  p_role text,
  p_student_id uuid DEFAULT NULL,
  p_teacher_id uuid DEFAULT NULL,
  p_phone text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_caller_role public.app_role;
  v_inst_id uuid;
  v_user_id uuid;
  v_role public.app_role;
  v_encrypted_password text;
  v_email text;
  v_phone text;
  v_admission_no text;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_role NOT IN ('owner', 'admin', 'accountant', 'teacher', 'student') THEN
    RAISE EXCEPTION 'Invalid role: %', p_role;
  END IF;
  v_role := p_role::public.app_role;

  IF v_role = 'owner' AND v_caller_role != 'owner' THEN
    RAISE EXCEPTION 'Unauthorized: Only an owner can provision another owner';
  END IF;

  v_inst_id := public.current_user_institute_id();
  IF v_inst_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller has no assigned institute';
  END IF;

  IF p_student_id IS NOT NULL AND p_teacher_id IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot link user to both student and teacher record';
  END IF;
  IF p_student_id IS NOT NULL AND v_role != 'student' THEN
    RAISE EXCEPTION 'Cannot link student record to non-student user';
  END IF;
  IF p_teacher_id IS NOT NULL AND v_role != 'teacher' THEN
    RAISE EXCEPTION 'Cannot link teacher record to non-teacher user';
  END IF;

  IF p_student_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.students WHERE id = p_student_id AND institute_id = v_inst_id) THEN
      RAISE EXCEPTION 'Student record not found in this institute';
    END IF;
    IF EXISTS (SELECT 1 FROM public.students WHERE id = p_student_id AND profile_id IS NOT NULL) THEN
      RAISE EXCEPTION 'Student record is already linked to another user account';
    END IF;
  END IF;

  IF p_teacher_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.teachers WHERE id = p_teacher_id AND institute_id = v_inst_id) THEN
      RAISE EXCEPTION 'Teacher record not found in this institute';
    END IF;
    IF EXISTS (SELECT 1 FROM public.teachers WHERE id = p_teacher_id AND profile_id IS NOT NULL) THEN
      RAISE EXCEPTION 'Teacher record is already linked to another user account';
    END IF;
  END IF;

  v_phone := nullif(trim(p_phone), '');
  IF v_phone IS NOT NULL AND EXISTS (SELECT 1 FROM auth.users WHERE phone = v_phone) THEN
    RAISE EXCEPTION 'User with phone % already exists', v_phone;
  END IF;

  IF p_email IS NULL OR trim(p_email) = '' THEN
    IF p_student_id IS NOT NULL THEN
      SELECT admission_no INTO v_admission_no FROM public.students WHERE id = p_student_id AND institute_id = v_inst_id;
      IF v_admission_no IS NULL THEN RAISE EXCEPTION 'Student not found in this institute'; END IF;
      v_email := regexp_replace(lower(trim(v_admission_no)), '[^a-z0-9_-]', '-', 'g') || '@pradeepclasses.in';
    ELSE
      RAISE EXCEPTION 'Email is required';
    END IF;
  ELSE
    v_email := lower(trim(p_email));
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_email) THEN
    RAISE EXCEPTION 'User with email % already exists', v_email;
  END IF;

  IF p_password IS NULL OR length(p_password) < 6 THEN
    RAISE EXCEPTION 'Password must be at least 6 characters long';
  END IF;

  v_encrypted_password := extensions.crypt(p_password, extensions.gen_salt('bf', 10));
  v_user_id := gen_random_uuid();

  PERFORM set_config('institute.internal_bootstrap_in_progress', 'true', true);
  PERFORM set_config('institute.target_institute_id', v_inst_id::text, true);
  PERFORM set_config('institute.target_role', v_role::text, true);

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    phone, phone_confirmed_at, is_sso_user, is_anonymous
  ) VALUES (
    '00000000-0000-0000-0000-000000000000'::uuid, v_user_id, 'authenticated', 'authenticated',
    v_email, v_encrypted_password, now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', p_full_name, 'email_verified', true),
    now(), now(), v_phone,
    CASE WHEN v_phone IS NOT NULL THEN now() ELSE NULL END, false, false
  );

  INSERT INTO auth.identities (
    id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) VALUES (
    gen_random_uuid(), v_user_id, v_user_id::text,
    jsonb_build_object('sub', v_user_id::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now()
  );

  UPDATE public.profiles
  SET phone = v_phone, full_name = p_full_name, role = v_role, institute_id = v_inst_id, is_active = true
  WHERE id = v_user_id;

  IF NOT FOUND THEN
    INSERT INTO public.profiles (id, full_name, role, phone, institute_id, is_active)
    VALUES (v_user_id, p_full_name, v_role, v_phone, v_inst_id, true);
  END IF;

  IF p_student_id IS NOT NULL THEN
    UPDATE public.students
    SET profile_id = v_user_id, phone = coalesce(students.phone, v_phone), email = coalesce(students.email, v_email)
    WHERE id = p_student_id AND institute_id = v_inst_id;
  END IF;

  IF p_teacher_id IS NOT NULL THEN
    UPDATE public.teachers
    SET profile_id = v_user_id, phone = coalesce(teachers.phone, v_phone)
    WHERE id = p_teacher_id AND institute_id = v_inst_id;
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, after_data, institute_id)
  VALUES (
    auth.uid(), 'ADMIN_USER_PROVISIONED', 'profiles', v_user_id,
    jsonb_build_object('email', v_email, 'role', v_role::text, 'full_name', p_full_name, 'linked_student_id', p_student_id, 'linked_teacher_id', p_teacher_id),
    v_inst_id
  );

  PERFORM set_config('institute.internal_bootstrap_in_progress', 'false', true);

  RETURN jsonb_build_object(
    'status', 'success', 'message', 'User provisioned successfully',
    'id', v_user_id, 'email', v_email, 'full_name', p_full_name,
    'role', v_role::text, 'phone', v_phone, 'is_active', true,
    'linked_student_id', p_student_id, 'linked_teacher_id', p_teacher_id
  );
END;
$$;
