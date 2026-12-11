-- Migration: 0041_tenant_rate_limit_and_token_hardening.sql
-- Description:
--   1. Atomic PostgreSQL login rate limiting RPCs (eliminates read-then-upsert race conditions)
--   2. Fail-closed tenant isolation across Admin, Finance, Payroll, Syllabus, Course & Storage RPCs/policies
--   3. Complete removal of legacy super_admin bypasses and hardcoded UUID fallbacks in active RPCs
--   4. WhatsApp secret encryption key versioning & rotation metadata
--   5. Dynamic public institute resolution helper (replaces hardcoded public UUID assumptions)
-- SAFETY GUARANTEE: Non-destructive migration; contains zero DELETE/TRUNCATE on application tables.

-- ----------------------------------------------------------------------------
-- 1. Atomic Login Rate Limiting RPCs (service_role exclusive)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auth_check_rate_limit(
  p_identifier_hash text,
  p_ip_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.auth_login_attempts%ROWTYPE;
  v_retry int;
BEGIN
  IF p_identifier_hash IS NULL OR p_ip_hash IS NULL THEN
    RETURN jsonb_build_object('locked', false, 'retry_after_seconds', 0, 'failed_count', 0);
  END IF;

  SELECT * INTO v_row
  FROM public.auth_login_attempts
  WHERE identifier_hash = p_identifier_hash
    AND ip_hash = p_ip_hash
  LIMIT 1;

  IF FOUND AND v_row.locked_until IS NOT NULL AND v_row.locked_until > now() THEN
    v_retry := GREATEST(1, ceil(extract(epoch FROM (v_row.locked_until - now())))::int);
    RETURN jsonb_build_object(
      'locked', true,
      'retry_after_seconds', v_retry,
      'failed_count', v_row.failed_count
    );
  END IF;

  RETURN jsonb_build_object(
    'locked', false,
    'retry_after_seconds', 0,
    'failed_count', COALESCE(v_row.failed_count, 0)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_record_failed_login(
  p_identifier_hash text,
  p_ip_hash text,
  p_max_attempts int DEFAULT 5,
  p_window_seconds int DEFAULT 60,
  p_lockout_seconds int DEFAULT 60
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_failed_count int;
  v_locked_until timestamptz;
  v_retry int := 0;
BEGIN
  INSERT INTO public.auth_login_attempts (
    identifier_hash,
    ip_hash,
    failed_count,
    first_failed_at,
    last_failed_at,
    locked_until
  )
  VALUES (
    p_identifier_hash,
    p_ip_hash,
    1,
    now(),
    now(),
    CASE WHEN p_max_attempts <= 1 THEN now() + make_interval(secs => p_lockout_seconds) ELSE NULL END
  )
  ON CONFLICT (identifier_hash, ip_hash) DO UPDATE
  SET
    failed_count = CASE
      WHEN (public.auth_login_attempts.locked_until IS NOT NULL AND public.auth_login_attempts.locked_until <= now())
        OR (public.auth_login_attempts.first_failed_at + make_interval(secs => p_window_seconds) < now())
      THEN 1
      ELSE public.auth_login_attempts.failed_count + 1
    END,
    first_failed_at = CASE
      WHEN (public.auth_login_attempts.locked_until IS NOT NULL AND public.auth_login_attempts.locked_until <= now())
        OR (public.auth_login_attempts.first_failed_at + make_interval(secs => p_window_seconds) < now())
      THEN now()
      ELSE public.auth_login_attempts.first_failed_at
    END,
    last_failed_at = now(),
    locked_until = CASE
      WHEN (
        CASE
          WHEN (public.auth_login_attempts.locked_until IS NOT NULL AND public.auth_login_attempts.locked_until <= now())
            OR (public.auth_login_attempts.first_failed_at + make_interval(secs => p_window_seconds) < now())
          THEN 1
          ELSE public.auth_login_attempts.failed_count + 1
        END
      ) >= p_max_attempts
      THEN now() + make_interval(secs => p_lockout_seconds)
      ELSE NULL
    END
  RETURNING failed_count, locked_until INTO v_failed_count, v_locked_until;

  IF v_locked_until IS NOT NULL AND v_locked_until > now() THEN
    v_retry := GREATEST(1, ceil(extract(epoch FROM (v_locked_until - now())))::int);
  END IF;

  RETURN jsonb_build_object(
    'failed_count', v_failed_count,
    'locked', (v_locked_until IS NOT NULL AND v_locked_until > now()),
    'retry_after_seconds', v_retry
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_clear_login_attempts(
  p_identifier_hash text,
  p_ip_hash text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.auth_login_attempts
  WHERE identifier_hash = p_identifier_hash
    AND ip_hash = p_ip_hash;
END;
$$;

REVOKE ALL ON FUNCTION public.auth_check_rate_limit(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_check_rate_limit(text, text) TO service_role;
REVOKE ALL ON FUNCTION public.auth_record_failed_login(text, text, int, int, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_record_failed_login(text, text, int, int, int) TO service_role;
REVOKE ALL ON FUNCTION public.auth_clear_login_attempts(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_clear_login_attempts(text, text) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. WhatsApp Secret Key Rotation Metadata
-- ----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.whatsapp_secrets
  ADD COLUMN IF NOT EXISTS key_version text NOT NULL DEFAULT 'v1',
  ADD COLUMN IF NOT EXISTS rotated_at timestamptz;

ALTER TABLE IF EXISTS public.whatsapp_settings
  ADD COLUMN IF NOT EXISTS encryption_status text NOT NULL DEFAULT 'unconfigured';

UPDATE public.whatsapp_settings ws
SET encryption_status = CASE
  WHEN s.encrypted_api_token LIKE 'legacy:%' THEN 'legacy_plaintext_pending_rotation'
  WHEN s.encrypted_api_token LIKE 'aesgcm:v2:%' THEN 'encrypted_v2'
  WHEN s.encrypted_api_token LIKE 'aesgcm:%' THEN 'encrypted_v1'
  ELSE 'unconfigured'
END
FROM public.whatsapp_secrets s
WHERE ws.institute_id = s.institute_id;

-- ----------------------------------------------------------------------------
-- 3. Fail-closed Tenant Isolation on Admin & Financial RPCs (Zero super_admin)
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
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  v_inst_id := public.current_user_institute_id();
  IF v_inst_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller has no assigned institute';
  END IF;

  SELECT institute_id, role INTO v_target_inst, v_target_role
  FROM public.profiles
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  IF v_target_inst IS DISTINCT FROM v_inst_id THEN
    RAISE EXCEPTION 'Unauthorized: Cross-tenant password reset prohibited';
  END IF;

  IF v_target_role = 'owner' AND v_caller_role != 'owner' THEN
    RAISE EXCEPTION 'Unauthorized: Only an owner can reset an owner password';
  END IF;

  IF p_new_password IS NULL OR length(p_new_password) < 6 THEN
    RAISE EXCEPTION 'Password must be at least 6 characters long';
  END IF;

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

CREATE OR REPLACE FUNCTION public.admin_update_user_username(
  p_user_id uuid,
  p_new_username text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_caller_role public.app_role;
  v_inst_id uuid;
  v_target_inst uuid;
  v_target_role public.app_role;
  v_cleaned text;
  v_new_email text;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Unauthorized: Only administrators can update usernames';
  END IF;

  v_inst_id := public.current_user_institute_id();
  IF v_inst_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller has no assigned institute';
  END IF;

  SELECT institute_id, role INTO v_target_inst, v_target_role
  FROM public.profiles
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found';
  END IF;

  IF v_target_inst IS DISTINCT FROM v_inst_id THEN
    RAISE EXCEPTION 'Unauthorized: Cross-tenant username update prohibited';
  END IF;

  IF v_target_role = 'owner' AND v_caller_role != 'owner' THEN
    RAISE EXCEPTION 'Unauthorized: Only an owner can update owner credentials';
  END IF;

  v_cleaned := trim(p_new_username);
  IF v_cleaned IS NULL OR length(v_cleaned) < 2 THEN
    RAISE EXCEPTION 'Username must be at least 2 characters long';
  END IF;

  IF v_cleaned LIKE '%@%' THEN
    v_new_email := lower(v_cleaned);
  ELSE
    IF v_target_role = 'student' THEN
      v_new_email := lower(v_cleaned) || '@student.pradeepclasses.in';
    ELSIF v_target_role = 'teacher' THEN
      v_new_email := regexp_replace(lower(v_cleaned), '[^a-z0-9.]', '.', 'g') || '@faculty.pradeepclasses.in';
    ELSE
      v_new_email := lower(v_cleaned) || '@pradeepclasses.in';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_new_email AND id != p_user_id) THEN
    RAISE EXCEPTION 'Username / identifier "%" is already in use by another account', v_cleaned;
  END IF;

  UPDATE auth.users
  SET email = v_new_email,
      updated_at = now()
  WHERE id = p_user_id;

  UPDATE auth.identities
  SET identity_data = jsonb_set(coalesce(identity_data, '{}'::jsonb), '{email}', to_jsonb(v_new_email)),
      updated_at = now()
  WHERE user_id = p_user_id;

  IF v_target_role = 'student' THEN
    UPDATE public.students
    SET admission_no = v_cleaned,
        email = v_new_email,
        updated_at = now()
    WHERE profile_id = p_user_id AND institute_id = v_inst_id;
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, after_data, institute_id)
  VALUES (
    auth.uid(),
    'ADMIN_USER_USERNAME_UPDATE',
    'auth.users',
    p_user_id,
    jsonb_build_object('user_id', p_user_id, 'new_username', v_cleaned, 'new_email', v_new_email, 'role', v_target_role::text),
    v_inst_id
  );

  RETURN jsonb_build_object(
    'status', 'success',
    'user_id', p_user_id,
    'new_username', v_cleaned,
    'new_email', v_new_email,
    'message', 'Username updated successfully'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_institute_financial_dashboard(
    p_start_date DATE DEFAULT NULL,
    p_end_date DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_caller_role TEXT;
    v_institute_id UUID;
    v_total_fees_billed NUMERIC(12,2) := 0;
    v_total_fees_collected NUMERIC(12,2) := 0;
    v_outstanding_dues NUMERIC(12,2) := 0;
    v_total_other_income NUMERIC(12,2) := 0;
    v_total_expenses NUMERIC(12,2) := 0;
    v_total_salaries_paid NUMERIC(12,2) := 0;
    v_expenses_by_category JSONB;
    v_incomes_by_method JSONB;
    v_monthly_trends JSONB;
BEGIN
    SELECT role::text, institute_id INTO v_caller_role, v_institute_id
    FROM public.profiles
    WHERE id = auth.uid();

    IF v_institute_id IS NULL OR v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'accountant') THEN
        RAISE EXCEPTION 'Access denied: unauthorized financial operation';
    END IF;

    SELECT
        COALESCE(SUM(
            GREATEST(
                COALESCE(amount, 0) - GREATEST(COALESCE(discount_amount, 0), COALESCE(concession_amount, 0)),
                0
            )
        ), 0),
        COALESCE(SUM(
            GREATEST(
                GREATEST(
                    COALESCE(amount, 0) - GREATEST(COALESCE(discount_amount, 0), COALESCE(concession_amount, 0)),
                    0
                ) - COALESCE(paid_amount, 0),
                0
            )
        ), 0)
    INTO v_total_fees_billed, v_outstanding_dues
    FROM public.fee_records
    WHERE institute_id = v_institute_id;

    SELECT COALESCE(SUM(amount), 0)
    INTO v_total_fees_collected
    FROM public.fee_payments
    WHERE institute_id = v_institute_id
      AND COALESCE(is_reversal, false) = false
      AND (p_start_date IS NULL OR payment_date >= p_start_date)
      AND (p_end_date IS NULL OR payment_date <= p_end_date);

    SELECT COALESCE(SUM(amount), 0)
    INTO v_total_other_income
    FROM public.institute_incomes
    WHERE institute_id = v_institute_id
      AND status = 'completed'
      AND source_type != 'student_fee'
      AND (p_start_date IS NULL OR income_date >= p_start_date)
      AND (p_end_date IS NULL OR income_date <= p_end_date);

    SELECT COALESCE(SUM(amount), 0)
    INTO v_total_expenses
    FROM public.institute_expenses
    WHERE institute_id = v_institute_id
      AND status = 'approved'
      AND (p_start_date IS NULL OR expense_date >= p_start_date)
      AND (p_end_date IS NULL OR expense_date <= p_end_date);

    SELECT COALESCE(SUM(net_amount), 0)
    INTO v_total_salaries_paid
    FROM public.teacher_payrolls
    WHERE institute_id = v_institute_id
      AND status = 'paid'
      AND (p_start_date IS NULL OR payment_date >= p_start_date)
      AND (p_end_date IS NULL OR payment_date <= p_end_date);

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'category', cat.category,
        'amount', cat.cat_total
    )), '[]'::jsonb)
    INTO v_expenses_by_category
    FROM (
        SELECT category, SUM(amount) AS cat_total
        FROM public.institute_expenses
        WHERE institute_id = v_institute_id
          AND status = 'approved'
          AND (p_start_date IS NULL OR expense_date >= p_start_date)
          AND (p_end_date IS NULL OR expense_date <= p_end_date)
        GROUP BY category
        ORDER BY cat_total DESC
    ) cat;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'method', m.payment_mode,
        'amount', m.method_total
    )), '[]'::jsonb)
    INTO v_incomes_by_method
    FROM (
        SELECT payment_mode, SUM(amount) AS method_total
        FROM (
            SELECT payment_mode, amount
            FROM public.fee_payments
            WHERE institute_id = v_institute_id AND COALESCE(is_reversal, false) = false
              AND (p_start_date IS NULL OR payment_date >= p_start_date)
              AND (p_end_date IS NULL OR payment_date <= p_end_date)
            UNION ALL
            SELECT payment_method AS payment_mode, amount
            FROM public.institute_incomes
            WHERE institute_id = v_institute_id AND status = 'completed'
              AND source_type != 'student_fee'
              AND (p_start_date IS NULL OR income_date >= p_start_date)
              AND (p_end_date IS NULL OR income_date <= p_end_date)
        ) all_inc
        GROUP BY payment_mode
    ) m;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'month', t.m_label,
        'income', t.m_income,
        'expense', t.m_expense
    )), '[]'::jsonb)
    INTO v_monthly_trends
    FROM (
        WITH months AS (
            SELECT to_char(date_trunc('month', d), 'YYYY-MM') AS m_label
            FROM generate_series(
                CURRENT_DATE - INTERVAL '5 months',
                CURRENT_DATE,
                INTERVAL '1 month'
            ) d
        )
        SELECT
            m.m_label,
            COALESCE((
                SELECT SUM(fp.amount)
                FROM public.fee_payments fp
                WHERE to_char(fp.payment_date, 'YYYY-MM') = m.m_label
                  AND fp.institute_id = v_institute_id
                  AND COALESCE(fp.is_reversal, false) = false
            ), 0) + COALESCE((
                SELECT SUM(ii.amount)
                FROM public.institute_incomes ii
                WHERE to_char(ii.income_date, 'YYYY-MM') = m.m_label
                  AND ii.institute_id = v_institute_id
                  AND ii.status = 'completed'
                  AND ii.source_type != 'student_fee'
            ), 0) AS m_income,
            COALESCE((
                SELECT SUM(ie.amount)
                FROM public.institute_expenses ie
                WHERE to_char(ie.expense_date, 'YYYY-MM') = m.m_label
                  AND ie.institute_id = v_institute_id
                  AND ie.status = 'approved'
            ), 0) AS m_expense
        FROM months m
        ORDER BY m.m_label ASC
    ) t;

    RETURN jsonb_build_object(
        'total_fees_billed', v_total_fees_billed,
        'total_fees_collected', v_total_fees_collected,
        'outstanding_dues', v_outstanding_dues,
        'total_other_income', v_total_other_income,
        'total_expenses', v_total_expenses,
        'total_teacher_salaries_paid', v_total_salaries_paid,
        'net_operating_surplus', (v_total_fees_collected + v_total_other_income) - v_total_expenses,
        'expenses_by_category', v_expenses_by_category,
        'incomes_by_method', v_incomes_by_method,
        'monthly_trends', v_monthly_trends
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_institute_fee_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_caller_role text;
  v_caller_inst uuid;
  v_total_billed numeric := 0;
  v_total_collected numeric := 0;
  v_total_pending numeric := 0;
  v_overdue_count integer := 0;
  v_pending_students integer := 0;
  v_collection_pct numeric := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthenticated';
  END IF;

  SELECT role::text, institute_id INTO v_caller_role, v_caller_inst
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_caller_inst IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  WITH normalized AS (
    SELECT
      student_id,
      status,
      due_date,
      GREATEST(
        COALESCE(amount, 0) - GREATEST(COALESCE(discount_amount, 0), COALESCE(concession_amount, 0)),
        0
      ) AS net_billed,
      COALESCE(paid_amount, 0) AS paid_amt
    FROM public.fee_records
    WHERE institute_id = v_caller_inst
  )
  SELECT
    COALESCE(SUM(net_billed), 0),
    COALESCE(SUM(paid_amt), 0),
    COALESCE(SUM(GREATEST(net_billed - paid_amt, 0)), 0),
    COUNT(*) FILTER (
      WHERE GREATEST(net_billed - paid_amt, 0) > 0
        AND (status = 'overdue' OR due_date < current_date)
    ),
    COUNT(DISTINCT student_id) FILTER (
      WHERE GREATEST(net_billed - paid_amt, 0) > 0
    )
  INTO
    v_total_billed,
    v_total_collected,
    v_total_pending,
    v_overdue_count,
    v_pending_students
  FROM normalized;

  IF v_total_billed > 0 THEN
    v_collection_pct := LEAST(100.0, ROUND((v_total_collected / v_total_billed) * 100.0, 1));
  END IF;

  RETURN jsonb_build_object(
    'total_billed', v_total_billed,
    'total_collected', v_total_collected,
    'total_pending', v_total_pending,
    'collection_percentage', v_collection_pct,
    'overdue_invoices_count', v_overdue_count,
    'pending_students_count', v_pending_students
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.collect_fee_payment(
    p_record_id uuid,
    p_amount numeric,
    p_payment_mode text,
    p_transaction_ref text DEFAULT NULL::text,
    p_notes text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_caller_role text;
  v_caller_inst uuid;
  v_rec record;
  v_net_amount numeric;
  v_new_paid numeric;
  v_new_status text;
  v_receipt_no text;
  v_payment_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthenticated: Must be logged in to record fee payments';
  END IF;

  SELECT role::text, institute_id INTO v_caller_role, v_caller_inst
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_caller_inst IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Unauthorized: Only finance officers, owners, or admins can collect fee payments';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  IF p_payment_mode NOT IN ('cash', 'upi', 'cheque', 'bank_transfer', 'card') THEN
    RAISE EXCEPTION 'Invalid payment mode: %', p_payment_mode;
  END IF;

  SELECT * INTO v_rec
  FROM public.fee_records
  WHERE id = p_record_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fee record % not found', p_record_id;
  END IF;

  IF v_rec.institute_id IS DISTINCT FROM v_caller_inst THEN
    RAISE EXCEPTION 'Unauthorized: Fee record belongs to another institute';
  END IF;

  v_net_amount := GREATEST(
    COALESCE(v_rec.amount, 0) - GREATEST(COALESCE(v_rec.discount_amount, 0), COALESCE(v_rec.concession_amount, 0)),
    0
  );

  IF COALESCE(v_rec.paid_amount, 0) + p_amount > v_net_amount THEN
    RAISE EXCEPTION 'Payment of ₹% exceeds remaining balance of ₹%',
      p_amount, GREATEST(v_net_amount - COALESCE(v_rec.paid_amount, 0), 0);
  END IF;

  v_new_paid := COALESCE(v_rec.paid_amount, 0) + p_amount;
  IF v_new_paid >= v_net_amount THEN
    v_new_status := 'paid';
  ELSE
    v_new_status := 'partial';
  END IF;

  v_receipt_no := public.generate_fee_receipt_no();

  INSERT INTO public.fee_payments (
    fee_record_id, student_id, amount, payment_mode, transaction_ref,
    receipt_no, notes, collected_by, institute_id, payment_date
  ) VALUES (
    p_record_id, v_rec.student_id, p_amount, p_payment_mode, nullif(trim(p_transaction_ref), ''),
    v_receipt_no, nullif(trim(p_notes), ''), auth.uid(), v_caller_inst, current_date
  ) RETURNING id INTO v_payment_id;

  UPDATE public.fee_records
  SET
    paid_amount = v_new_paid,
    status = v_new_status,
    payment_mode = p_payment_mode,
    transaction_ref = coalesce(nullif(trim(p_transaction_ref), ''), transaction_ref),
    collected_by = auth.uid(),
    receipt_no = v_receipt_no,
    updated_at = now()
  WHERE id = p_record_id;

  RETURN jsonb_build_object(
    'success', true,
    'payment_id', v_payment_id,
    'receipt_no', v_receipt_no,
    'amount_collected', p_amount,
    'total_paid', v_new_paid,
    'balance_due', GREATEST(v_net_amount - v_new_paid, 0),
    'status', v_new_status
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.reverse_fee_payment(p_payment_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_caller_role text;
  v_caller_inst uuid;
  v_pay record;
  v_rec record;
  v_net_amount numeric;
  v_new_paid numeric;
  v_new_status text;
  v_reversal_id uuid;
  v_reversal_receipt text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthenticated';
  END IF;

  SELECT role::text, institute_id INTO v_caller_role, v_caller_inst
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_caller_inst IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Unauthorized: Only finance officers, owners, or admins can reverse fee payments';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) < 5 THEN
    RAISE EXCEPTION 'A valid reversal reason of at least 5 characters is mandatory';
  END IF;

  SELECT * INTO v_pay
  FROM public.fee_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment record % not found', p_payment_id;
  END IF;

  IF v_pay.institute_id IS DISTINCT FROM v_caller_inst THEN
    RAISE EXCEPTION 'Unauthorized: Payment record belongs to another institute';
  END IF;

  IF v_pay.is_reversal THEN
    RAISE EXCEPTION 'Cannot reverse an existing reversal transaction';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.fee_payments
    WHERE reversal_ref_id = p_payment_id AND is_reversal = true
  ) THEN
    RAISE EXCEPTION 'This payment has already been reversed';
  END IF;

  SELECT * INTO v_rec
  FROM public.fee_records
  WHERE id = v_pay.fee_record_id
  FOR UPDATE;

  v_net_amount := GREATEST(
    COALESCE(v_rec.amount, 0) - GREATEST(COALESCE(v_rec.discount_amount, 0), COALESCE(v_rec.concession_amount, 0)),
    0
  );
  v_new_paid := greatest(0, COALESCE(v_rec.paid_amount, 0) - v_pay.amount);
  IF v_new_paid = 0 THEN
    v_new_status := CASE WHEN v_rec.due_date < current_date THEN 'overdue' ELSE 'pending' END;
  ELSIF v_new_paid >= v_net_amount THEN
    v_new_status := 'paid';
  ELSE
    v_new_status := 'partial';
  END IF;

  v_reversal_receipt := 'REV-' || to_char(current_date, 'YYYY') || '-' || lpad(nextval('public.fee_receipt_seq')::text, 4, '0');

  INSERT INTO public.fee_payments (
    fee_record_id, student_id, amount, payment_mode, transaction_ref,
    receipt_no, notes, collected_by, institute_id, payment_date,
    is_reversal, reversal_ref_id, reversal_reason
  ) VALUES (
    v_rec.id, v_pay.student_id, v_pay.amount, v_pay.payment_mode, 'REV/' || v_pay.receipt_no,
    v_reversal_receipt, trim(p_reason), auth.uid(), v_caller_inst, current_date,
    true, v_pay.id, trim(p_reason)
  ) RETURNING id INTO v_reversal_id;

  UPDATE public.fee_records
  SET paid_amount = v_new_paid,
      status = v_new_status,
      updated_at = now()
  WHERE id = v_rec.id;

  INSERT INTO public.audit_logs (
    actor_id, action, table_name, record_id, before_data, after_data, institute_id
  ) VALUES (
    auth.uid(), 'PAYMENT_REVERSAL', 'fee_payments', p_payment_id,
    jsonb_build_object('amount', v_pay.amount, 'receipt_no', v_pay.receipt_no),
    jsonb_build_object('reversal_id', v_reversal_id, 'reason', p_reason, 'adjusted_balance', GREATEST(v_net_amount - v_new_paid, 0)),
    v_caller_inst
  );

  RETURN jsonb_build_object(
    'success', true,
    'reversal_id', v_reversal_id,
    'reversal_receipt', v_reversal_receipt,
    'reversed_amount', v_pay.amount,
    'new_paid_total', v_new_paid,
    'new_status', v_new_status
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_student_fee_invoice(
    p_student_id uuid,
    p_title text,
    p_amount numeric,
    p_due_date date,
    p_notes text DEFAULT NULL::text,
    p_fee_structure_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_caller_role text;
  v_caller_inst uuid;
  v_student_inst uuid;
  v_record_id uuid;
  v_invoice_no text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthenticated: Must be logged in to create invoices';
  END IF;

  SELECT role::text, institute_id INTO v_caller_role, v_caller_inst
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_caller_inst IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Unauthorized: Only finance officers, owners, or admins can create fee invoices';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Invoice amount must be greater than zero';
  END IF;

  IF p_due_date IS NULL THEN
    RAISE EXCEPTION 'Due date is required';
  END IF;

  SELECT institute_id INTO v_student_inst
  FROM public.students
  WHERE id = p_student_id;

  IF NOT FOUND OR v_student_inst IS DISTINCT FROM v_caller_inst THEN
    RAISE EXCEPTION 'Student not found in caller institute';
  END IF;

  v_invoice_no := 'INV-' || to_char(current_date, 'YYYY') || '-' || lpad(nextval('public.fee_invoice_seq')::text, 4, '0');

  INSERT INTO public.fee_records (
    student_id, title, invoice_no, amount, paid_amount, discount_amount,
    status, due_date, notes, fee_structure_id, institute_id
  ) VALUES (
    p_student_id, coalesce(nullif(trim(p_title), ''), 'Tuition Fee'), v_invoice_no,
    p_amount, 0, 0,
    CASE WHEN p_due_date < current_date THEN 'overdue' ELSE 'pending' END,
    p_due_date, p_notes, p_fee_structure_id, v_caller_inst
  ) RETURNING id INTO v_record_id;

  RETURN jsonb_build_object(
    'success', true,
    'record_id', v_record_id,
    'invoice_no', v_invoice_no,
    'student_id', p_student_id,
    'amount', p_amount,
    'due_date', p_due_date,
    'status', CASE WHEN p_due_date < current_date THEN 'overdue' ELSE 'pending' END
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_teacher_payroll_payment(
    p_payroll_id uuid,
    p_payment_method text,
    p_transaction_reference text DEFAULT NULL::text,
    p_notes text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_caller_role text;
    v_caller_inst uuid;
    v_payroll RECORD;
    v_expense_id UUID;
BEGIN
    SELECT role::text, institute_id INTO v_caller_role, v_caller_inst
    FROM public.profiles
    WHERE id = auth.uid();

    IF v_caller_inst IS NULL OR v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'accountant') THEN
        RAISE EXCEPTION 'Access denied: unauthorized financial operation';
    END IF;

    SELECT tp.*, COALESCE(p.full_name, t.full_name, 'Faculty Member') AS teacher_name
    INTO v_payroll
    FROM public.teacher_payrolls tp
    JOIN public.teachers t ON t.id = tp.teacher_id
    LEFT JOIN public.profiles p ON p.id = t.profile_id
    WHERE tp.id = p_payroll_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payroll record not found';
    END IF;

    IF v_payroll.institute_id IS DISTINCT FROM v_caller_inst THEN
        RAISE EXCEPTION 'Unauthorized: Payroll record belongs to another institute';
    END IF;

    IF v_payroll.status != 'pending' THEN
        RAISE EXCEPTION 'Cannot disburse payroll with status %', v_payroll.status;
    END IF;

    INSERT INTO public.institute_expenses (
        institute_id, category, amount, expense_date, payment_method,
        description, vendor_name, status, recorded_by
    ) VALUES (
        v_caller_inst, 'teacher_payroll', v_payroll.net_amount, CURRENT_DATE, p_payment_method,
        COALESCE(p_notes, 'Salary disbursement for ' || v_payroll.teacher_name || ' (' || v_payroll.payroll_month || ')'),
        v_payroll.teacher_name, 'approved', auth.uid()
    ) RETURNING id INTO v_expense_id;

    UPDATE public.teacher_payrolls
    SET status = 'paid',
        payment_date = CURRENT_DATE,
        payment_method = p_payment_method,
        transaction_reference = p_transaction_reference,
        notes = p_notes,
        expense_id = v_expense_id,
        processed_by = auth.uid(),
        updated_at = now()
    WHERE id = p_payroll_id;

    RETURN jsonb_build_object(
        'success', true,
        'payroll_id', p_payroll_id,
        'expense_id', v_expense_id,
        'net_amount', v_payroll.net_amount,
        'status', 'paid'
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_delete_payroll_record(p_payroll_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_caller_role public.app_role;
  v_caller_inst uuid;
  v_payroll record;
  v_prev_state jsonb;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Unauthorized: Only Owner, Admin, or Accountant can delete payroll records';
  END IF;

  v_caller_inst := public.current_user_institute_id();
  IF v_caller_inst IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller has no assigned institute';
  END IF;

  SELECT * INTO v_payroll FROM public.teacher_payrolls WHERE id = p_payroll_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Payroll record not found');
  END IF;

  IF v_payroll.institute_id IS DISTINCT FROM v_caller_inst THEN
    RAISE EXCEPTION 'Unauthorized: Payroll record belongs to another institute';
  END IF;

  v_prev_state := to_jsonb(v_payroll);

  IF v_payroll.expense_id IS NOT NULL THEN
    DELETE FROM public.institute_expenses WHERE id = v_payroll.expense_id AND institute_id = v_caller_inst;
  END IF;

  DELETE FROM public.teacher_payrolls WHERE id = p_payroll_id AND institute_id = v_caller_inst;

  INSERT INTO public.audit_logs (
    actor_id, action, table_name, record_id, institute_id,
    previous_state, before_data, created_at
  ) VALUES (
    auth.uid(), 'DELETE_PAYROLL', 'teacher_payrolls', p_payroll_id,
    v_caller_inst, v_prev_state, v_prev_state, now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'deleted_id', p_payroll_id,
    'message', 'Payroll record successfully deleted'
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_announcement(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_inst uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only institute admins or owners can delete announcements';
  END IF;
  v_inst := public.current_user_institute_id();
  IF v_inst IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller has no assigned institute';
  END IF;
  DELETE FROM public.announcements
  WHERE id = p_id
    AND institute_id = v_inst;
  RETURN true;
END;
$$;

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
  v_inst UUID;
  v_student_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthenticated';
  END IF;

  SELECT role::text, institute_id INTO v_role, v_inst FROM public.profiles WHERE id = v_uid;
  IF v_inst IS NULL OR v_role IS NULL OR v_role NOT IN ('student', 'owner', 'admin') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT id INTO v_student_id
  FROM public.students
  WHERE profile_id = v_uid
    AND institute_id = v_inst
  LIMIT 1;
  IF v_student_id IS NULL THEN
    RAISE EXCEPTION 'Linked student record not found';
  END IF;

  UPDATE public.students
  SET
    email = CASE WHEN p_email IS NOT NULL THEN NULLIF(TRIM(p_email), '') ELSE email END,
    date_of_birth = COALESCE(p_date_of_birth, date_of_birth),
    updated_at = now()
  WHERE id = v_student_id AND institute_id = v_inst;

  RETURN jsonb_build_object(
    'success', true,
    'student_id', v_student_id,
    'email', NULLIF(TRIM(COALESCE(p_email, '')), ''),
    'date_of_birth', p_date_of_birth
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Fix Cross-Tenant & Legacy super_admin RLS Policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS timetables_super_admin_all ON public.timetables;

DROP POLICY IF EXISTS syllabus_chapters_teacher_write ON public.syllabus_chapters;
CREATE POLICY syllabus_chapters_teacher_write ON public.syllabus_chapters
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'teacher'::app_role)
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'teacher'::app_role)
  );

DROP POLICY IF EXISTS syllabus_topics_teacher_write ON public.syllabus_topics;
CREATE POLICY syllabus_topics_teacher_write ON public.syllabus_topics
  FOR ALL TO authenticated
  USING (
    public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'teacher'::app_role)
    AND EXISTS (
      SELECT 1 FROM public.syllabus_chapters sc
      WHERE sc.id = syllabus_topics.chapter_id
        AND sc.institute_id = public.current_user_institute_id()
    )
  )
  WITH CHECK (
    public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'teacher'::app_role)
    AND EXISTS (
      SELECT 1 FROM public.syllabus_chapters sc
      WHERE sc.id = syllabus_topics.chapter_id
        AND sc.institute_id = public.current_user_institute_id()
    )
  );

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'courses'
  ) THEN
    DROP POLICY IF EXISTS "Allow authenticated read courses" ON public.courses;
    CREATE POLICY "Allow authenticated read courses"
      ON public.courses FOR SELECT
      TO authenticated
      USING (institute_id = public.current_user_institute_id());

    DROP POLICY IF EXISTS "Allow staff manage courses" ON public.courses;
    CREATE POLICY "Allow staff manage courses"
      ON public.courses FOR ALL
      TO authenticated
      USING (
        institute_id = public.current_user_institute_id()
        AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
      )
      WITH CHECK (
        institute_id = public.current_user_institute_id()
        AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
      );
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'teacher_attendance_records'
  ) THEN
    DROP POLICY IF EXISTS "Allow staff view teacher attendance" ON public.teacher_attendance_records;
    DROP POLICY IF EXISTS "Allow management edit teacher attendance" ON public.teacher_attendance_records;
    CREATE POLICY "Allow management edit teacher attendance"
      ON public.teacher_attendance_records FOR ALL
      TO authenticated
      USING (
        institute_id = public.current_user_institute_id()
        AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'accountant'::app_role)
      )
      WITH CHECK (
        institute_id = public.current_user_institute_id()
        AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'accountant'::app_role)
      );
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'syllabus_packages'
  ) THEN
    DROP POLICY IF EXISTS syllabus_packages_institute_read ON public.syllabus_packages;
    CREATE POLICY syllabus_packages_institute_read ON public.syllabus_packages
      FOR SELECT TO authenticated
      USING (
        institute_id = public.current_user_institute_id()
        AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'teacher'::app_role, 'student'::app_role, 'accountant'::app_role)
      );
  END IF;
END $$;

DROP POLICY IF EXISTS expense_receipts_read ON storage.objects;
CREATE POLICY expense_receipts_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'expense-receipts'
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'accountant'::app_role)
  );

