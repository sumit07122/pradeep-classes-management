-- ============================================================================
-- Migration: 0047_phase5_security_rls_audit_and_backup_hardening.sql
-- Description:
--   Phase 5 — Security & Data Protection Hardening:
--   1. Fixes public.is_staff() to include 'accountant' and hardens search_path on auth helpers;
--      drops legacy timetables_super_admin_all policy from 0032.
--   2. Enforces tenant-scoped storage policies on 'expense-receipts' bucket and configures
--      server-side file_size_limit and allowed_mime_types across all storage buckets.
--   3. Adds server-side BEFORE INSERT OR UPDATE input validation trigger (trg_validate_server_inputs)
--      blocking negative amounts, empty required names, control characters, and script payloads.
--   4. Adds automatic AFTER INSERT OR UPDATE OR DELETE immutable audit trigger
--      (trg_capture_immutable_audit_log) and record_security_audit_event() RPC across critical tables.
--   5. Upgrades _internal_export_institute_snapshot, admin_export_institute_backup,
--      admin_restore_institute_backup, admin_undo_audit_action, and admin_purge_demo_data:
--      - Removes all legacy super_admin bypasses (strictly owner/admin + tenant-isolated).
--      - Preserves all Phase 2–4 extended student columns and new tables (schools, courses,
--        classrooms, teacher_attendance, admission_enquiries, stock_items, stock_movements,
--        student_admission_date_audits).
-- SAFETY GUARANTEE: Non-destructive additive migration. Zero data loss on existing records.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Harden Role Authorization Helpers & Drop Legacy super_admin Policies
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_current_user_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
    AND public.current_user_institute_id() IS NOT NULL,
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'teacher'::app_role, 'accountant'::app_role)
    AND public.current_user_institute_id() IS NOT NULL,
    false
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_current_user_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated;

-- Drop legacy unscoped super_admin policy on timetables (from 0032)
DROP POLICY IF EXISTS timetables_super_admin_all ON public.timetables;

-- Ensure audit_logs RLS allows owner/admin/accountant read within institute and all staff insert
DROP POLICY IF EXISTS audit_admin_read ON public.audit_logs;
CREATE POLICY audit_admin_read ON public.audit_logs
  FOR SELECT TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'accountant'::app_role)
  );

DROP POLICY IF EXISTS audit_staff_insert ON public.audit_logs;
CREATE POLICY audit_staff_insert ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.is_staff()
  );

-- ----------------------------------------------------------------------------
-- 2. Storage Bucket Limits & Tenant-Isolated Expense Receipts Policies
-- ----------------------------------------------------------------------------
UPDATE storage.buckets
SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
WHERE id IN ('student-documents', 'expense-receipts');

UPDATE storage.buckets
SET
  file_size_limit = 2097152,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id = 'student-photos';

DROP POLICY IF EXISTS expense_receipts_read ON storage.objects;
CREATE POLICY expense_receipts_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'expense-receipts'
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'accountant'::app_role)
    AND (
      (storage.foldername(name))[1] = public.current_user_institute_id()::text
      OR EXISTS (
        SELECT 1 FROM public.institute_expenses ie
        WHERE ie.institute_id = public.current_user_institute_id()
          AND ie.receipt_url IS NOT NULL
          AND ie.receipt_url LIKE '%' || storage.objects.name
      )
    )
  );

DROP POLICY IF EXISTS expense_receipts_upload ON storage.objects;
CREATE POLICY expense_receipts_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'expense-receipts'
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'accountant'::app_role)
    AND (storage.foldername(name))[1] = public.current_user_institute_id()::text
  );

