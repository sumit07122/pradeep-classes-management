-- Migration: 0036_fix_remaining_rls_and_finance_dues.sql
-- Description: Non-destructive financial RPC accuracy fixes (concessions & outstanding dues)
--              and role-isolated RLS hardening across Finance, Teacher, Student, and Admin desks.
-- SAFETY GUARANTEE: Contains ZERO DELETE or TRUNCATE statements on application data.

-- 1. Ensure concession_amount column exists on fee_records without touching existing rows
ALTER TABLE public.fee_records
  ADD COLUMN IF NOT EXISTS concession_amount NUMERIC(10,2) DEFAULT 0;

-- 2. Concession-aware & date-filter-safe Financial Dashboard Aggregation RPC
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
    v_caller_inst UUID;
    v_institute_id UUID := '11111111-2222-3333-4444-555555555555';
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
    SELECT role::text, institute_id INTO v_caller_role, v_caller_inst
    FROM public.profiles
    WHERE id = auth.uid();

    IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'super_admin', 'accountant') THEN
        RAISE EXCEPTION 'Access denied: unauthorized financial operation';
    END IF;

    v_institute_id := COALESCE(v_caller_inst, v_institute_id);

    -- 1. Net fees billed and real outstanding dues (concession-aware across institute fee ledger)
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

    -- 2. Total fees collected within selected date range (excluding reversals)
    SELECT COALESCE(SUM(amount), 0)
    INTO v_total_fees_collected
    FROM public.fee_payments
    WHERE institute_id = v_institute_id
      AND COALESCE(is_reversal, false) = false
      AND (p_start_date IS NULL OR payment_date >= p_start_date)
      AND (p_end_date IS NULL OR payment_date <= p_end_date);

    -- 3. Total other direct income (excluding duplicated student_fee rows)
    SELECT COALESCE(SUM(amount), 0)
    INTO v_total_other_income
    FROM public.institute_incomes
    WHERE institute_id = v_institute_id
      AND status = 'completed'
      AND source_type != 'student_fee'
      AND (p_start_date IS NULL OR income_date >= p_start_date)
      AND (p_end_date IS NULL OR income_date <= p_end_date);

    -- 4. Total approved expenses
    SELECT COALESCE(SUM(amount), 0)
    INTO v_total_expenses
    FROM public.institute_expenses
    WHERE institute_id = v_institute_id
      AND status = 'approved'
      AND (p_start_date IS NULL OR expense_date >= p_start_date)
      AND (p_end_date IS NULL OR expense_date <= p_end_date);

    -- 5. Total faculty salaries disbursed
    SELECT COALESCE(SUM(net_amount), 0)
    INTO v_total_salaries_paid
    FROM public.teacher_payrolls
    WHERE institute_id = v_institute_id
      AND status = 'paid'
      AND (p_start_date IS NULL OR payment_date >= p_start_date)
      AND (p_end_date IS NULL OR payment_date <= p_end_date);

    -- 6. Expenses grouped by category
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

    -- 7. Incomes grouped by payment method (student fees + direct other income)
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

    -- 8. 6-month cash flow trend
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

-- 3. Concession-aware Fee Summary RPC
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

  IF v_caller_inst IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'super_admin', 'accountant') THEN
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

-- 4. Concession-aware Fee Collection RPC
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

  IF v_caller_inst IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'super_admin', 'accountant') THEN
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
    fee_record_id,
    student_id,
    amount,
    payment_mode,
    transaction_ref,
    receipt_no,
    notes,
    collected_by,
    institute_id,
    payment_date
  ) VALUES (
    p_record_id,
    v_rec.student_id,
    p_amount,
    p_payment_mode,
    nullif(trim(p_transaction_ref), ''),
    v_receipt_no,
    nullif(trim(p_notes), ''),
    auth.uid(),
    v_caller_inst,
    current_date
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

-- 5. Role-isolated RLS policies for Accountant & strict institute scoping (non-destructive)
DROP POLICY IF EXISTS students_accountant_select ON public.students;
CREATE POLICY students_accountant_select ON public.students
  FOR SELECT TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  );

DROP POLICY IF EXISTS teachers_accountant_select ON public.teachers;
CREATE POLICY teachers_accountant_select ON public.teachers
  FOR SELECT TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  );

DROP POLICY IF EXISTS batches_accountant_select ON public.batches;
CREATE POLICY batches_accountant_select ON public.batches
  FOR SELECT TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  );

DROP POLICY IF EXISTS fee_structures_accountant_select ON public.fee_structures;
CREATE POLICY fee_structures_accountant_select ON public.fee_structures
  FOR SELECT TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  );

DROP POLICY IF EXISTS fee_records_accountant_all ON public.fee_records;
CREATE POLICY fee_records_accountant_all ON public.fee_records
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  );

DROP POLICY IF EXISTS fee_payments_accountant_all ON public.fee_payments;
CREATE POLICY fee_payments_accountant_all ON public.fee_payments
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  );

DROP POLICY IF EXISTS expenses_accountant_all ON public.institute_expenses;
CREATE POLICY expenses_accountant_all ON public.institute_expenses
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  );

DROP POLICY IF EXISTS teacher_payrolls_accountant_all ON public.teacher_payrolls;
CREATE POLICY teacher_payrolls_accountant_all ON public.teacher_payrolls
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  );

-- 6. Tighten optional syllabus_packages and teacher_attendance_records RLS if present
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'syllabus_packages'
  ) THEN
    ALTER TABLE public.syllabus_packages ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS syllabus_packages_authenticated_read ON public.syllabus_packages;
    DROP POLICY IF EXISTS syllabus_packages_institute_read ON public.syllabus_packages;
    CREATE POLICY syllabus_packages_institute_read ON public.syllabus_packages
      FOR SELECT TO authenticated
      USING (
        institute_id = public.current_user_institute_id()
        AND public.current_user_role() IN ('owner', 'admin', 'super_admin', 'teacher', 'student', 'accountant')
      );
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'teacher_attendance_records'
  ) THEN
    ALTER TABLE public.teacher_attendance_records ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS teacher_attendance_staff_read ON public.teacher_attendance_records;
    CREATE POLICY teacher_attendance_staff_read ON public.teacher_attendance_records
      FOR SELECT TO authenticated
      USING (
        institute_id = public.current_user_institute_id()
        AND (
          public.is_current_user_admin()
          OR public.current_user_role() = 'accountant'::app_role
          OR teacher_id IN (SELECT id FROM public.teachers WHERE profile_id = auth.uid())
        )
      );
  END IF;
END $$;

-- 7. Enforce authenticated-only EXECUTE on financial RPCs
REVOKE EXECUTE ON FUNCTION public.get_institute_financial_dashboard(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_institute_financial_dashboard(date, date) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_institute_fee_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_institute_fee_summary() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.collect_fee_payment(uuid, numeric, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.collect_fee_payment(uuid, numeric, text, text, text) TO authenticated;