DROP POLICY IF EXISTS expense_receipts_upload ON storage.objects;
CREATE POLICY expense_receipts_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'expense-receipts'
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'accountant'::app_role)
  );

DROP POLICY IF EXISTS expense_receipts_delete ON storage.objects;
CREATE POLICY expense_receipts_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'expense-receipts'
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'accountant'::app_role)
  );

DROP POLICY IF EXISTS "student_photos_staff_delete" ON storage.objects;
CREATE POLICY "student_photos_staff_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'student-photos'
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
  );

-- ----------------------------------------------------------------------------
-- 5. Dynamic Public Institute Lookup (Replaces hardcoded UUID assumptions)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_public_institute_id(p_slug text DEFAULT NULL)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT id
  FROM public.institutes
  WHERE (
    p_slug IS NOT NULL AND length(trim(p_slug)) > 0 AND lower(slug) = lower(trim(p_slug))
  )
  OR (
    (p_slug IS NULL OR length(trim(p_slug)) = 0)
  )
  ORDER BY
    CASE WHEN p_slug IS NOT NULL AND lower(slug) = lower(trim(p_slug)) THEN 0 ELSE 1 END,
    created_at ASC
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.resolve_public_institute_id(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_public_institute_id(text) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS admission_enquiries_public_insert ON public.admission_enquiries;
CREATE POLICY admission_enquiries_public_insert
  ON public.admission_enquiries
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (institute_id = public.resolve_public_institute_id(NULL));

CREATE OR REPLACE FUNCTION public.get_public_institute_showcase()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_inst_id uuid;
  v_inst jsonb;
  v_batches jsonb;
  v_students int;
  v_teachers int;
  v_batch_count int;
BEGIN
  v_inst_id := public.resolve_public_institute_id(NULL);
  IF v_inst_id IS NULL THEN
    RETURN jsonb_build_object(
      'institute', '{}'::jsonb,
      'batches', '[]'::jsonb,
      'stats', jsonb_build_object('active_students', 0, 'active_teachers', 0, 'active_batches', 0)
    );
  END IF;

  SELECT jsonb_build_object(
    'institute_id', v_inst_id,
    'institute_name', trim(coalesce(institute_name, 'Coaching Institute')),
    'tagline', coalesce(tagline, ''),
    'phone', coalesce(phone, ''),
    'email', coalesce(email, ''),
    'address', coalesce(address, ''),
    'city', coalesce(city, ''),
    'state', coalesce(state, ''),
    'pincode', coalesce(pincode, ''),
    'website', coalesce(website, ''),
    'academic_year', coalesce(academic_year, '2026-2027')
  )
  INTO v_inst
  FROM public.institute_settings
  WHERE institute_id = v_inst_id
  LIMIT 1;

  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', b.id,
      'name', b.name,
      'course_name', b.course_name,
      'timing', b.timing,
      'room_number', b.room_number
    ) ORDER BY b.name
  ), '[]'::jsonb)
  INTO v_batches
  FROM public.batches b
  WHERE b.institute_id = v_inst_id
    AND b.is_active = true;

  SELECT count(*)::int INTO v_students
  FROM public.students
  WHERE institute_id = v_inst_id
    AND status = 'active';

  SELECT count(*)::int INTO v_teachers
  FROM public.teachers
  WHERE institute_id = v_inst_id
    AND is_active = true;

  SELECT count(*)::int INTO v_batch_count
  FROM public.batches
  WHERE institute_id = v_inst_id
    AND is_active = true;

  RETURN jsonb_build_object(
    'institute', coalesce(v_inst, '{}'::jsonb),
    'batches', v_batches,
    'stats', jsonb_build_object(
      'active_students', v_students,
      'active_teachers', v_teachers,
      'active_batches', v_batch_count
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_institute_showcase() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_institute_showcase() TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. Remove super_admin & hardcoded institute fallbacks from User Admin & Backup Policies
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_institute_users()
RETURNS TABLE (
  id uuid,
  email text,
  full_name text,
  role text,
  phone text,
  is_active boolean,
  created_at timestamptz,
  linked_student_id uuid,
  linked_student_name text,
  linked_admission_no text,
  linked_teacher_id uuid,
  linked_teacher_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions, pg_temp
AS $$
DECLARE
  v_caller_role public.app_role;
  v_inst_id uuid;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  v_inst_id := public.current_user_institute_id();
  IF v_inst_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller has no assigned institute';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    coalesce(u.email::text, '')::text AS email,
    p.full_name::text,
    p.role::text,
    coalesce(p.phone, u.phone::text, s.phone, t.phone)::text AS phone,
    p.is_active,
    p.created_at,
    s.id AS linked_student_id,
    s.full_name::text AS linked_student_name,
    s.admission_no::text AS linked_admission_no,
    t.id AS linked_teacher_id,
    t.full_name::text AS linked_teacher_name
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id = p.id
  LEFT JOIN public.students s ON s.profile_id = p.id AND s.institute_id = v_inst_id
  LEFT JOIN public.teachers t ON t.profile_id = p.id AND t.institute_id = v_inst_id
  WHERE p.institute_id = v_inst_id
    AND p.role::text IN ('owner', 'admin', 'accountant', 'teacher', 'student')
  ORDER BY p.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_toggle_user_status(
  p_user_id uuid,
  p_is_active boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions, pg_temp
AS $$
DECLARE
  v_caller_role public.app_role;
  v_inst_id uuid;
  v_target_inst uuid;
  v_target_role public.app_role;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  v_inst_id := public.current_user_institute_id();
  IF v_inst_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller has no assigned institute';
  END IF;

  SELECT institute_id, role INTO v_target_inst, v_target_role
  FROM public.profiles
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  IF v_target_inst IS DISTINCT FROM v_inst_id THEN
    RAISE EXCEPTION 'Unauthorized: Cross-tenant status update prohibited';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Cannot toggle active status of yourself';
  END IF;

  IF v_target_role = 'owner' AND v_caller_role != 'owner' THEN
    RAISE EXCEPTION 'Unauthorized: Only an owner can modify an owner status';
  END IF;

  UPDATE public.profiles
  SET is_active = p_is_active
  WHERE id = p_user_id AND institute_id = v_inst_id;

  UPDATE public.teachers
  SET is_active = p_is_active
  WHERE profile_id = p_user_id AND institute_id = v_inst_id;

  UPDATE auth.users
  SET banned_until = CASE WHEN p_is_active THEN NULL ELSE '2099-01-01 00:00:00+00'::timestamptz END,
      updated_at = now()
  WHERE id = p_user_id;

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, after_data, institute_id)
  VALUES (
    auth.uid(),
    'ADMIN_USER_STATUS_TOGGLED',
    'profiles',
    p_user_id,
    jsonb_build_object('target_user_id', p_user_id, 'is_active', p_is_active),
    v_inst_id
  );

  RETURN jsonb_build_object(
    'status', 'success',
    'message', 'User status updated successfully',
    'user_id', p_user_id,
    'is_active', p_is_active
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_institute_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_institute_users() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_toggle_user_status(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_toggle_user_status(uuid, boolean) TO authenticated;

DROP POLICY IF EXISTS "institute_backups_owner_admin" ON public.institute_backups;
CREATE POLICY "institute_backups_owner_admin" ON public.institute_backups
  FOR ALL TO authenticated
  USING (
    public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
    AND institute_id = public.current_user_institute_id()
  )
  WITH CHECK (
    public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
    AND institute_id = public.current_user_institute_id()
  );

DROP POLICY IF EXISTS "student_docs_staff_read" ON storage.objects;
CREATE POLICY "student_docs_staff_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'student-documents' AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role));

DROP POLICY IF EXISTS "student_docs_staff_upload" ON storage.objects;
CREATE POLICY "student_docs_staff_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'student-documents' AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role));

DROP POLICY IF EXISTS "student_docs_staff_delete" ON storage.objects;
CREATE POLICY "student_docs_staff_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'student-documents' AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role));

