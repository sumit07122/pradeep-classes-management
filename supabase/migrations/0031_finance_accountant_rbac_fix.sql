-- Migration: 0031_finance_accountant_rbac_fix.sql
-- Description: Grant full financial RPC and RLS permissions to 'accountant' (and 'super_admin')
--              so the isolated Finance Portal works without "Access denied: unauthorized financial operation".

-- 1. Hardened Financial Dashboard Aggregation RPC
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

    -- 1. Total fees billed
    SELECT COALESCE(SUM(amount), 0)
    INTO v_total_fees_billed
    FROM public.fee_records
    WHERE institute_id = v_institute_id;

    -- 2. Total fees collected
    SELECT COALESCE(SUM(amount), 0)
    INTO v_total_fees_collected
    FROM public.fee_payments
    WHERE institute_id = v_institute_id
      AND is_reversal = false
      AND (p_start_date IS NULL OR payment_date >= p_start_date)
      AND (p_end_date IS NULL OR payment_date <= p_end_date);

    -- 3. Total other income
    SELECT COALESCE(SUM(amount), 0)
    INTO v_total_other_income
    FROM public.institute_incomes
    WHERE institute_id = v_institute_id
      AND status = 'completed'
      AND source_type != 'student_fee'
      AND (p_start_date IS NULL OR income_date >= p_start_date)
      AND (p_end_date IS NULL OR income_date <= p_end_date);

    -- 4. Total expenses
    SELECT COALESCE(SUM(amount), 0)
    INTO v_total_expenses
    FROM public.institute_expenses
    WHERE institute_id = v_institute_id
      AND status = 'approved'
      AND (p_start_date IS NULL OR expense_date >= p_start_date)
      AND (p_end_date IS NULL OR expense_date <= p_end_date);

    -- 5. Total salaries paid
    SELECT COALESCE(SUM(net_amount), 0)
    INTO v_total_salaries_paid
    FROM public.teacher_payrolls
    WHERE institute_id = v_institute_id
      AND status = 'paid'
      AND (p_start_date IS NULL OR payment_date >= p_start_date)
      AND (p_end_date IS NULL OR payment_date <= p_end_date);

    -- 6. Expenses by category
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

    -- 7. Incomes by payment method (combining student fees and other incomes)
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
            WHERE institute_id = v_institute_id AND is_reversal = false
              AND (p_start_date IS NULL OR payment_date >= p_start_date)
              AND (p_end_date IS NULL OR payment_date <= p_end_date)
            UNION ALL
            SELECT payment_method AS payment_mode, amount
            FROM public.institute_incomes
            WHERE institute_id = v_institute_id AND status = 'completed'
              AND (p_start_date IS NULL OR income_date >= p_start_date)
              AND (p_end_date IS NULL OR income_date <= p_end_date)
        ) all_inc
        GROUP BY payment_mode
    ) m;

    -- 8. Monthly trends (past 6 months)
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
                  AND fp.is_reversal = false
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
        'outstanding_dues', GREATEST(v_total_fees_billed - v_total_fees_collected, 0),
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

-- 2. Allow accountant in collect_fee_payment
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

    IF v_rec.paid_amount + p_amount > v_rec.amount THEN
      RAISE EXCEPTION 'Payment of ₹% exceeds remaining balance of ₹%',
        p_amount, (v_rec.amount - v_rec.paid_amount);
    END IF;

    v_new_paid := v_rec.paid_amount + p_amount;
    IF v_new_paid >= v_rec.amount THEN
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
      'balance_due', v_rec.amount - v_new_paid,
      'status', v_new_status
    );
  END;
$function$;

