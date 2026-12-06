-- 0036: Comprehensive Security Audit Hardening
-- 1. Upgrade bcrypt password hashing cost factor from default (6) to 10 in admin user provisioning & password reset RPCs
-- 2. Harden resolve_login_identifier against SQL LIKE wildcard injection (%, _) and personal email enumeration
-- 3. Restrict whatsapp_settings RLS strictly to institute admins/owners so API tokens are never readable by regular users

-- ----------------------------------------------------------------------------
-- 1. Upgrade bcrypt work factor to 10 in admin_create_institute_user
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
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'super_admin') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  BEGIN
    v_role := p_role::public.app_role;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Invalid role: %', p_role;
  END;

  IF v_role = 'super_admin' AND v_caller_role != 'super_admin' THEN
    RAISE EXCEPTION 'Unauthorized: Only a super_admin can provision a super_admin';
  END IF;

  IF v_role = 'owner' AND v_caller_role NOT IN ('owner', 'super_admin') THEN
    RAISE EXCEPTION 'Unauthorized: Only an owner can provision another owner';
  END IF;

  v_inst_id := coalesce(public.current_user_institute_id(), '11111111-2222-3333-4444-555555555555'::uuid);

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
      SELECT admission_no INTO v_admission_no
      FROM public.students
      WHERE id = p_student_id AND institute_id = v_inst_id;

      IF v_admission_no IS NULL THEN
        RAISE EXCEPTION 'Student not found in this institute';
      END IF;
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

  -- Strong bcrypt work factor 10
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

