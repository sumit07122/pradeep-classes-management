-- ============================================================================
-- Migration: 0045_student_security_lifecycle_and_indexes.sql
-- Description:
--   1. Hardens lock_student_profile() with strict tenant + role enforcement & rejects base64 payloads.
--   2. Hardens transfer_student_batch() and admin_delete_student() (removes super_admin bypass,
--      protects paid fee_payments from hard-delete, checks documents/certificates/history/audits,
--      returns storage paths for orphan-free cleanup).
--   3. Adds atomic admin_update_student_status() RPC syncing students, profiles.is_active, batch_id, and audit_logs.
--   4. Adds safe transactional admin_merge_duplicate_students() RPC to preserve fees/attendance/docs.
--   5. Fixes sibling shared-phone collision in admin_create_institute_user() and decouples
--      admin_update_user_username() from corrupting students.admission_no.
--   6. Adds active-only get_live_batch_occupancy() RPC so archived/alumni students never consume seats.
--   7. Replaces unscoped student_doubts, homework_submissions, student_batch_history, and student-photos RLS policies.
--   8. Aligns schools.board CHECK constraint, backfills master schools, and adds composite student indexes.
-- SAFETY GUARANTEE: Non-destructive additive migration. Zero DELETE/TRUNCATE/DROP TABLE on application data.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Harden lock_student_profile() (Fixes cross-tenant & non-admin overwrite)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.lock_student_profile(
  p_student_id UUID,
  p_photo_url TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT;
  v_caller_inst UUID;
  v_student RECORD;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthenticated: Must be logged in to update profile';
  END IF;

  SELECT role::text, institute_id
  INTO v_caller_role, v_caller_inst
  FROM public.profiles
  WHERE id = v_caller_id;

  IF v_caller_inst IS NULL OR v_caller_role IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller profile is not linked to an institute';
  END IF;

  SELECT * INTO v_student
  FROM public.students
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found: %', p_student_id;
  END IF;

  IF v_student.institute_id IS DISTINCT FROM v_caller_inst THEN
    RAISE EXCEPTION 'Unauthorized: Cross-tenant student profile modification prohibited';
  END IF;

  IF v_caller_role = 'student' THEN
    IF v_student.profile_id IS DISTINCT FROM v_caller_id THEN
      RAISE EXCEPTION 'Unauthorized: You can only update your own student profile';
    END IF;
    IF v_student.is_profile_locked = true THEN
      RAISE EXCEPTION 'Profile locked: Photo cannot be altered once verified';
    END IF;
  ELSIF v_caller_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Unauthorized: Only institute owner, admin, or the student themselves can lock profile photo';
  END IF;

  IF p_photo_url IS NOT NULL AND p_photo_url ~* '^data:' THEN
    RAISE EXCEPTION 'Invalid photo_url: Inline base64 data URLs are prohibited; upload to student-photos storage instead';
  END IF;

  UPDATE public.students
  SET
    photo_url = COALESCE(NULLIF(trim(p_photo_url), ''), photo_url),
    is_profile_locked = true,
    photo_uploaded_at = now(),
    updated_at = now()
  WHERE id = p_student_id
    AND institute_id = v_caller_inst;

  RETURN jsonb_build_object(
    'success', true,
    'student_id', p_student_id,
    'photo_url', COALESCE(NULLIF(trim(p_photo_url), ''), v_student.photo_url),
    'is_profile_locked', true,
    'locked_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.lock_student_profile(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lock_student_profile(UUID, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Harden transfer_student_batch() (Remove legacy super_admin bypass)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.transfer_student_batch(
  p_student_id uuid,
  p_to_batch_id uuid,
  p_reason text DEFAULT 'Administrative Batch Transfer'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions, pg_temp
AS $$
DECLARE
  v_caller_role app_role;
  v_caller_inst uuid;
  v_student_adm text;
  v_student_name text;
  v_old_batch_id uuid;
  v_student_inst uuid;
  v_student_status text;
  v_inst_active boolean;
  v_target_batch_name text;
  v_history_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthenticated: Must be logged in to execute batch transfers';
  END IF;

  SELECT role, institute_id INTO v_caller_role, v_caller_inst
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin') OR v_caller_inst IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Only an institute Owner or Admin can execute batch transfers';
  END IF;

  SELECT admission_no, full_name, batch_id, institute_id, status
  INTO v_student_adm, v_student_name, v_old_batch_id, v_student_inst, v_student_status
  FROM public.students
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student with ID % does not exist', p_student_id;
  END IF;

  IF v_student_inst IS DISTINCT FROM v_caller_inst THEN
    RAISE EXCEPTION 'Unauthorized: Caller institute does not match student institute';
  END IF;

  IF v_student_status != 'active' THEN
    RAISE EXCEPTION 'Cannot transfer student %: student is currently % (must be active)',
      p_student_id, v_student_status;
  END IF;

  SELECT is_active INTO v_inst_active
  FROM public.institutes
  WHERE id = v_student_inst;

  IF v_inst_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Cannot transfer student: Institute is currently inactive';
  END IF;

  IF v_old_batch_id IS NOT DISTINCT FROM p_to_batch_id THEN
    RAISE EXCEPTION 'Student is already enrolled in the specified batch';
  END IF;

  SELECT name INTO v_target_batch_name
  FROM public.batches
  WHERE id = p_to_batch_id
    AND institute_id = v_student_inst;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target batch % does not exist in the student institute', p_to_batch_id;
  END IF;

  INSERT INTO public.student_batch_history (
    student_id,
    from_batch_id,
    to_batch_id,
    transfer_date,
    reason,
    transferred_by,
    institute_id,
    student_name,
    student_admission_no,
    from_batch_name,
    to_batch_name,
    transferred_by_name
  )
  VALUES (
    p_student_id,
    v_old_batch_id,
    p_to_batch_id,
    now(),
    coalesce(nullif(trim(p_reason), ''), 'Administrative Batch Transfer'),
    auth.uid(),
    v_student_inst,
    v_student_name,
    v_student_adm,
    (SELECT name FROM public.batches WHERE id = v_old_batch_id),
    v_target_batch_name,
    (SELECT full_name FROM public.profiles WHERE id = auth.uid())
  )
  RETURNING id INTO v_history_id;

  UPDATE public.students
  SET batch_id = p_to_batch_id,
      updated_at = now()
  WHERE id = p_student_id
    AND institute_id = v_caller_inst;

  RETURN jsonb_build_object(
    'success', true,
    'student_id', p_student_id,
    'from_batch_id', v_old_batch_id,
    'to_batch_id', p_to_batch_id,
    'to_batch_name', v_target_batch_name,
    'history_id', v_history_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_student_batch(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_student_batch(uuid, uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Harden admin_delete_student() (Tenant-strict, financial-safe, returns storage paths)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_student(
  p_student_id UUID,
  p_force_cascade BOOLEAN DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions, pg_temp
AS $$
DECLARE
  v_caller_role public.app_role;
  v_caller_inst uuid;
  v_student record;
  v_att_count int := 0;
  v_fee_rec_count int := 0;
  v_fee_pay_count int := 0;
  v_exam_count int := 0;
  v_doubt_count int := 0;
  v_hw_sub_count int := 0;
  v_doc_count int := 0;
  v_cert_count int := 0;
  v_hist_count int := 0;
  v_audit_count int := 0;
  v_total_linked int := 0;
  v_prev_state jsonb;
  v_prof_role public.app_role;
  v_doc_paths jsonb := '[]'::jsonb;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Unauthorized: Only Owner or Admin can delete students';
  END IF;

  v_caller_inst := public.current_user_institute_id();
  IF v_caller_inst IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller has no assigned institute';
  END IF;

  SELECT * INTO v_student FROM public.students WHERE id = p_student_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Student not found');
  END IF;

  IF v_student.institute_id IS DISTINCT FROM v_caller_inst THEN
    RAISE EXCEPTION 'Unauthorized: Student belongs to another institute';
  END IF;

  -- Check all linked academic, financial, document & audit records
  SELECT count(*) INTO v_att_count FROM public.attendance_records WHERE student_id = p_student_id;
  SELECT count(*) INTO v_fee_rec_count FROM public.fee_records WHERE student_id = p_student_id;
  SELECT count(*) INTO v_fee_pay_count FROM public.fee_payments WHERE student_id = p_student_id AND COALESCE(is_reversal, false) = false;
  SELECT count(*) INTO v_exam_count FROM public.exam_marks WHERE student_id = p_student_id;
  SELECT count(*) INTO v_doubt_count FROM public.student_doubts WHERE student_id = p_student_id;
  SELECT count(*) INTO v_hw_sub_count FROM public.homework_submissions WHERE student_id = p_student_id;
  SELECT count(*) INTO v_doc_count FROM public.student_documents WHERE student_id = p_student_id;
  SELECT count(*) INTO v_cert_count FROM public.student_certificates WHERE student_id = p_student_id;
  SELECT count(*) INTO v_hist_count FROM public.student_batch_history WHERE student_id = p_student_id;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'student_admission_date_audits'
  ) THEN
    EXECUTE 'SELECT count(*) FROM public.student_admission_date_audits WHERE student_id = $1'
      INTO v_audit_count USING p_student_id;
  END IF;

  v_total_linked := v_att_count + v_fee_rec_count + v_fee_pay_count + v_exam_count
                  + v_doubt_count + v_hw_sub_count + v_doc_count + v_cert_count
                  + v_hist_count + v_audit_count;

  -- Hard accounting safeguard: NEVER hard-delete students who have recorded paid fee receipts
  IF v_fee_pay_count > 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'blocked', true,
      'financial_lock', true,
      'message', format('Permanent deletion blocked: student has %s recorded fee payment receipt(s). Archive the student instead to preserve financial audit history.', v_fee_pay_count),
      'counts', jsonb_build_object(
        'attendance', v_att_count,
        'fee_records', v_fee_rec_count,
        'fee_payments', v_fee_pay_count,
        'exams', v_exam_count,
        'doubts', v_doubt_count,
        'homework_submissions', v_hw_sub_count,
        'documents', v_doc_count,
        'certificates', v_cert_count,
        'batch_history', v_hist_count,
        'admission_audits', v_audit_count,
        'total', v_total_linked
      )
    );
  END IF;

  IF NOT coalesce(p_force_cascade, false) AND v_total_linked > 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'blocked', true,
      'message', 'Cannot delete student with linked records. Archive the student instead or confirm force cascade.',
      'counts', jsonb_build_object(
        'attendance', v_att_count,
        'fee_records', v_fee_rec_count,
        'fee_payments', v_fee_pay_count,
        'exams', v_exam_count,
        'doubts', v_doubt_count,
        'homework_submissions', v_hw_sub_count,
        'documents', v_doc_count,
        'certificates', v_cert_count,
        'batch_history', v_hist_count,
        'admission_audits', v_audit_count,
        'total', v_total_linked
      )
    );
  END IF;

  -- Capture document storage paths so caller can remove files from Supabase Storage
  SELECT COALESCE(jsonb_agg(file_url), '[]'::jsonb)
  INTO v_doc_paths
  FROM public.student_documents
  WHERE student_id = p_student_id
    AND file_url IS NOT NULL
    AND length(trim(file_url)) > 0;

  v_prev_state := to_jsonb(v_student);

  DELETE FROM public.attendance_records WHERE student_id = p_student_id;
  DELETE FROM public.exam_marks WHERE student_id = p_student_id;
  DELETE FROM public.homework_submissions WHERE student_id = p_student_id;
  DELETE FROM public.student_doubts WHERE student_id = p_student_id;
  DELETE FROM public.student_points_ledger WHERE student_id = p_student_id;
  DELETE FROM public.student_badges WHERE student_id = p_student_id;
  DELETE FROM public.student_streaks WHERE student_id = p_student_id;
  DELETE FROM public.fee_records WHERE student_id = p_student_id;
  DELETE FROM public.student_documents WHERE student_id = p_student_id;
  DELETE FROM public.student_certificates WHERE student_id = p_student_id;
  DELETE FROM public.parent_students WHERE student_id = p_student_id;
  DELETE FROM public.student_batch_history WHERE student_id = p_student_id;
  DELETE FROM public.whatsapp_message_queue WHERE student_id = p_student_id;

  IF v_student.profile_id IS NOT NULL THEN
    SELECT role INTO v_prof_role FROM public.profiles WHERE id = v_student.profile_id AND institute_id = v_caller_inst;
    IF v_prof_role IS NOT NULL AND v_prof_role = 'student' THEN
      DELETE FROM public.profiles WHERE id = v_student.profile_id AND institute_id = v_caller_inst;
      DELETE FROM auth.users WHERE id = v_student.profile_id;
    END IF;
  END IF;

  DELETE FROM public.students WHERE id = p_student_id AND institute_id = v_caller_inst;

  INSERT INTO public.audit_logs (
    actor_id, action, table_name, record_id, institute_id,
    previous_state, before_data, created_at
  ) VALUES (
    auth.uid(),
    'DELETE_STUDENT',
    'students',
    p_student_id,
    v_caller_inst,
    v_prev_state,
    v_prev_state,
    now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'deleted_id', p_student_id,
    'storage_paths_to_remove', v_doc_paths,
    'photo_url', v_student.photo_url,
    'message', 'Student and linked records successfully deleted'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_student(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_student(UUID, BOOLEAN) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Atomic Student Status / Archive Transition RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_student_status(
  p_student_id UUID,
  p_status TEXT,
  p_reason TEXT DEFAULT NULL,
  p_exit_date DATE DEFAULT NULL,
  p_unassign_batch BOOLEAN DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_caller_role public.app_role;
  v_caller_inst uuid;
  v_student record;
  v_is_active boolean;
  v_effective_exit date;
  v_new_batch_id uuid;
  v_profile_synced boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthenticated';
  END IF;

  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Unauthorized: Only Owner or Admin can change student lifecycle status';
  END IF;

  v_caller_inst := public.current_user_institute_id();
  IF v_caller_inst IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller has no assigned institute';
  END IF;

  IF p_status IS NULL OR p_status NOT IN ('active', 'on_hold', 'alumni', 'rusticated', 'dropped_out', 'archived') THEN
    RAISE EXCEPTION 'Invalid student status: %', p_status;
  END IF;

  SELECT * INTO v_student
  FROM public.students
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found';
  END IF;

  IF v_student.institute_id IS DISTINCT FROM v_caller_inst THEN
    RAISE EXCEPTION 'Unauthorized: Student belongs to another institute';
  END IF;

  v_is_active := (p_status = 'active');
  v_effective_exit := CASE
    WHEN p_status = 'active' THEN NULL
    WHEN p_exit_date IS NOT NULL THEN p_exit_date
    WHEN p_status IN ('alumni', 'rusticated', 'dropped_out', 'archived') THEN COALESCE(v_student.exit_date, CURRENT_DATE)
    ELSE v_student.exit_date
  END;

  v_new_batch_id := CASE
    WHEN p_status IN ('archived', 'alumni', 'rusticated', 'dropped_out') AND COALESCE(p_unassign_batch, true)
      THEN NULL
    ELSE v_student.batch_id
  END;

  UPDATE public.students
  SET
    status = p_status,
    status_reason = COALESCE(NULLIF(trim(p_reason), ''), status_reason),
    status_changed_at = now(),
    exit_date = v_effective_exit,
    batch_id = v_new_batch_id,
    updated_at = now()
  WHERE id = p_student_id
    AND institute_id = v_caller_inst;

  IF v_student.profile_id IS NOT NULL THEN
    UPDATE public.profiles
    SET is_active = v_is_active,
        updated_at = now()
    WHERE id = v_student.profile_id
      AND institute_id = v_caller_inst
      AND role = 'student';
    v_profile_synced := FOUND;
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, action, table_name, record_id, institute_id,
    before_data, after_data, created_at
  ) VALUES (
    auth.uid(),
    'STUDENT_STATUS_CHANGE',
    'students',
    p_student_id,
    v_caller_inst,
    jsonb_build_object('status', v_student.status, 'batch_id', v_student.batch_id, 'exit_date', v_student.exit_date),
    jsonb_build_object('status', p_status, 'batch_id', v_new_batch_id, 'exit_date', v_effective_exit, 'reason', NULLIF(trim(p_reason), ''), 'profile_synced', v_profile_synced),
    now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'student_id', p_student_id,
    'status', p_status,
    'exit_date', v_effective_exit,
    'batch_id', v_new_batch_id,
    'profile_synced', v_profile_synced
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_student_status(UUID, TEXT, TEXT, DATE, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_student_status(UUID, TEXT, TEXT, DATE, BOOLEAN) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Safe Transactional Duplicate Student Merge RPC (Zero Data Loss)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_merge_duplicate_students(
  p_primary_student_id UUID,
  p_duplicate_student_id UUID,
  p_reason TEXT DEFAULT 'Merged duplicate student record'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_caller_role public.app_role;
  v_caller_inst uuid;
  v_primary record;
  v_dup record;
  v_moved_fees int := 0;
  v_moved_payments int := 0;
  v_moved_att int := 0;
  v_moved_docs int := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthenticated';
  END IF;

  v_caller_role := public.current_user_role();
  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Unauthorized: Only Owner or Admin can merge duplicate student records';
  END IF;

  v_caller_inst := public.current_user_institute_id();
  IF v_caller_inst IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller has no assigned institute';
  END IF;

  IF p_primary_student_id IS NULL OR p_duplicate_student_id IS NULL OR p_primary_student_id = p_duplicate_student_id THEN
    RAISE EXCEPTION 'Primary and duplicate student IDs must be distinct';
  END IF;

  SELECT * INTO v_primary FROM public.students WHERE id = p_primary_student_id AND institute_id = v_caller_inst FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Primary student not found in this institute'; END IF;

  SELECT * INTO v_dup FROM public.students WHERE id = p_duplicate_student_id AND institute_id = v_caller_inst FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Duplicate student not found in this institute'; END IF;

  -- Reassign fees & payments (preserving all financial history)
  UPDATE public.fee_records SET student_id = p_primary_student_id WHERE student_id = p_duplicate_student_id AND institute_id = v_caller_inst;
  GET DIAGNOSTICS v_moved_fees = ROW_COUNT;

  UPDATE public.fee_payments SET student_id = p_primary_student_id WHERE student_id = p_duplicate_student_id AND institute_id = v_caller_inst;
  GET DIAGNOSTICS v_moved_payments = ROW_COUNT;

  -- Reassign attendance records where primary does not already have an entry for the same session
  UPDATE public.attendance_records ar
  SET student_id = p_primary_student_id
  WHERE ar.student_id = p_duplicate_student_id
    AND ar.institute_id = v_caller_inst
    AND NOT EXISTS (
      SELECT 1 FROM public.attendance_records ex
      WHERE ex.session_id = ar.session_id AND ex.student_id = p_primary_student_id
    );
  GET DIAGNOSTICS v_moved_att = ROW_COUNT;

  -- Reassign exam marks where primary does not already have an entry for the same exam
  UPDATE public.exam_marks em
  SET student_id = p_primary_student_id
  WHERE em.student_id = p_duplicate_student_id
    AND em.institute_id = v_caller_inst
    AND NOT EXISTS (
      SELECT 1 FROM public.exam_marks ex
      WHERE ex.exam_id = em.exam_id AND ex.student_id = p_primary_student_id
    );

  -- Reassign homework submissions where primary does not already have one
  UPDATE public.homework_submissions hs
  SET student_id = p_primary_student_id
  WHERE hs.student_id = p_duplicate_student_id
    AND hs.institute_id = v_caller_inst
    AND NOT EXISTS (
      SELECT 1 FROM public.homework_submissions ex
      WHERE ex.homework_id = hs.homework_id AND ex.student_id = p_primary_student_id
    );

  -- Reassign documents, certificates, doubts, batch history, WhatsApp queue
  UPDATE public.student_documents SET student_id = p_primary_student_id WHERE student_id = p_duplicate_student_id AND institute_id = v_caller_inst;
  GET DIAGNOSTICS v_moved_docs = ROW_COUNT;

  UPDATE public.student_certificates SET student_id = p_primary_student_id WHERE student_id = p_duplicate_student_id AND institute_id = v_caller_inst;
  UPDATE public.student_doubts SET student_id = p_primary_student_id WHERE student_id = p_duplicate_student_id AND institute_id = v_caller_inst;
  UPDATE public.student_batch_history SET student_id = p_primary_student_id WHERE student_id = p_duplicate_student_id AND institute_id = v_caller_inst;
  UPDATE public.whatsapp_message_queue SET student_id = p_primary_student_id WHERE student_id = p_duplicate_student_id AND institute_id = v_caller_inst;

  -- Archive the duplicate record and disable its portal login (never hard-delete silently)
  UPDATE public.students
  SET
    status = 'archived',
    batch_id = NULL,
    exit_date = COALESCE(exit_date, CURRENT_DATE),
    status_changed_at = now(),
    status_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Merged duplicate') || ' -> Kept ' || v_primary.admission_no,
    updated_at = now()
  WHERE id = p_duplicate_student_id AND institute_id = v_caller_inst;

  IF v_dup.profile_id IS NOT NULL THEN
    UPDATE public.profiles
    SET is_active = false, updated_at = now()
    WHERE id = v_dup.profile_id AND institute_id = v_caller_inst AND role = 'student';
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, action, table_name, record_id, institute_id,
    before_data, after_data, created_at
  ) VALUES (
    auth.uid(),
    'MERGE_DUPLICATE_STUDENT',
    'students',
    p_primary_student_id,
    v_caller_inst,
    jsonb_build_object('duplicate_id', p_duplicate_student_id, 'duplicate_admission_no', v_dup.admission_no),
    jsonb_build_object('primary_id', p_primary_student_id, 'primary_admission_no', v_primary.admission_no, 'moved_fees', v_moved_fees, 'moved_payments', v_moved_payments, 'moved_attendance', v_moved_att, 'moved_documents', v_moved_docs),
    now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'primary_student_id', p_primary_student_id,
    'archived_duplicate_id', p_duplicate_student_id,
    'moved_fees', v_moved_fees,
    'moved_payments', v_moved_payments,
    'moved_attendance', v_moved_att,
    'moved_documents', v_moved_docs
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_merge_duplicate_students(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_merge_duplicate_students(UUID, UUID, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Fix Sibling Shared-Phone Provisioning & Decouple Username from admission_no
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
  -- Siblings commonly share a parent phone number: only enforce unique auth.users.phone for non-student accounts,
  -- and store student phone on profiles.phone without colliding on auth.users.phone when already taken.
  IF v_phone IS NOT NULL THEN
    IF v_role = 'student' THEN
      IF EXISTS (SELECT 1 FROM auth.users WHERE phone = v_phone) THEN
        v_auth_phone := NULL;
      ELSE
        v_auth_phone := v_phone;
      END IF;
    ELSE
      IF EXISTS (SELECT 1 FROM auth.users WHERE phone = v_phone) THEN
        RAISE EXCEPTION 'User with phone % already exists', v_phone;
      END IF;
      v_auth_phone := v_phone;
    END IF;
  END IF;

  IF p_email IS NULL OR trim(p_email) = '' THEN
    IF p_student_id IS NOT NULL THEN
      SELECT admission_no INTO v_admission_no FROM public.students WHERE id = p_student_id AND institute_id = v_inst_id;
      IF v_admission_no IS NULL THEN RAISE EXCEPTION 'Student not found in this institute'; END IF;
      v_email := regexp_replace(lower(trim(v_admission_no)), '[^a-z0-9_-]', '-', 'g') || '@pradeepclasses.in';
      v_is_synthetic_email := true;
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
    now(), now(), v_auth_phone,
    CASE WHEN v_auth_phone IS NOT NULL THEN now() ELSE NULL END, false, false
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
    SET
      profile_id = v_user_id,
      phone = coalesce(nullif(trim(students.phone), ''), v_phone),
      email = CASE WHEN v_is_synthetic_email THEN students.email ELSE coalesce(nullif(trim(students.email), ''), v_email) END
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
    IF v_target_role = 'teacher' THEN
      v_new_email := regexp_replace(lower(v_cleaned), '[^a-z0-9.]', '.', 'g') || '@faculty.pradeepclasses.in';
    ELSE
      -- Unified student & admin login domain matching admin_create_institute_user
      v_new_email := regexp_replace(lower(v_cleaned), '[^a-z0-9._-]', '-', 'g') || '@pradeepclasses.in';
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

  -- Preserve official students.admission_no intact (do not overwrite admission_no with arbitrary login username)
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

-- ----------------------------------------------------------------------------
-- 7. Active-Only Live Batch Occupancy RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_live_batch_occupancy()
RETURNS TABLE (
  id uuid,
  name text,
  course_name text,
  max_capacity int,
  status text,
  is_active boolean,
  enrolled_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    b.id,
    b.name::text,
    b.course_name::text,
    COALESCE(b.max_capacity, 40)::int AS max_capacity,
    COALESCE(b.status::text, CASE WHEN b.is_active THEN 'active' ELSE 'inactive' END) AS status,
    COALESCE(b.is_active, true) AS is_active,
    COUNT(s.id) FILTER (WHERE s.status = 'active') AS enrolled_count
  FROM public.batches b
  LEFT JOIN public.students s
    ON s.batch_id = b.id
   AND s.institute_id = b.institute_id
  WHERE b.institute_id = public.current_user_institute_id()
    AND (b.is_active = true OR b.status = 'active')
  GROUP BY b.id, b.name, b.course_name, b.max_capacity, b.status, b.is_active
  ORDER BY b.name ASC;
$$;

REVOKE ALL ON FUNCTION public.get_live_batch_occupancy() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_live_batch_occupancy() TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. Replace Unscoped RLS on student_doubts, homework_submissions,
--    student_batch_history, and storage.objects (student-photos)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "student_doubts_staff_all" ON public.student_doubts;
DROP POLICY IF EXISTS "student_doubts_student_read" ON public.student_doubts;
DROP POLICY IF EXISTS "student_doubts_student_insert" ON public.student_doubts;
DROP POLICY IF EXISTS student_doubts_tenant_staff_all ON public.student_doubts;
DROP POLICY IF EXISTS student_doubts_tenant_student_read ON public.student_doubts;
DROP POLICY IF EXISTS student_doubts_tenant_student_insert ON public.student_doubts;

CREATE POLICY student_doubts_tenant_staff_all ON public.student_doubts
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  );

CREATE POLICY student_doubts_tenant_student_read ON public.student_doubts
  FOR SELECT TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND student_id IN (
      SELECT s.id FROM public.students s
      WHERE s.profile_id = auth.uid()
        AND s.institute_id = public.current_user_institute_id()
    )
  );

CREATE POLICY student_doubts_tenant_student_insert ON public.student_doubts
  FOR INSERT TO authenticated
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND student_id IN (
      SELECT s.id FROM public.students s
      WHERE s.profile_id = auth.uid()
        AND s.institute_id = public.current_user_institute_id()
    )
  );

DROP POLICY IF EXISTS "homework_submissions_staff_all" ON public.homework_submissions;
DROP POLICY IF EXISTS "homework_submissions_student_select" ON public.homework_submissions;
DROP POLICY IF EXISTS "homework_submissions_student_insert" ON public.homework_submissions;
DROP POLICY IF EXISTS "homework_submissions_student_update" ON public.homework_submissions;
DROP POLICY IF EXISTS homework_submissions_tenant_staff_all ON public.homework_submissions;
DROP POLICY IF EXISTS homework_submissions_tenant_student_select ON public.homework_submissions;
DROP POLICY IF EXISTS homework_submissions_tenant_student_insert ON public.homework_submissions;
DROP POLICY IF EXISTS homework_submissions_tenant_student_update ON public.homework_submissions;

CREATE POLICY homework_submissions_tenant_staff_all ON public.homework_submissions
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  );

CREATE POLICY homework_submissions_tenant_student_select ON public.homework_submissions
  FOR SELECT TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND student_id IN (
      SELECT s.id FROM public.students s
      WHERE s.profile_id = auth.uid()
        AND s.institute_id = public.current_user_institute_id()
    )
  );

CREATE POLICY homework_submissions_tenant_student_insert ON public.homework_submissions
  FOR INSERT TO authenticated
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND student_id IN (
      SELECT s.id FROM public.students s
      WHERE s.profile_id = auth.uid()
        AND s.institute_id = public.current_user_institute_id()
    )
  );

CREATE POLICY homework_submissions_tenant_student_update ON public.homework_submissions
  FOR UPDATE TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND student_id IN (
      SELECT s.id FROM public.students s
      WHERE s.profile_id = auth.uid()
        AND s.institute_id = public.current_user_institute_id()
    )
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND student_id IN (
      SELECT s.id FROM public.students s
      WHERE s.profile_id = auth.uid()
        AND s.institute_id = public.current_user_institute_id()
    )
  );

-- Drop overlapping legacy policy from 0005 on student_batch_history
DROP POLICY IF EXISTS batch_history_admin_all ON public.student_batch_history;

-- Tenant-scoped student-photos storage policies (with legacy photos/<student_id>_* compatibility)
DROP POLICY IF EXISTS "student_photos_authenticated_insert" ON storage.objects;
DROP POLICY IF EXISTS "student_photos_authenticated_update" ON storage.objects;
DROP POLICY IF EXISTS "student_photos_staff_delete" ON storage.objects;

CREATE POLICY "student_photos_authenticated_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'student-photos'
    AND (
      (
        public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
        AND (
          (storage.foldername(name))[1] = public.current_user_institute_id()::text
          OR (
            (storage.foldername(name))[1] = 'photos'
            AND EXISTS (
              SELECT 1 FROM public.students s
              WHERE s.institute_id = public.current_user_institute_id()
                AND name LIKE 'photos/' || s.id::text || '_%'
            )
          )
        )
      )
      OR (
        public.current_user_role() = 'student'::app_role
        AND EXISTS (
          SELECT 1 FROM public.students s
          WHERE s.profile_id = auth.uid()
            AND s.institute_id = public.current_user_institute_id()
            AND (
              name LIKE s.institute_id::text || '/' || s.id::text || '/%'
              OR name LIKE 'photos/' || s.id::text || '_%'
            )
        )
      )
    )
  );

CREATE POLICY "student_photos_authenticated_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'student-photos'
    AND (
      (
        public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
        AND (
          (storage.foldername(name))[1] = public.current_user_institute_id()::text
          OR (
            (storage.foldername(name))[1] = 'photos'
            AND EXISTS (
              SELECT 1 FROM public.students s
              WHERE s.institute_id = public.current_user_institute_id()
                AND name LIKE 'photos/' || s.id::text || '_%'
            )
          )
        )
      )
      OR (
        public.current_user_role() = 'student'::app_role
        AND EXISTS (
          SELECT 1 FROM public.students s
          WHERE s.profile_id = auth.uid()
            AND s.institute_id = public.current_user_institute_id()
            AND (
              name LIKE s.institute_id::text || '/' || s.id::text || '/%'
              OR name LIKE 'photos/' || s.id::text || '_%'
            )
        )
      )
    )
  )
  WITH CHECK (
    bucket_id = 'student-photos'
    AND (
      (
        public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
        AND (
          (storage.foldername(name))[1] = public.current_user_institute_id()::text
          OR (
            (storage.foldername(name))[1] = 'photos'
            AND EXISTS (
              SELECT 1 FROM public.students s
              WHERE s.institute_id = public.current_user_institute_id()
                AND name LIKE 'photos/' || s.id::text || '_%'
            )
          )
        )
      )
      OR (
        public.current_user_role() = 'student'::app_role
        AND EXISTS (
          SELECT 1 FROM public.students s
          WHERE s.profile_id = auth.uid()
            AND s.institute_id = public.current_user_institute_id()
            AND (
              name LIKE s.institute_id::text || '/' || s.id::text || '/%'
              OR name LIKE 'photos/' || s.id::text || '_%'
            )
        )
      )
    )
  );

CREATE POLICY "student_photos_staff_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'student-photos'
    AND public.current_user_role() IN ('owner'::app_role, 'admin'::app_role)
    AND (
      (storage.foldername(name))[1] = public.current_user_institute_id()::text
      OR (
        (storage.foldername(name))[1] = 'photos'
        AND EXISTS (
          SELECT 1 FROM public.students s
          WHERE s.institute_id = public.current_user_institute_id()
            AND name LIKE 'photos/' || s.id::text || '_%'
        )
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 9. Align schools.board CHECK Constraint & Backfill Distinct Student Schools
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'schools'
  ) THEN
    ALTER TABLE public.schools DROP CONSTRAINT IF EXISTS schools_board_check;
    ALTER TABLE public.schools ADD CONSTRAINT schools_board_check
      CHECK (board IS NULL OR board IN ('CBSE', 'ICSE', 'State Board', 'UP Board', 'IB', 'Navodaya / Sainik', 'Other'));

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'students' AND column_name = 'school_name'
    ) THEN
      INSERT INTO public.schools (institute_id, name, normalized_name, is_verified)
      SELECT DISTINCT
        s.institute_id,
        trim(s.school_name),
        lower(regexp_replace(trim(s.school_name), '[^a-zA-Z0-9]+', ' ', 'g')),
        true
      FROM public.students s
      WHERE s.school_name IS NOT NULL
        AND length(trim(s.school_name)) >= 2
      ON CONFLICT (institute_id, normalized_name) DO NOTHING;
    END IF;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 10. Composite & Search Indexes on public.students
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_students_inst_status_created
  ON public.students (institute_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_students_inst_batch_active
  ON public.students (institute_id, batch_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_students_inst_joined_on
  ON public.students (institute_id, joined_on DESC);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'students' AND column_name = 'school_name'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_students_inst_school_name
      ON public.students (institute_id, school_name);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