-- 3. Allow accountant in reverse_fee_payment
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

  IF v_caller_inst IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'super_admin', 'accountant') THEN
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

  v_new_paid := greatest(0, v_rec.paid_amount - v_pay.amount);
  IF v_new_paid = 0 THEN
    v_new_status := CASE WHEN v_rec.due_date < current_date THEN 'overdue' ELSE 'pending' END;
  ELSE
    v_new_status := 'partial';
  END IF;

  v_reversal_receipt := 'REV-' || to_char(current_date, 'YYYY') || '-' || lpad(nextval('public.fee_receipt_seq')::text, 4, '0');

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
    payment_date,
    is_reversal,
    reversal_ref_id,
    reversal_reason
  ) VALUES (
    v_rec.id,
    v_pay.student_id,
    v_pay.amount,
    v_pay.payment_mode,
    'REV/' || v_pay.receipt_no,
    v_reversal_receipt,
    trim(p_reason),
    auth.uid(),
    v_caller_inst,
    current_date,
    true,
    v_pay.id,
    trim(p_reason)
  ) RETURNING id INTO v_reversal_id;

  UPDATE public.fee_records
  SET
    paid_amount = v_new_paid,
    status = v_new_status,
    updated_at = now()
  WHERE id = v_rec.id;

  INSERT INTO public.audit_logs (
    actor_id,
    action,
    table_name,
    record_id,
    before_data,
    after_data,
    institute_id
  ) VALUES (
    auth.uid(),
    'PAYMENT_REVERSAL',
    'fee_payments',
    p_payment_id,
    jsonb_build_object('amount', v_pay.amount, 'receipt_no', v_pay.receipt_no),
    jsonb_build_object('reversal_id', v_reversal_id, 'reason', p_reason, 'adjusted_balance', v_rec.amount - v_new_paid),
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

-- 4. Allow accountant in create_student_fee_invoice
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

    IF v_caller_inst IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'super_admin', 'accountant') THEN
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
      student_id,
      title,
      invoice_no,
      amount,
      paid_amount,
      discount_amount,
      status,
      due_date,
      notes,
      fee_structure_id,
      institute_id
    ) VALUES (
      p_student_id,
      coalesce(nullif(trim(p_title), ''), 'Tuition Fee'),
      v_invoice_no,
      p_amount,
      0,
      0,
      CASE WHEN p_due_date < current_date THEN 'overdue' ELSE 'pending' END,
      p_due_date,
      p_notes,
      p_fee_structure_id,
      v_caller_inst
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

-- 5. Allow accountant in get_institute_fee_summary
CREATE OR REPLACE FUNCTION public.get_institute_fee_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  v_caller_role text;
  v_caller_inst uuid;
  v_total_billed numeric := 0;
  v_total_collected numeric := 0;
  v_total_pending numeric := 0;
  v_overdue_count integer := 0;
  v_pending_students integer := 0;
  v_collection_pct numeric := 0;
begin
  if auth.uid() is null then
    raise exception 'Unauthenticated';
  end if;

  select role::text, institute_id into v_caller_role, v_caller_inst
  from public.profiles
  where id = auth.uid();

  if v_caller_inst is null or v_caller_role not in ('owner', 'admin', 'super_admin', 'accountant') then
    raise exception 'Unauthorized';
  end if;

  select
    coalesce(sum(amount), 0),
    coalesce(sum(paid_amount), 0),
    coalesce(sum(amount - paid_amount), 0),
    count(*) filter (where status = 'overdue' or (status = 'pending' and due_date < current_date)),
    count(distinct student_id) filter (where status in ('pending', 'partial', 'overdue'))
  into
    v_total_billed,
    v_total_collected,
    v_total_pending,
    v_overdue_count,
    v_pending_students
  from public.fee_records
  where institute_id = v_caller_inst;

  if v_total_billed > 0 then
    v_collection_pct := round((v_total_collected / v_total_billed) * 100.0, 1);
  end if;

  return jsonb_build_object(
    'total_billed', v_total_billed,
    'total_collected', v_total_collected,
    'total_pending', v_total_pending,
    'collection_percentage', v_collection_pct,
    'overdue_invoices_count', v_overdue_count,
    'pending_students_count', v_pending_students
  );
end;
$function$;

-- 6. Allow accountant in record_teacher_payroll_payment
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
    v_payroll RECORD;
    v_expense_id UUID;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role IN ('owner', 'admin', 'super_admin', 'accountant')
    ) THEN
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

    IF v_payroll.status != 'pending' THEN
        RAISE EXCEPTION 'Cannot disburse payroll with status %', v_payroll.status;
    END IF;

    INSERT INTO public.institute_expenses (
        institute_id,
        category,
        amount,
        expense_date,
        payment_method,
        description,
        vendor_name,
        status,
        recorded_by
    ) VALUES (
        v_payroll.institute_id,
        'teacher_payroll',
        v_payroll.net_amount,
        CURRENT_DATE,
        p_payment_method,
        COALESCE(p_notes, 'Salary disbursement for ' || v_payroll.teacher_name || ' (' || v_payroll.payroll_month || ')'),
        v_payroll.teacher_name,
        'approved',
        auth.uid()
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

-- 7. Allow accountant in admin_delete_payroll_record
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
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'super_admin', 'accountant') THEN
    RAISE EXCEPTION 'Unauthorized: Only Owner, Admin, Super Admin, or Accountant can delete payroll records';
  END IF;

  v_caller_inst := public.current_user_institute_id();

  SELECT * INTO v_payroll FROM public.teacher_payrolls WHERE id = p_payroll_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Payroll record not found');
  END IF;

  IF v_caller_role != 'super_admin' AND (v_caller_inst IS NULL OR v_payroll.institute_id IS DISTINCT FROM v_caller_inst) THEN
    RAISE EXCEPTION 'Unauthorized: Payroll record belongs to another institute';
  END IF;

  v_prev_state := to_jsonb(v_payroll);

  IF v_payroll.expense_id IS NOT NULL THEN
    DELETE FROM public.institute_expenses WHERE id = v_payroll.expense_id;
  END IF;

  DELETE FROM public.teacher_payrolls WHERE id = p_payroll_id;

  INSERT INTO public.audit_logs (
    actor_id, action, table_name, record_id, institute_id,
    previous_state, before_data, created_at
  ) VALUES (
    auth.uid(),
    'DELETE_PAYROLL',
    'teacher_payrolls',
    p_payroll_id,
    v_payroll.institute_id,
    v_prev_state,
    v_prev_state,
    now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'deleted_id', p_payroll_id,
    'message', 'Payroll record successfully deleted'
  );