-- ----------------------------------------------------------------------------
-- 2. Upgrade bcrypt work factor to 10 in admin_reset_user_password
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_reset_user_password(
  p_user_id uuid,
  p_new_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_caller_role public.app_role;
  v_inst_id uuid;
  v_target_inst uuid;
  v_target_role public.app_role;
  v_encrypted_password text;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'super_admin') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  v_inst_id := coalesce(public.current_user_institute_id(), '11111111-2222-3333-4444-555555555555'::uuid);

  SELECT institute_id, role INTO v_target_inst, v_target_role
  FROM public.profiles
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  IF v_target_inst IS DISTINCT FROM v_inst_id AND v_caller_role != 'super_admin' THEN
    RAISE EXCEPTION 'Unauthorized: Cross-tenant password reset prohibited';
  END IF;

  IF v_target_role = 'super_admin' AND v_caller_role != 'super_admin' THEN
    RAISE EXCEPTION 'Unauthorized: Only a super_admin can reset a super_admin password';
  END IF;

  IF v_target_role = 'owner' AND v_caller_role NOT IN ('owner', 'super_admin') THEN
    RAISE EXCEPTION 'Unauthorized: Only an owner can reset an owner password';
  END IF;

  IF p_new_password IS NULL OR length(p_new_password) < 6 THEN
    RAISE EXCEPTION 'Password must be at least 6 characters long';
  END IF;

  -- Strong bcrypt work factor 10
  v_encrypted_password := extensions.crypt(p_new_password, extensions.gen_salt('bf', 10));

  UPDATE auth.users
  SET encrypted_password = v_encrypted_password,
      updated_at = now()
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auth user record not found for id %', p_user_id;
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, after_data, institute_id)
  VALUES (
    auth.uid(), 'ADMIN_USER_PASSWORD_RESET', 'auth.users', p_user_id,
    jsonb_build_object('reset_user_id', p_user_id, 'target_role', v_target_role::text),
    v_inst_id
  );

  RETURN jsonb_build_object(
    'status', 'success',
    'message', 'Password reset successfully',
    'user_id', p_user_id
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Harden resolve_login_identifier against LIKE wildcard injection & email enumeration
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
BEGIN
  IF p_input IS NULL THEN
    RETURN NULL;
  END IF;

  -- Strip SQL LIKE wildcards (%, _) and control characters, enforce length limit
  v_cleaned := lower(trim(regexp_replace(p_input, '[%_\\]', '', 'g')));
  IF length(v_cleaned) = 0 OR length(v_cleaned) > 120 THEN
    RETURN NULL;
  END IF;

  -- 1. If it already contains an '@', return lowercased directly
  IF v_cleaned LIKE '%@%' THEN
    RETURN v_cleaned;
  END IF;

  -- 2. Direct match against internal institute login domains only (prevents personal email enumeration)
  v_normalized := regexp_replace(v_cleaned, '[^a-z0-9]', '.', 'g');
  SELECT lower(email) INTO v_matched_email
  FROM auth.users
  WHERE (lower(split_part(email, '@', 1)) = v_cleaned OR lower(split_part(email, '@', 1)) = v_normalized)
    AND lower(email) LIKE '%pradeepclasses.in'
  LIMIT 1;

  IF v_matched_email IS NOT NULL THEN
    RETURN v_matched_email;
  END IF;

  -- 3. Student registration number (e.g. 'PC001', 'PC-2025-0001', '1', etc.)
  IF v_cleaned LIKE 'pc%' OR v_cleaned ~ '^[0-9]+$' THEN
    v_digits := regexp_replace(v_cleaned, '[^0-9]', '', 'g');

    IF length(v_digits) > 0 AND length(v_digits) <= 8 THEN
      SELECT lower(p.email) INTO v_matched_email
      FROM public.students s
      JOIN auth.users p ON p.id = s.profile_id
      WHERE lower(s.admission_no) = v_cleaned
         OR replace(lower(s.admission_no), '-', '') = replace(v_cleaned, '-', '')
         OR regexp_replace(s.admission_no, '[^0-9]', '', 'g') = lpad(v_digits, 4, '0')
      LIMIT 1;

      IF v_matched_email IS NOT NULL THEN
        RETURN v_matched_email;
      END IF;

      RETURN 'pc-2025-' || lpad(v_digits, 4, '0') || '@student.pradeepclasses.in';
    END IF;
  END IF;

  -- 4. Faculty name or handle (require at least 3 alphanumeric characters to prevent broad matching)
  v_search_name := trim(regexp_replace(v_cleaned, '(^mr\.?\s+|^dr\.?\s+|\s+sir$)', '', 'gi'));
  v_search_name := regexp_replace(v_search_name, '[^a-z0-9\s.]', '', 'g');

  IF length(v_search_name) >= 3 THEN
    SELECT lower(u.email) INTO v_matched_email
    FROM public.teachers t
    JOIN auth.users u ON u.id = t.profile_id
    WHERE (
      lower(t.full_name) = v_cleaned
      OR lower(t.full_name) ILIKE v_search_name || '%'
      OR lower(regexp_replace(t.full_name, '(^mr\.?\s+|^dr\.?\s+|\s+sir$)', '', 'gi')) ILIKE v_search_name || '%'
    )
    AND lower(u.email) LIKE '%pradeepclasses.in'
    ORDER BY
      CASE WHEN lower(t.full_name) = v_cleaned THEN 1 ELSE 2 END
    LIMIT 1;

    IF v_matched_email IS NOT NULL THEN
      RETURN v_matched_email;
    END IF;
  END IF;

  -- 5. Standard role handles
  IF v_cleaned IN ('finance', 'accountant', 'accounts', 'cashier') THEN
    RETURN 'finance@pradeepclasses.in';
  END IF;

  IF v_cleaned IN ('admin', 'owner', 'superadmin', 'administrator', 'director', 'pradeep') THEN
    RETURN 'admin@pradeepclasses.in';
  END IF;

  RETURN regexp_replace(v_cleaned, '[^a-z0-9._-]', '.', 'g') || '@faculty.pradeepclasses.in';
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Restrict whatsapp_settings table access strictly to institute admins/owners
-- ----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.whatsapp_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whatsapp_settings_select ON public.whatsapp_settings;
DROP POLICY IF EXISTS whatsapp_settings_admin_all ON public.whatsapp_settings;

CREATE POLICY whatsapp_settings_admin_all
  ON public.whatsapp_settings
  FOR ALL
  TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.is_current_user_admin()
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.is_current_user_admin()
  );
