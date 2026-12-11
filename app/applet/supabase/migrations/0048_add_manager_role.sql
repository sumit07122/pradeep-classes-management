-- Migration 0048: Add 'manager' role to app_role enum and admin_create_institute_user
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'manager';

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
SET search_path = public, auth, extensions, pg_temp
AS $$
DECLARE
  v_caller_role public.app_role;
  v_inst_id uuid;
  v_user_id uuid;
  v_role public.app_role;
  v_encrypted_password text;
  v_email text;
  v_is_synthetic_email boolean := false;
  v_phone text;
  v_auth_phone text;
  v_admission_no text;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_role NOT IN ('owner', 'admin', 'manager', 'accountant', 'teacher', 'student') THEN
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
  
  -- If email is provided, create in auth.users
  IF p_email IS NOT NULL AND length(trim(p_email)) > 0 THEN
    v_email := lower(trim(p_email));
  ELSE
    -- Generate synthetic email for non-email staff/students
    v_email := lower(regexp_replace(p_full_name, '[^a-z0-9]', '', 'g')) || '_' || floor(random() * 900 + 100)::text || '@pradeepclasses.in';
    v_is_synthetic_email := true;
  END IF;

  -- Check if email exists in auth.users
  IF EXISTS (SELECT 1 FROM auth.users WHERE email = v_email) THEN
    -- If duplicate synthetic email, append random suffix
    IF v_is_synthetic_email THEN
      v_email := lower(regexp_replace(p_full_name, '[^a-z0-9]', '', 'g')) || '_' || floor(random() * 90000 + 10000)::text || '@pradeepclasses.in';
    ELSE
      RAISE EXCEPTION 'Email address is already registered: %', v_email;
    END IF;
  END IF;

  v_encrypted_password := extensions.crypt(p_password, extensions.gen_salt('bf', 10));

  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    recovery_sent_at,
    last_sign_in_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    email_change,
    email_change_token_new,
    recovery_token
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    gen_random_uuid(),
    'authenticated',
    'authenticated',
    v_email,
    v_encrypted_password,
    now(),
    now(),
    now(),
    '{"provider":"email","providers":["email"]}',
    jsonb_build_object('full_name', p_full_name, 'role', v_role::text),
    now(),
    now(),
    '',
    '',
    '',
    ''
  )
  RETURNING id INTO v_user_id;

  INSERT INTO public.profiles (
    id,
    institute_id,
    full_name,
    role,
    phone,
    is_active,
    created_at
  ) VALUES (
    v_user_id,
    v_inst_id,
    p_full_name,
    v_role,
    v_phone,
    true,
    now()
  );

  IF p_student_id IS NOT NULL THEN
    UPDATE public.students
    SET profile_id = v_user_id
    WHERE id = p_student_id;
  END IF;

  IF p_teacher_id IS NOT NULL THEN
    UPDATE public.teachers
    SET profile_id = v_user_id
    WHERE id = p_teacher_id;
  END IF;

  RETURN jsonb_build_object(
    'id', v_user_id,
    'email', v_email,
    'full_name', p_full_name,
    'role', v_role::text,
    'phone', v_phone,
    'is_active', true,
    'created_at', now(),
    'linked_student_id', p_student_id,
    'linked_teacher_id', p_teacher_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_create_institute_user(text, text, text, text, uuid, uuid, text) TO authenticated;