END;
$function$;

-- 8. RLS Policies for accountant on institute_incomes, teacher_salary_configs & whatsapp_message_queue
DROP POLICY IF EXISTS incomes_accountant_all ON public.institute_incomes;
CREATE POLICY incomes_accountant_all ON public.institute_incomes
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  );

DROP POLICY IF EXISTS salary_configs_accountant_all ON public.teacher_salary_configs;
CREATE POLICY salary_configs_accountant_all ON public.teacher_salary_configs
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  );

DROP POLICY IF EXISTS whatsapp_queue_accountant_all ON public.whatsapp_message_queue;
CREATE POLICY whatsapp_queue_accountant_all ON public.whatsapp_message_queue
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() = 'accountant'::app_role
  );

-- 9. Storage RLS for expense-receipts bucket so accountant can upload/view/delete vouchers
DROP POLICY IF EXISTS expense_receipts_read ON storage.objects;
CREATE POLICY expense_receipts_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'expense-receipts'
    AND public.current_user_role() IN ('owner', 'admin', 'super_admin', 'accountant')
  );

DROP POLICY IF EXISTS expense_receipts_upload ON storage.objects;
CREATE POLICY expense_receipts_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'expense-receipts'
    AND public.current_user_role() IN ('owner', 'admin', 'super_admin', 'accountant')
  );

DROP POLICY IF EXISTS expense_receipts_delete ON storage.objects;
CREATE POLICY expense_receipts_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'expense-receipts'
    AND public.current_user_role() IN ('owner', 'admin', 'super_admin', 'accountant')
  );