DROP POLICY IF EXISTS expense_receipts_delete ON storage.objects;
CREATE POLICY expense_receipts_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'expense-receipts'
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role, 'accountant'::app_role)
    AND (
      (storage.foldername(name))[1] = public.current_user_institute_id()::text
      OR EXISTS (
        SELECT 1 FROM public.institute_expenses ie
        WHERE ie.institute_id = public.current_user_institute_id()
          AND ie.receipt_url IS NOT NULL
          AND ie.receipt_url LIKE '%' || storage.objects.name
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 3. Server-Side Input Validation Trigger across Core Operational Tables
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_validate_server_inputs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_TABLE_NAME = 'students' THEN
    NEW.full_name := regexp_replace(coalesce(trim(NEW.full_name), ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F<>]', '', 'g');
    NEW.admission_no := regexp_replace(coalesce(trim(NEW.admission_no), ''), '[\x00-\x1F\x7F<>]', '', 'g');
    IF length(NEW.full_name) < 2 OR length(NEW.full_name) > 160 THEN
      RAISE EXCEPTION 'Invalid student full_name: must be between 2 and 160 characters';
    END IF;
    IF length(NEW.admission_no) < 1 OR length(NEW.admission_no) > 64 THEN
      RAISE EXCEPTION 'Invalid student admission_no: must be between 1 and 64 characters';
    END IF;
    IF NEW.custom_total_fee IS NOT NULL AND NEW.custom_total_fee < 0 THEN
      RAISE EXCEPTION 'Invalid custom_total_fee: cannot be negative';
    END IF;
    IF NEW.concession_amount IS NOT NULL AND NEW.concession_amount < 0 THEN
      RAISE EXCEPTION 'Invalid concession_amount: cannot be negative';
    END IF;

  ELSIF TG_TABLE_NAME = 'teachers' THEN
    NEW.full_name := regexp_replace(coalesce(trim(NEW.full_name), ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F<>]', '', 'g');
    IF length(NEW.full_name) < 2 OR length(NEW.full_name) > 160 THEN
      RAISE EXCEPTION 'Invalid teacher full_name: must be between 2 and 160 characters';
    END IF;

  ELSIF TG_TABLE_NAME = 'batches' THEN
    NEW.name := regexp_replace(coalesce(trim(NEW.name), ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F<>]', '', 'g');
    IF length(NEW.name) < 1 OR length(NEW.name) > 120 THEN
      RAISE EXCEPTION 'Invalid batch name: must be between 1 and 120 characters';
    END IF;
    IF NEW.capacity IS NOT NULL AND NEW.capacity < 0 THEN
      RAISE EXCEPTION 'Invalid batch capacity: cannot be negative';
    END IF;

  ELSIF TG_TABLE_NAME = 'fee_records' THEN
    IF NEW.amount IS NULL OR NEW.amount < 0 THEN
      RAISE EXCEPTION 'Invalid fee_records.amount: cannot be negative';
    END IF;
    IF NEW.paid_amount IS NOT NULL AND NEW.paid_amount < 0 THEN
      RAISE EXCEPTION 'Invalid fee_records.paid_amount: cannot be negative';
    END IF;
    IF NEW.discount_amount IS NOT NULL AND NEW.discount_amount < 0 THEN
      RAISE EXCEPTION 'Invalid fee_records.discount_amount: cannot be negative';
    END IF;

  ELSIF TG_TABLE_NAME = 'fee_payments' THEN
    IF NEW.amount IS NULL OR NEW.amount <= 0 THEN
      RAISE EXCEPTION 'Invalid fee_payments.amount: must be greater than zero';
    END IF;

  ELSIF TG_TABLE_NAME IN ('institute_incomes', 'institute_expenses') THEN
    IF NEW.amount IS NULL OR NEW.amount <= 0 THEN
      RAISE EXCEPTION 'Invalid % amount: must be greater than zero', TG_TABLE_NAME;
    END IF;
    NEW.description := regexp_replace(coalesce(trim(NEW.description), ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F<>]', '', 'g');
    IF length(NEW.description) < 1 OR length(NEW.description) > 500 THEN
      RAISE EXCEPTION 'Invalid % description: must be between 1 and 500 characters', TG_TABLE_NAME;
    END IF;

  ELSIF TG_TABLE_NAME = 'admission_enquiries' THEN
    NEW.student_name := regexp_replace(coalesce(trim(NEW.student_name), ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F<>]', '', 'g');
    IF length(NEW.student_name) < 2 OR length(NEW.student_name) > 160 THEN
      RAISE EXCEPTION 'Invalid enquiry student_name: must be between 2 and 160 characters';
    END IF;
    IF length(regexp_replace(coalesce(NEW.phone, ''), '\D', '', 'g')) < 10 THEN
      RAISE EXCEPTION 'Invalid enquiry phone: must contain at least 10 digits';
    END IF;

  ELSIF TG_TABLE_NAME = 'exams' THEN
    NEW.title := regexp_replace(coalesce(trim(NEW.title), ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F<>]', '', 'g');
    IF length(NEW.title) < 1 OR length(NEW.title) > 160 THEN
      RAISE EXCEPTION 'Invalid exam title: must be between 1 and 160 characters';
    END IF;
    IF NEW.total_marks IS NULL OR NEW.total_marks <= 0 THEN
      RAISE EXCEPTION 'Invalid exams.total_marks: must be greater than zero';
    END IF;
    IF NEW.passing_marks IS NOT NULL AND (NEW.passing_marks < 0 OR NEW.passing_marks > NEW.total_marks) THEN
      RAISE EXCEPTION 'Invalid exams.passing_marks: must be between 0 and total_marks';
    END IF;

  ELSIF TG_TABLE_NAME = 'exam_marks' THEN
    IF NEW.marks_obtained IS NOT NULL AND NEW.marks_obtained < 0 THEN
      RAISE EXCEPTION 'Invalid exam_marks.marks_obtained: cannot be negative';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_students_input ON public.students;
CREATE TRIGGER trg_validate_students_input
  BEFORE INSERT OR UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.trg_validate_server_inputs();

DROP TRIGGER IF EXISTS trg_validate_teachers_input ON public.teachers;
CREATE TRIGGER trg_validate_teachers_input
  BEFORE INSERT OR UPDATE ON public.teachers
  FOR EACH ROW EXECUTE FUNCTION public.trg_validate_server_inputs();

DROP TRIGGER IF EXISTS trg_validate_batches_input ON public.batches;
CREATE TRIGGER trg_validate_batches_input
  BEFORE INSERT OR UPDATE ON public.batches
  FOR EACH ROW EXECUTE FUNCTION public.trg_validate_server_inputs();

DROP TRIGGER IF EXISTS trg_validate_fee_records_input ON public.fee_records;
CREATE TRIGGER trg_validate_fee_records_input
  BEFORE INSERT OR UPDATE ON public.fee_records
  FOR EACH ROW EXECUTE FUNCTION public.trg_validate_server_inputs();

DROP TRIGGER IF EXISTS trg_validate_fee_payments_input ON public.fee_payments;
CREATE TRIGGER trg_validate_fee_payments_input
  BEFORE INSERT OR UPDATE ON public.fee_payments
  FOR EACH ROW EXECUTE FUNCTION public.trg_validate_server_inputs();

DROP TRIGGER IF EXISTS trg_validate_institute_incomes_input ON public.institute_incomes;
CREATE TRIGGER trg_validate_institute_incomes_input
  BEFORE INSERT OR UPDATE ON public.institute_incomes
  FOR EACH ROW EXECUTE FUNCTION public.trg_validate_server_inputs();

DROP TRIGGER IF EXISTS trg_validate_institute_expenses_input ON public.institute_expenses;
CREATE TRIGGER trg_validate_institute_expenses_input
  BEFORE INSERT OR UPDATE ON public.institute_expenses
  FOR EACH ROW EXECUTE FUNCTION public.trg_validate_server_inputs();

DROP TRIGGER IF EXISTS trg_validate_admission_enquiries_input ON public.admission_enquiries;
CREATE TRIGGER trg_validate_admission_enquiries_input
  BEFORE INSERT OR UPDATE ON public.admission_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.trg_validate_server_inputs();

DROP TRIGGER IF EXISTS trg_validate_exams_input ON public.exams;
CREATE TRIGGER trg_validate_exams_input
  BEFORE INSERT OR UPDATE ON public.exams
  FOR EACH ROW EXECUTE FUNCTION public.trg_validate_server_inputs();

DROP TRIGGER IF EXISTS trg_validate_exam_marks_input ON public.exam_marks;
CREATE TRIGGER trg_validate_exam_marks_input
  BEFORE INSERT OR UPDATE ON public.exam_marks
  FOR EACH ROW EXECUTE FUNCTION public.trg_validate_server_inputs();

-- ----------------------------------------------------------------------------
-- 4. Automatic Immutable Audit Log Trigger & Explicit Audit RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_security_audit_event(
  p_action text,
  p_table_name text,
  p_record_id uuid DEFAULT NULL,
  p_previous_state jsonb DEFAULT NULL,
  p_new_state jsonb DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_inst_id uuid := public.current_user_institute_id();
  v_role public.app_role := public.current_user_role();
  v_audit_id uuid;
BEGIN
  IF auth.uid() IS NULL OR v_inst_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Must be authenticated within an active institute';
  END IF;

  IF v_role NOT IN ('owner'::app_role, 'admin'::app_role, 'accountant'::app_role, 'teacher'::app_role) THEN
    RAISE EXCEPTION 'Unauthorized: Only institute staff can record audit events';
  END IF;

  INSERT INTO public.audit_logs (
    institute_id,
    actor_id,
    action,
    table_name,
    record_id,
    before_data,
    after_data,
    previous_state,
    new_state,
    created_at
  ) VALUES (
    v_inst_id,
    auth.uid(),
    upper(regexp_replace(coalesce(trim(p_action), 'SYSTEM_EVENT'), '[^a-zA-Z0-9_]+', '_', 'g')),
    coalesce(nullif(trim(p_table_name), ''), 'system'),
    p_record_id,
    p_previous_state,
    p_new_state,
    p_previous_state,
    p_new_state,
    now()
  )
  RETURNING id INTO v_audit_id;

  RETURN v_audit_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_security_audit_event(text, text, uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_security_audit_event(text, text, uuid, jsonb, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.trg_capture_immutable_audit_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_inst_id uuid;
  v_record_id uuid;
  v_before jsonb := NULL;
  v_after jsonb := NULL;
  v_action text;
BEGIN
  -- Skip when bulk restore/purge sets transaction-local skip flag
  IF current_setting('institute.skip_auto_audit', true) = 'true' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_after := to_jsonb(NEW);
    v_inst_id := COALESCE((v_after->>'institute_id')::uuid, public.current_user_institute_id());
    v_record_id := CASE WHEN (v_after->>'id') ~* '^[0-9a-f-]{36}$' THEN (v_after->>'id')::uuid ELSE NULL END;
    v_action := 'CREATE_' || upper(TG_TABLE_NAME);
  ELSIF TG_OP = 'UPDATE' THEN
    v_before := to_jsonb(OLD);
    v_after := to_jsonb(NEW);
    -- Ignore no-op updates where only updated_at changed
    IF (v_before - 'updated_at') = (v_after - 'updated_at') THEN
      RETURN NEW;
    END IF;
    v_inst_id := COALESCE((v_after->>'institute_id')::uuid, (v_before->>'institute_id')::uuid, public.current_user_institute_id());
    v_record_id := CASE WHEN (v_after->>'id') ~* '^[0-9a-f-]{36}$' THEN (v_after->>'id')::uuid ELSE NULL END;
    IF (v_before->>'status') IS DISTINCT FROM (v_after->>'status') AND (v_after->>'status') = 'reversed' THEN
      v_action := 'REVERSE_' || upper(TG_TABLE_NAME);
    ELSE
      v_action := 'UPDATE_' || upper(TG_TABLE_NAME);
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    v_before := to_jsonb(OLD);
    v_inst_id := COALESCE((v_before->>'institute_id')::uuid, public.current_user_institute_id());
    v_record_id := CASE WHEN (v_before->>'id') ~* '^[0-9a-f-]{36}$' THEN (v_before->>'id')::uuid ELSE NULL END;
    v_action := 'DELETE_' || upper(TG_TABLE_NAME);
  END IF;

  IF v_inst_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Avoid duplicate audit row if an RPC already logged an explicit entry for this record in the same transaction
  IF v_record_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.audit_logs a
    WHERE a.institute_id = v_inst_id
      AND a.table_name = TG_TABLE_NAME
      AND a.record_id = v_record_id
      AND a.created_at = now()
  ) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  INSERT INTO public.audit_logs (
    institute_id,
    actor_id,
    action,
    table_name,
    record_id,
    before_data,
    after_data,
    previous_state,
    new_state,
    created_at
  ) VALUES (
    v_inst_id,
    auth.uid(),
    v_action,
    TG_TABLE_NAME,
    v_record_id,
    v_before,
    v_after,
    v_before,
    v_after,
    now()
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

DO $$
DECLARE
  v_tbl text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'students',
    'teachers',
    'batches',
    'fee_structures',
    'fee_records',
    'fee_payments',
    'institute_incomes',
    'institute_expenses',
    'teacher_payrolls',
    'student_documents',
    'schools',
    'institute_settings',
    'admission_enquiries',
    'exams',
    'exam_marks',
    'whatsapp_settings'
  ]
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = v_tbl
    ) THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_auto_audit_%I ON public.%I', v_tbl, v_tbl);
      EXECUTE format(
        'CREATE TRIGGER trg_auto_audit_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.trg_capture_immutable_audit_log()',
        v_tbl,
        v_tbl
      );
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 5. Upgrade Backup Export, Restore, Undo & Purge RPCs (Complete Phase 2-5 Schema + Zero super_admin)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._internal_export_institute_snapshot(p_institute_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions, pg_temp
AS $$
DECLARE
  v_caller_role public.app_role;
  v_caller_inst uuid;
  v_schools jsonb := '[]'::jsonb;
  v_courses jsonb := '[]'::jsonb;
  v_classrooms jsonb := '[]'::jsonb;
  v_students jsonb;
  v_teachers jsonb;
  v_batches jsonb;
  v_timetables jsonb;
  v_att_sess jsonb;
  v_att_rec jsonb;
  v_teacher_att jsonb := '[]'::jsonb;
  v_class_sess jsonb;
  v_class_diaries jsonb;
  v_homework jsonb;
  v_hw_subs jsonb;
  v_exams jsonb;
  v_exam_marks jsonb;
  v_materials jsonb;
  v_announcements jsonb;
  v_fee_structs jsonb;
  v_fee_records jsonb;
  v_fee_payments jsonb;
  v_salary_configs jsonb;
  v_teacher_batches jsonb;
  v_teacher_payrolls jsonb;
  v_incomes jsonb;
  v_expenses jsonb;
  v_enquiries jsonb := '[]'::jsonb;
  v_stock_items jsonb := '[]'::jsonb;
  v_stock_movements jsonb := '[]'::jsonb;
  v_doubts jsonb;
  v_points jsonb;
  v_badges jsonb;
  v_streaks jsonb;
  v_docs jsonb;
  v_certs jsonb;
  v_progress jsonb;
  v_parent_students jsonb;
  v_student_batch_history jsonb;
  v_admit_date_audits jsonb := '[]'::jsonb;
  v_counts jsonb;
  v_tables jsonb;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner'::app_role, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Unauthorized: Only an institute Owner or Admin can export institute snapshots';
  END IF;

  v_caller_inst := public.current_user_institute_id();
  IF v_caller_inst IS NULL OR p_institute_id IS DISTINCT FROM v_caller_inst THEN
    RAISE EXCEPTION 'Unauthorized: Caller institute does not match requested institute';
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_schools FROM public.schools t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_courses FROM public.courses t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_classrooms FROM public.classrooms t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_students FROM public.students t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_teachers FROM public.teachers t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_batches FROM public.batches t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_timetables FROM public.timetables t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_att_sess FROM public.attendance_sessions t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_att_rec FROM public.attendance_records t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_teacher_att FROM public.teacher_attendance t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_class_sess FROM public.class_sessions t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_class_diaries FROM public.class_diaries t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_homework FROM public.homework t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_hw_subs FROM public.homework_submissions t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_exams FROM public.exams t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_exam_marks FROM public.exam_marks t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_materials FROM public.study_materials t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_announcements FROM public.announcements t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_fee_structs FROM public.fee_structures t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_fee_records FROM public.fee_records t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_fee_payments FROM public.fee_payments t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_salary_configs FROM public.teacher_salary_configs t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_teacher_batches FROM public.teacher_batches t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_teacher_payrolls FROM public.teacher_payrolls t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_incomes FROM public.institute_incomes t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_expenses FROM public.institute_expenses t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_enquiries FROM public.admission_enquiries t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_stock_items FROM public.stock_items t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_stock_movements FROM public.stock_movements t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_doubts FROM public.student_doubts t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_points FROM public.student_points_ledger t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_badges FROM public.student_badges t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_streaks FROM public.student_streaks t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_docs FROM public.student_documents t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_certs FROM public.student_certificates t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_progress FROM public.batch_topic_progress t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_parent_students FROM public.parent_students t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_student_batch_history FROM public.student_batch_history t WHERE t.institute_id = p_institute_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_admit_date_audits FROM public.student_admission_date_audits t WHERE t.institute_id = p_institute_id;

  v_counts := jsonb_build_object(
    'schools', jsonb_array_length(v_schools),
    'courses', jsonb_array_length(v_courses),
    'classrooms', jsonb_array_length(v_classrooms),
    'students', jsonb_array_length(v_students),
    'teachers', jsonb_array_length(v_teachers),
    'batches', jsonb_array_length(v_batches),
    'timetables', jsonb_array_length(v_timetables),
    'attendance_sessions', jsonb_array_length(v_att_sess),
    'attendance_records', jsonb_array_length(v_att_rec),
    'teacher_attendance', jsonb_array_length(v_teacher_att),
    'class_sessions', jsonb_array_length(v_class_sess),
    'class_diaries', jsonb_array_length(v_class_diaries),
    'homework', jsonb_array_length(v_homework),
    'homework_submissions', jsonb_array_length(v_hw_subs),
    'exams', jsonb_array_length(v_exams),
    'exam_marks', jsonb_array_length(v_exam_marks),
    'study_materials', jsonb_array_length(v_materials),
    'announcements', jsonb_array_length(v_announcements),
    'fee_structures', jsonb_array_length(v_fee_structs),
    'fee_records', jsonb_array_length(v_fee_records),
    'fee_payments', jsonb_array_length(v_fee_payments),
    'teacher_salary_configs', jsonb_array_length(v_salary_configs),
    'teacher_batches', jsonb_array_length(v_teacher_batches),
    'teacher_payrolls', jsonb_array_length(v_teacher_payrolls),
    'institute_incomes', jsonb_array_length(v_incomes),
    'institute_expenses', jsonb_array_length(v_expenses),
    'admission_enquiries', jsonb_array_length(v_enquiries),
    'stock_items', jsonb_array_length(v_stock_items),
    'stock_movements', jsonb_array_length(v_stock_movements),
    'student_doubts', jsonb_array_length(v_doubts),
    'student_points_ledger', jsonb_array_length(v_points),
    'student_badges', jsonb_array_length(v_badges),
    'student_streaks', jsonb_array_length(v_streaks),
    'student_documents', jsonb_array_length(v_docs),
    'student_certificates', jsonb_array_length(v_certs),
    'batch_topic_progress', jsonb_array_length(v_progress),
    'parent_students', jsonb_array_length(v_parent_students),
    'student_batch_history', jsonb_array_length(v_student_batch_history),
    'student_admission_date_audits', jsonb_array_length(v_admit_date_audits)
  );

  v_tables := jsonb_build_object(
    'schools', v_schools,
    'courses', v_courses,
    'classrooms', v_classrooms,
    'batches', v_batches,
    'teachers', v_teachers,
    'students', v_students,
    'timetables', v_timetables,
    'attendance_sessions', v_att_sess,
    'attendance_records', v_att_rec,
    'teacher_attendance', v_teacher_att,
    'class_sessions', v_class_sess,
    'class_diaries', v_class_diaries,
    'homework', v_homework,
    'homework_submissions', v_hw_subs,
    'exams', v_exams,
    'exam_marks', v_exam_marks,
    'study_materials', v_materials,
    'announcements', v_announcements,
    'fee_structures', v_fee_structs,
    'fee_records', v_fee_records,
    'fee_payments', v_fee_payments,
    'teacher_salary_configs', v_salary_configs,
    'teacher_batches', v_teacher_batches,
    'teacher_payrolls', v_teacher_payrolls,
    'institute_incomes', v_incomes,
    'institute_expenses', v_expenses,
    'admission_enquiries', v_enquiries,
    'stock_items', v_stock_items,
    'stock_movements', v_stock_movements,
    'student_doubts', v_doubts,
    'student_points_ledger', v_points,
    'student_badges', v_badges,
    'student_streaks', v_streaks,
    'student_documents', v_docs,
    'student_certificates', v_certs,
    'batch_topic_progress', v_progress,
    'parent_students', v_parent_students,
    'student_batch_history', v_student_batch_history,
    'student_admission_date_audits', v_admit_date_audits
  );

  RETURN jsonb_build_object(
    'version', '1.0',
    'institute_id', p_institute_id,
    'timestamp', now(),
    'counts', v_counts,
    'tables', v_tables
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_export_institute_backup()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions, pg_temp
AS $$
DECLARE
  v_caller_role public.app_role;
  v_caller_inst uuid;
  v_backup jsonb;
  v_checksum text;
  v_backup_id uuid;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner'::app_role, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Unauthorized: Only an institute Owner or Admin can export full database backups';
  END IF;

  v_caller_inst := public.current_user_institute_id();
  IF v_caller_inst IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller has no institute association';
  END IF;

  v_backup := public._internal_export_institute_snapshot(v_caller_inst);
  v_checksum := md5(v_backup::text);

  INSERT INTO public.institute_backups (
    institute_id,
    backup_type,
    created_at,
    created_by,
    record_counts,
    snapshot_data,
    checksum,
    notes
  ) VALUES (
    v_caller_inst,
    'manual_export',
    now(),
    auth.uid(),
    v_backup->'counts',
    v_backup,
    v_checksum,
    'Manual export via admin_export_institute_backup'
  ) RETURNING id INTO v_backup_id;

  INSERT INTO public.audit_logs (
    actor_id, action, table_name, record_id, institute_id,
    new_state, created_at
  ) VALUES (
    auth.uid(),
    'EXPORT_INSTITUTE_BACKUP',
    'institute_backups',
    v_backup_id,
    v_caller_inst,
    jsonb_build_object('backup_id', v_backup_id, 'checksum', v_checksum, 'counts', v_backup->'counts'),
    now()
  );

  RETURN v_backup || jsonb_build_object('backup_id', v_backup_id, 'checksum', v_checksum);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_restore_institute_backup(p_backup_json jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions, pg_temp
AS $$
DECLARE
  v_caller_role public.app_role;
  v_caller_inst uuid;
  v_target_inst uuid;
  v_snapshot jsonb;
  v_checksum text;
  v_pre_backup_id uuid;
  v_tables jsonb;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role != 'owner'::app_role THEN
    RAISE EXCEPTION 'Unauthorized: Only an institute Owner can restore database backups';
  END IF;

  IF p_backup_json IS NULL
     OR (p_backup_json->>'version') IS DISTINCT FROM '1.0'
     OR (p_backup_json->'tables') IS NULL
     OR jsonb_typeof(p_backup_json->'tables') != 'object' THEN
    RAISE EXCEPTION 'Invalid backup payload: must be JSON with version "1.0" and a valid "tables" object';
  END IF;

  v_caller_inst := public.current_user_institute_id();
  IF v_caller_inst IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller has no institute association';
  END IF;

  v_target_inst := v_caller_inst;

  IF (p_backup_json->>'institute_id') IS NOT NULL
     AND (p_backup_json->>'institute_id')::uuid IS DISTINCT FROM v_target_inst THEN
    RAISE EXCEPTION 'Unauthorized: Backup institute ID % does not match caller institute ID %',
      (p_backup_json->>'institute_id'), v_target_inst;
  END IF;

  -- 1. Automatic Pre-Restore Safety Snapshot
  v_snapshot := public._internal_export_institute_snapshot(v_target_inst);
  v_checksum := md5(v_snapshot::text);

  INSERT INTO public.institute_backups (
    institute_id,
    backup_type,
    created_at,
    created_by,
    record_counts,
    snapshot_data,
    checksum,
    notes
  ) VALUES (
    v_target_inst,
    'pre_restore_snapshot',
    now(),
    auth.uid(),
    v_snapshot->'counts',
    v_snapshot,
    v_checksum,
    'Automatic pre-restore safety snapshot before restoring backup'
  ) RETURNING id INTO v_pre_backup_id;

  -- Suppress per-row auto-audit during bulk restore; we record a single summary audit row below
  PERFORM set_config('institute.skip_auto_audit', 'true', true);

  -- 2. Clear current operational data for target institute in reverse FK order
  DELETE FROM public.student_admission_date_audits WHERE institute_id = v_target_inst;
  DELETE FROM public.student_doubts WHERE institute_id = v_target_inst;
  DELETE FROM public.student_points_ledger WHERE institute_id = v_target_inst;
  DELETE FROM public.student_badges WHERE institute_id = v_target_inst;
  DELETE FROM public.student_streaks WHERE institute_id = v_target_inst;
  DELETE FROM public.student_documents WHERE institute_id = v_target_inst;
  DELETE FROM public.student_certificates WHERE institute_id = v_target_inst;
  DELETE FROM public.parent_students WHERE institute_id = v_target_inst;
  DELETE FROM public.student_batch_history WHERE institute_id = v_target_inst;
  DELETE FROM public.whatsapp_message_queue WHERE institute_id = v_target_inst;
  DELETE FROM public.attendance_records WHERE institute_id = v_target_inst;
  DELETE FROM public.attendance_sessions WHERE institute_id = v_target_inst;
  DELETE FROM public.teacher_attendance WHERE institute_id = v_target_inst;
  DELETE FROM public.homework_submissions WHERE institute_id = v_target_inst;
  DELETE FROM public.homework WHERE institute_id = v_target_inst;
  DELETE FROM public.exam_marks WHERE institute_id = v_target_inst;
  DELETE FROM public.exams WHERE institute_id = v_target_inst;
  DELETE FROM public.class_diaries WHERE institute_id = v_target_inst;
  DELETE FROM public.class_sessions WHERE institute_id = v_target_inst;
  DELETE FROM public.timetables WHERE institute_id = v_target_inst;
  DELETE FROM public.study_materials WHERE institute_id = v_target_inst;
  DELETE FROM public.announcements WHERE institute_id = v_target_inst;
  DELETE FROM public.batch_topic_progress WHERE institute_id = v_target_inst;
  DELETE FROM public.stock_movements WHERE institute_id = v_target_inst;
  DELETE FROM public.stock_items WHERE institute_id = v_target_inst;
  DELETE FROM public.admission_enquiries WHERE institute_id = v_target_inst;
  DELETE FROM public.fee_payments WHERE institute_id = v_target_inst;
  DELETE FROM public.fee_records WHERE institute_id = v_target_inst;
  DELETE FROM public.fee_structures WHERE institute_id = v_target_inst;
  DELETE FROM public.teacher_payrolls WHERE institute_id = v_target_inst;
  DELETE FROM public.teacher_salary_configs WHERE institute_id = v_target_inst;
  DELETE FROM public.teacher_batches WHERE institute_id = v_target_inst;
  DELETE FROM public.institute_expenses WHERE institute_id = v_target_inst;
  DELETE FROM public.institute_incomes WHERE institute_id = v_target_inst;
  DELETE FROM public.students WHERE institute_id = v_target_inst;
  DELETE FROM public.teachers WHERE institute_id = v_target_inst;
  DELETE FROM public.batches WHERE institute_id = v_target_inst;
  DELETE FROM public.classrooms WHERE institute_id = v_target_inst;
  DELETE FROM public.courses WHERE institute_id = v_target_inst;
  DELETE FROM public.schools WHERE institute_id = v_target_inst;

  v_tables := p_backup_json->'tables';

  -- 3. Restore tables in dependency order forcing institute_id = v_target_inst
  IF jsonb_typeof(v_tables->'schools') = 'array' AND jsonb_array_length(v_tables->'schools') > 0 THEN
    INSERT INTO public.schools (
      id, institute_id, name, address, location, district, board,
      school_type, medium, contact_phone, is_active, created_at, updated_at
    )
    SELECT
      r.id, v_target_inst, r.name, r.address, r.location, r.district, r.board,
      r.school_type, r.medium, r.contact_phone, coalesce(r.is_active, true),
      coalesce(r.created_at, now()), coalesce(r.updated_at, now())
    FROM jsonb_populate_recordset(null::public.schools, v_tables->'schools') r
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'courses') = 'array' AND jsonb_array_length(v_tables->'courses') > 0 THEN
    INSERT INTO public.courses
    SELECT * FROM jsonb_populate_recordset(null::public.courses, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'courses') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'classrooms') = 'array' AND jsonb_array_length(v_tables->'classrooms') > 0 THEN
    INSERT INTO public.classrooms
    SELECT * FROM jsonb_populate_recordset(null::public.classrooms, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'classrooms') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'batches') = 'array' AND jsonb_array_length(v_tables->'batches') > 0 THEN
    INSERT INTO public.batches
    SELECT * FROM jsonb_populate_recordset(null::public.batches, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'batches') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'teachers') = 'array' AND jsonb_array_length(v_tables->'teachers') > 0 THEN
    INSERT INTO public.teachers
    SELECT * FROM jsonb_populate_recordset(null::public.teachers, (
      SELECT jsonb_agg(
        elem || jsonb_build_object(
          'institute_id', v_target_inst,
          'profile_id', CASE
            WHEN (elem->>'profile_id') IS NOT NULL
                 AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id::text = (elem->>'profile_id'))
            THEN (elem->>'profile_id')::uuid
            ELSE NULL
          END
        )
      )
      FROM jsonb_array_elements(v_tables->'teachers') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  -- Restore students with full Phase 2 extended columns (school_id, guardian, custom fees, etc.)
  IF jsonb_typeof(v_tables->'students') = 'array' AND jsonb_array_length(v_tables->'students') > 0 THEN
    INSERT INTO public.students
    SELECT * FROM jsonb_populate_recordset(null::public.students, (
      SELECT jsonb_agg(
        elem || jsonb_build_object(
          'institute_id', v_target_inst,
          'profile_id', CASE
            WHEN (elem->>'profile_id') IS NOT NULL
                 AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id::text = (elem->>'profile_id'))
            THEN (elem->>'profile_id')::uuid
            ELSE NULL
          END,
          'school_id', CASE
            WHEN (elem->>'school_id') IS NOT NULL
                 AND EXISTS (SELECT 1 FROM public.schools sc WHERE sc.id::text = (elem->>'school_id'))
            THEN (elem->>'school_id')::uuid
            ELSE NULL
          END,
          'batch_id', CASE
            WHEN (elem->>'batch_id') IS NOT NULL
                 AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id::text = (elem->>'batch_id'))
            THEN (elem->>'batch_id')::uuid
            ELSE NULL
          END
        )
      )
      FROM jsonb_array_elements(v_tables->'students') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'timetables') = 'array' AND jsonb_array_length(v_tables->'timetables') > 0 THEN
    INSERT INTO public.timetables
    SELECT * FROM jsonb_populate_recordset(null::public.timetables, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'timetables') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'attendance_sessions') = 'array' AND jsonb_array_length(v_tables->'attendance_sessions') > 0 THEN
    INSERT INTO public.attendance_sessions
    SELECT * FROM jsonb_populate_recordset(null::public.attendance_sessions, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'attendance_sessions') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'attendance_records') = 'array' AND jsonb_array_length(v_tables->'attendance_records') > 0 THEN
    INSERT INTO public.attendance_records
    SELECT * FROM jsonb_populate_recordset(null::public.attendance_records, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'attendance_records') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'teacher_attendance') = 'array' AND jsonb_array_length(v_tables->'teacher_attendance') > 0 THEN
    INSERT INTO public.teacher_attendance
    SELECT * FROM jsonb_populate_recordset(null::public.teacher_attendance, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'teacher_attendance') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'class_sessions') = 'array' AND jsonb_array_length(v_tables->'class_sessions') > 0 THEN
    INSERT INTO public.class_sessions
    SELECT * FROM jsonb_populate_recordset(null::public.class_sessions, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'class_sessions') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'class_diaries') = 'array' AND jsonb_array_length(v_tables->'class_diaries') > 0 THEN
    INSERT INTO public.class_diaries
    SELECT * FROM jsonb_populate_recordset(null::public.class_diaries, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'class_diaries') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'homework') = 'array' AND jsonb_array_length(v_tables->'homework') > 0 THEN
    INSERT INTO public.homework
    SELECT * FROM jsonb_populate_recordset(null::public.homework, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'homework') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'homework_submissions') = 'array' AND jsonb_array_length(v_tables->'homework_submissions') > 0 THEN
    INSERT INTO public.homework_submissions
    SELECT * FROM jsonb_populate_recordset(null::public.homework_submissions, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'homework_submissions') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'exams') = 'array' AND jsonb_array_length(v_tables->'exams') > 0 THEN
    INSERT INTO public.exams
    SELECT * FROM jsonb_populate_recordset(null::public.exams, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'exams') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'exam_marks') = 'array' AND jsonb_array_length(v_tables->'exam_marks') > 0 THEN
    INSERT INTO public.exam_marks
    SELECT * FROM jsonb_populate_recordset(null::public.exam_marks, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'exam_marks') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'study_materials') = 'array' AND jsonb_array_length(v_tables->'study_materials') > 0 THEN
    INSERT INTO public.study_materials
    SELECT * FROM jsonb_populate_recordset(null::public.study_materials, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'study_materials') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'announcements') = 'array' AND jsonb_array_length(v_tables->'announcements') > 0 THEN
    INSERT INTO public.announcements
    SELECT * FROM jsonb_populate_recordset(null::public.announcements, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'announcements') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'fee_structures') = 'array' AND jsonb_array_length(v_tables->'fee_structures') > 0 THEN
    INSERT INTO public.fee_structures
    SELECT * FROM jsonb_populate_recordset(null::public.fee_structures, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'fee_structures') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'fee_records') = 'array' AND jsonb_array_length(v_tables->'fee_records') > 0 THEN
    INSERT INTO public.fee_records
    SELECT * FROM jsonb_populate_recordset(null::public.fee_records, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'fee_records') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'fee_payments') = 'array' AND jsonb_array_length(v_tables->'fee_payments') > 0 THEN
    INSERT INTO public.fee_payments
    SELECT * FROM jsonb_populate_recordset(null::public.fee_payments, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'fee_payments') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'teacher_salary_configs') = 'array' AND jsonb_array_length(v_tables->'teacher_salary_configs') > 0 THEN
    INSERT INTO public.teacher_salary_configs
    SELECT * FROM jsonb_populate_recordset(null::public.teacher_salary_configs, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'teacher_salary_configs') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'teacher_batches') = 'array' AND jsonb_array_length(v_tables->'teacher_batches') > 0 THEN
    INSERT INTO public.teacher_batches
    SELECT * FROM jsonb_populate_recordset(null::public.teacher_batches, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'teacher_batches') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'teacher_payrolls') = 'array' AND jsonb_array_length(v_tables->'teacher_payrolls') > 0 THEN
    INSERT INTO public.teacher_payrolls
    SELECT * FROM jsonb_populate_recordset(null::public.teacher_payrolls, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'teacher_payrolls') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'institute_incomes') = 'array' AND jsonb_array_length(v_tables->'institute_incomes') > 0 THEN
    INSERT INTO public.institute_incomes
    SELECT * FROM jsonb_populate_recordset(null::public.institute_incomes, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'institute_incomes') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'institute_expenses') = 'array' AND jsonb_array_length(v_tables->'institute_expenses') > 0 THEN
    INSERT INTO public.institute_expenses
    SELECT * FROM jsonb_populate_recordset(null::public.institute_expenses, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'institute_expenses') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'admission_enquiries') = 'array' AND jsonb_array_length(v_tables->'admission_enquiries') > 0 THEN
    INSERT INTO public.admission_enquiries
    SELECT * FROM jsonb_populate_recordset(null::public.admission_enquiries, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'admission_enquiries') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'stock_items') = 'array' AND jsonb_array_length(v_tables->'stock_items') > 0 THEN
    INSERT INTO public.stock_items
    SELECT * FROM jsonb_populate_recordset(null::public.stock_items, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'stock_items') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'stock_movements') = 'array' AND jsonb_array_length(v_tables->'stock_movements') > 0 THEN
    INSERT INTO public.stock_movements
    SELECT * FROM jsonb_populate_recordset(null::public.stock_movements, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'stock_movements') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'student_doubts') = 'array' AND jsonb_array_length(v_tables->'student_doubts') > 0 THEN
    INSERT INTO public.student_doubts
    SELECT * FROM jsonb_populate_recordset(null::public.student_doubts, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'student_doubts') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'student_points_ledger') = 'array' AND jsonb_array_length(v_tables->'student_points_ledger') > 0 THEN
    INSERT INTO public.student_points_ledger
    SELECT * FROM jsonb_populate_recordset(null::public.student_points_ledger, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'student_points_ledger') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'student_badges') = 'array' AND jsonb_array_length(v_tables->'student_badges') > 0 THEN
    INSERT INTO public.student_badges
    SELECT * FROM jsonb_populate_recordset(null::public.student_badges, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'student_badges') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'student_streaks') = 'array' AND jsonb_array_length(v_tables->'student_streaks') > 0 THEN
    INSERT INTO public.student_streaks
    SELECT * FROM jsonb_populate_recordset(null::public.student_streaks, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'student_streaks') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'student_documents') = 'array' AND jsonb_array_length(v_tables->'student_documents') > 0 THEN
    INSERT INTO public.student_documents
    SELECT * FROM jsonb_populate_recordset(null::public.student_documents, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'student_documents') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'student_certificates') = 'array' AND jsonb_array_length(v_tables->'student_certificates') > 0 THEN
    INSERT INTO public.student_certificates
    SELECT * FROM jsonb_populate_recordset(null::public.student_certificates, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'student_certificates') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'batch_topic_progress') = 'array' AND jsonb_array_length(v_tables->'batch_topic_progress') > 0 THEN
    INSERT INTO public.batch_topic_progress
    SELECT * FROM jsonb_populate_recordset(null::public.batch_topic_progress, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'batch_topic_progress') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'parent_students') = 'array' AND jsonb_array_length(v_tables->'parent_students') > 0 THEN
    INSERT INTO public.parent_students (
      id, parent_profile_id, student_id, relationship_type, is_verified,
      verified_by, verified_at, created_at, institute_id
    )
    SELECT
      r.id, r.parent_profile_id, r.student_id, r.relationship_type, r.is_verified,
      r.verified_by, r.verified_at, r.created_at, v_target_inst
    FROM jsonb_populate_recordset(null::public.parent_students, v_tables->'parent_students') r
    WHERE EXISTS (SELECT 1 FROM public.students s WHERE s.id = r.student_id AND s.institute_id = v_target_inst)
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'student_batch_history') = 'array' AND jsonb_array_length(v_tables->'student_batch_history') > 0 THEN
    INSERT INTO public.student_batch_history (
      id, institute_id, student_id, from_batch_id, to_batch_id, transfer_date,
      transferred_by, reason, created_at, student_name, student_admission_no,
      from_batch_name, to_batch_name, transferred_by_name
    )
    SELECT
      r.id, v_target_inst, r.student_id, r.from_batch_id, r.to_batch_id, r.transfer_date,
      r.transferred_by, r.reason, r.created_at, r.student_name, r.student_admission_no,
      r.from_batch_name, r.to_batch_name, r.transferred_by_name
    FROM jsonb_populate_recordset(null::public.student_batch_history, v_tables->'student_batch_history') r
    ON CONFLICT DO NOTHING;
  END IF;

  IF jsonb_typeof(v_tables->'student_admission_date_audits') = 'array' AND jsonb_array_length(v_tables->'student_admission_date_audits') > 0 THEN
    INSERT INTO public.student_admission_date_audits
    SELECT * FROM jsonb_populate_recordset(null::public.student_admission_date_audits, (
      SELECT jsonb_agg(elem || jsonb_build_object('institute_id', v_target_inst))
      FROM jsonb_array_elements(v_tables->'student_admission_date_audits') elem
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  PERFORM set_config('institute.skip_auto_audit', 'false', true);

  INSERT INTO public.audit_logs (
    actor_id, action, table_name, institute_id,
    new_state, created_at
  ) VALUES (
    auth.uid(),
    'RESTORE_INSTITUTE_BACKUP',
    'institutes',
    v_target_inst,
    jsonb_build_object('pre_restore_snapshot_id', v_pre_backup_id, 'restored_counts', p_backup_json->'counts'),
    now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Institute backup restored successfully',
    'pre_restore_snapshot_id', v_pre_backup_id,
    'restored_counts', p_backup_json->'counts'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_undo_audit_action(p_audit_id UUID)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions, pg_temp
AS $$
DECLARE
  v_caller_role public.app_role;
  v_caller_inst uuid;
  v_log record;
  v_prev jsonb;
  v_table_name text;
  v_record_id uuid;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner'::app_role, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Unauthorized: Only an institute Owner or Admin can revert actions';
  END IF;

  v_caller_inst := public.current_user_institute_id();
  IF v_caller_inst IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller has no institute association';
  END IF;

  SELECT * INTO v_log FROM public.audit_logs WHERE id = p_audit_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Audit log entry not found');
  END IF;

  IF v_log.institute_id IS DISTINCT FROM v_caller_inst THEN
    RAISE EXCEPTION 'Unauthorized: Audit log entry belongs to another institute';
  END IF;

  IF v_log.is_reverted IS TRUE THEN
    RETURN jsonb_build_object('success', false, 'error', 'This action has already been reverted');
  END IF;

  v_prev := coalesce(v_log.previous_state, v_log.before_data);
  IF v_prev IS NULL OR v_prev = 'null'::jsonb THEN
    RETURN jsonb_build_object('success', false, 'error', 'No previous state available to revert to');
  END IF;

  v_table_name := v_log.table_name;
  v_record_id := v_log.record_id;

  PERFORM set_config('institute.skip_auto_audit', 'true', true);

  IF v_table_name = 'students' THEN
    IF EXISTS (SELECT 1 FROM public.students WHERE id = v_record_id AND institute_id = v_caller_inst) THEN
      UPDATE public.students SET
        status = coalesce(v_prev->>'status', status),
        status_reason = v_prev->>'status_reason',
        status_changed_at = coalesce((v_prev->>'status_changed_at')::timestamptz, now()),
        exit_date = (v_prev->>'exit_date')::date,
        full_name = coalesce(v_prev->>'full_name', full_name),
        class_name = coalesce(v_prev->>'class_name', class_name),
        batch_name = v_prev->>'batch_name',
        batch_id = (v_prev->>'batch_id')::uuid,
        phone = v_prev->>'phone',
        parent_name = v_prev->>'parent_name',
        parent_phone = v_prev->>'parent_phone',
        email = v_prev->>'email',
        roll_no = v_prev->>'roll_no',
        school_name = coalesce(v_prev->>'school_name', school_name),
        school_board = coalesce(v_prev->>'school_board', school_board),
        medium = coalesce(v_prev->>'medium', medium),
        joined_on = coalesce((v_prev->>'joined_on')::date, joined_on),
        father_name = coalesce(v_prev->>'father_name', father_name),
        father_phone = coalesce(v_prev->>'father_phone', father_phone),
        mother_name = coalesce(v_prev->>'mother_name', mother_name),
        mother_phone = coalesce(v_prev->>'mother_phone', mother_phone),
        custom_total_fee = (v_prev->>'custom_total_fee')::numeric,
        concession_amount = coalesce((v_prev->>'concession_amount')::numeric, concession_amount),
        concession_reason = v_prev->>'concession_reason',
        updated_at = now()
      WHERE id = v_record_id AND institute_id = v_caller_inst;
    ELSE
      INSERT INTO public.students
      SELECT * FROM jsonb_populate_record(null::public.students, v_prev || jsonb_build_object('institute_id', v_caller_inst))
      ON CONFLICT (id) DO NOTHING;
    END IF;

  ELSIF v_table_name = 'teachers' THEN
    IF EXISTS (SELECT 1 FROM public.teachers WHERE id = v_record_id AND institute_id = v_caller_inst) THEN
      UPDATE public.teachers SET
        status = coalesce(v_prev->>'status', status),
        status_reason = v_prev->>'status_reason',
        status_changed_at = coalesce((v_prev->>'status_changed_at')::timestamptz, now()),
        relieving_date = (v_prev->>'relieving_date')::date,
        full_name = coalesce(v_prev->>'full_name', full_name),
        subject = coalesce(v_prev->>'subject', subject),
        phone = v_prev->>'phone',
        is_active = coalesce((v_prev->>'is_active')::boolean, is_active)
      WHERE id = v_record_id AND institute_id = v_caller_inst;
    ELSE
      INSERT INTO public.teachers
      SELECT * FROM jsonb_populate_record(null::public.teachers, v_prev || jsonb_build_object('institute_id', v_caller_inst))
      ON CONFLICT (id) DO NOTHING;
    END IF;

  ELSIF v_table_name = 'batches' THEN
    IF EXISTS (SELECT 1 FROM public.batches WHERE id = v_record_id AND institute_id = v_caller_inst) THEN
      UPDATE public.batches SET
        name = coalesce(v_prev->>'name', name),
        course_name = coalesce(v_prev->>'course_name', course_name),
        academic_year = v_prev->>'academic_year',
        is_active = coalesce((v_prev->>'is_active')::boolean, is_active)
      WHERE id = v_record_id AND institute_id = v_caller_inst;
    ELSE
      INSERT INTO public.batches
      SELECT * FROM jsonb_populate_record(null::public.batches, v_prev || jsonb_build_object('institute_id', v_caller_inst))
      ON CONFLICT (id) DO NOTHING;
    END IF;

  ELSIF v_table_name = 'teacher_payrolls' THEN
    IF EXISTS (SELECT 1 FROM public.teacher_payrolls WHERE id = v_record_id AND institute_id = v_caller_inst) THEN
      UPDATE public.teacher_payrolls SET
        status = coalesce(v_prev->>'status', status),
        net_amount = coalesce((v_prev->>'net_amount')::numeric, net_amount),
        paid_at = (v_prev->>'paid_at')::timestamptz
      WHERE id = v_record_id AND institute_id = v_caller_inst;
    ELSE
      INSERT INTO public.teacher_payrolls
      SELECT * FROM jsonb_populate_record(null::public.teacher_payrolls, v_prev || jsonb_build_object('institute_id', v_caller_inst))
      ON CONFLICT (id) DO NOTHING;
    END IF;

  ELSIF v_table_name IN ('institute_incomes', 'institute_expenses') THEN
    EXECUTE format('DELETE FROM public.%I WHERE id = $1 AND institute_id = $2', v_table_name)
    USING v_record_id, v_caller_inst;
    EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_record(null::public.%I, $1) ON CONFLICT (id) DO NOTHING', v_table_name, v_table_name)
    USING (v_prev || jsonb_build_object('institute_id', v_caller_inst));

  ELSIF v_table_name IN ('student_doubts', 'homework', 'attendance_sessions', 'exams', 'fee_structures', 'schools', 'courses', 'classrooms') THEN
    BEGIN
      EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_record(null::public.%I, $1) ON CONFLICT (id) DO NOTHING', v_table_name, v_table_name)
      USING (v_prev || jsonb_build_object('institute_id', v_caller_inst));
    EXCEPTION WHEN OTHERS THEN
      PERFORM set_config('institute.skip_auto_audit', 'false', true);
      RAISE EXCEPTION 'Failed to revert action for table %: %', v_table_name, SQLERRM;
    END;
  ELSE
    PERFORM set_config('institute.skip_auto_audit', 'false', true);
    RETURN jsonb_build_object('success', false, 'error', format('Undo is not supported for table %s', v_table_name));
  END IF;

  PERFORM set_config('institute.skip_auto_audit', 'false', true);

  UPDATE public.audit_logs SET
    is_reverted = true,
    reverted_at = now(),
    reverted_by = auth.uid()
  WHERE id = p_audit_id AND institute_id = v_caller_inst;

  INSERT INTO public.audit_logs (
    actor_id, action, table_name, record_id, institute_id,
    previous_state, new_state, created_at
  ) VALUES (
    auth.uid(),
    'UNDO_' || coalesce(v_log.action, 'ACTION'),
    v_log.table_name,
    v_record_id,
    v_caller_inst,
    coalesce(v_log.new_state, v_log.after_data),
    v_prev,
    now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'reverted_id', p_audit_id,
    'table_name', v_table_name,
    'record_id', v_record_id,
    'message', 'Action successfully undone'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_purge_demo_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions, pg_temp
AS $$
DECLARE
  v_caller_role public.app_role;
  v_caller_inst uuid;
  v_snapshot jsonb;
  v_checksum text;
  v_backup_id uuid;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role != 'owner'::app_role THEN
    RAISE EXCEPTION 'Unauthorized: Only an institute Owner can purge demo data';
  END IF;

  v_caller_inst := public.current_user_institute_id();
  IF v_caller_inst IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller has no institute association';
  END IF;

  v_snapshot := public._internal_export_institute_snapshot(v_caller_inst);
  v_checksum := md5(v_snapshot::text);

  INSERT INTO public.institute_backups (
    institute_id,
    backup_type,
    created_at,
    created_by,
    record_counts,
    snapshot_data,
    checksum,
    notes
  ) VALUES (
    v_caller_inst,
    'pre_purge_snapshot',
    now(),
    auth.uid(),
    v_snapshot->'counts',
    v_snapshot,
    v_checksum,
    'Automatic pre-purge snapshot before clearing demo data'
  ) RETURNING id INTO v_backup_id;

  PERFORM set_config('institute.skip_auto_audit', 'true', true);

  DELETE FROM public.student_admission_date_audits WHERE institute_id = v_caller_inst;
  DELETE FROM public.student_doubts WHERE institute_id = v_caller_inst;
  DELETE FROM public.student_points_ledger WHERE institute_id = v_caller_inst;
  DELETE FROM public.student_badges WHERE institute_id = v_caller_inst;
  DELETE FROM public.student_streaks WHERE institute_id = v_caller_inst;
  DELETE FROM public.student_documents WHERE institute_id = v_caller_inst;
  DELETE FROM public.student_certificates WHERE institute_id = v_caller_inst;
  DELETE FROM public.parent_students WHERE institute_id = v_caller_inst;
  DELETE FROM public.student_batch_history WHERE institute_id = v_caller_inst;
  DELETE FROM public.whatsapp_message_queue WHERE institute_id = v_caller_inst;
  DELETE FROM public.attendance_records WHERE institute_id = v_caller_inst;
  DELETE FROM public.attendance_sessions WHERE institute_id = v_caller_inst;
  DELETE FROM public.teacher_attendance WHERE institute_id = v_caller_inst;
  DELETE FROM public.homework_submissions WHERE institute_id = v_caller_inst;
  DELETE FROM public.homework WHERE institute_id = v_caller_inst;
  DELETE FROM public.exam_marks WHERE institute_id = v_caller_inst;
  DELETE FROM public.exams WHERE institute_id = v_caller_inst;
  DELETE FROM public.class_diaries WHERE institute_id = v_caller_inst;
  DELETE FROM public.class_sessions WHERE institute_id = v_caller_inst;
  DELETE FROM public.timetables WHERE institute_id = v_caller_inst;
  DELETE FROM public.study_materials WHERE institute_id = v_caller_inst;
  DELETE FROM public.announcements WHERE institute_id = v_caller_inst;
  DELETE FROM public.batch_topic_progress WHERE institute_id = v_caller_inst;
  DELETE FROM public.stock_movements WHERE institute_id = v_caller_inst;
  DELETE FROM public.stock_items WHERE institute_id = v_caller_inst;
  DELETE FROM public.admission_enquiries WHERE institute_id = v_caller_inst;
  DELETE FROM public.fee_payments WHERE institute_id = v_caller_inst;
  DELETE FROM public.fee_records WHERE institute_id = v_caller_inst;
  DELETE FROM public.fee_structures WHERE institute_id = v_caller_inst;
  DELETE FROM public.teacher_payrolls WHERE institute_id = v_caller_inst;
  DELETE FROM public.teacher_salary_configs WHERE institute_id = v_caller_inst;
  DELETE FROM public.teacher_batches WHERE institute_id = v_caller_inst;
  DELETE FROM public.institute_expenses WHERE institute_id = v_caller_inst;
  DELETE FROM public.institute_incomes WHERE institute_id = v_caller_inst;
  DELETE FROM public.students WHERE institute_id = v_caller_inst;
  DELETE FROM public.teachers WHERE institute_id = v_caller_inst;
  DELETE FROM public.batches WHERE institute_id = v_caller_inst;

  DELETE FROM auth.users
  WHERE id IN (
    SELECT id FROM public.profiles
    WHERE institute_id = v_caller_inst
      AND role::text NOT IN ('owner', 'admin')
  );

  DELETE FROM public.profiles
  WHERE institute_id = v_caller_inst
    AND role::text NOT IN ('owner', 'admin');

  PERFORM set_config('institute.skip_auto_audit', 'false', true);

  INSERT INTO public.audit_logs (
    actor_id, action, table_name, institute_id,
    new_state, created_at
  ) VALUES (
    auth.uid(),
    'PURGE_DEMO_DATA',
    'institutes',
    v_caller_inst,
    jsonb_build_object('pre_purge_snapshot_id', v_backup_id, 'purged_counts', v_snapshot->'counts'),
    now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Demo data successfully purged. Institute is ready for clean onboarding.',
    'snapshot_id', v_backup_id,
    'purged_counts', v_snapshot->'counts'
  );
END;
$$;

REVOKE ALL ON FUNCTION public._internal_export_institute_snapshot(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_export_institute_backup() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_restore_institute_backup(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_undo_audit_action(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_purge_demo_data() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.admin_export_institute_backup() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_restore_institute_backup(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_undo_audit_action(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_purge_demo_data() TO authenticated;

NOTIFY pgrst, 'reload schema';
