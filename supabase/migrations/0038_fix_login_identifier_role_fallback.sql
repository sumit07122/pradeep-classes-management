-- Migration 0038: Database-backed role keyword resolution in resolve_login_identifier
-- Ensures typing 'admin', 'owner', or 'finance' on /login works for active institute accounts
-- even when the provisioned email address does not start with that exact prefix.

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

  -- 3. Role keyword lookup strictly against active provisioned users (zero hardcoded emails)
  IF v_cleaned IN ('admin', 'administrator', 'director') THEN
    SELECT lower(u.email) INTO v_matched_email
    FROM auth.users u
    JOIN public.profiles p ON p.id = u.id
    WHERE coalesce(p.is_active, true) = true
      AND p.role::text IN ('admin', 'owner')
    ORDER BY CASE WHEN p.role::text = 'admin' THEN 1 ELSE 2 END, p.created_at ASC
    LIMIT 1;

    IF v_matched_email IS NOT NULL THEN
      RETURN v_matched_email;
    END IF;
  END IF;

  IF v_cleaned IN ('owner', 'pradeep') THEN
    SELECT lower(u.email) INTO v_matched_email
    FROM auth.users u
    JOIN public.profiles p ON p.id = u.id
    WHERE coalesce(p.is_active, true) = true
      AND p.role::text IN ('owner', 'admin')
    ORDER BY CASE WHEN p.role::text = 'owner' THEN 1 ELSE 2 END, p.created_at ASC
    LIMIT 1;

    IF v_matched_email IS NOT NULL THEN
      RETURN v_matched_email;
    END IF;
  END IF;

  IF v_cleaned IN ('finance', 'accountant', 'accounts', 'cashier') THEN
    SELECT lower(u.email) INTO v_matched_email
    FROM auth.users u
    JOIN public.profiles p ON p.id = u.id
    WHERE coalesce(p.is_active, true) = true
      AND p.role::text = 'accountant'
    ORDER BY p.created_at ASC
    LIMIT 1;

    IF v_matched_email IS NOT NULL THEN
      RETURN v_matched_email;
    END IF;
  END IF;

  -- 4. Student admission number lookup (database-backed only, no hardcoded year guesses)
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

  -- 5. Phone number lookup (last 10 digits on active profiles or students)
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

  -- 6. Faculty full name lookup (exact or prefix match, minimum 3 chars)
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
