-- 0035: Production Security Hardening (RLS, Storage, Function Auth, search_path, & Enquiry Rate Limiting)

-- 1. Lock whatsapp_message_queue away from anonymous access
ALTER POLICY whatsapp_queue_automation_select ON public.whatsapp_message_queue
  TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND (public.is_staff() OR public.is_current_user_admin() OR public.current_user_role() = 'accountant')
  );

ALTER POLICY whatsapp_queue_automation_insert ON public.whatsapp_message_queue
  TO authenticated
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND (public.is_staff() OR public.is_current_user_admin() OR public.current_user_role() = 'accountant')
  );

-- 2. Lock student-photos storage bucket writes to authenticated owner/admin or student's own photo prefix
ALTER POLICY student_photos_authenticated_insert ON storage.objects
  TO authenticated
  WITH CHECK (
    bucket_id = 'student-photos'
    AND (
      public.is_current_user_admin()
      OR name LIKE 'photos/' || coalesce((SELECT id::text FROM public.students WHERE profile_id = auth.uid() LIMIT 1), '00000000-none') || '_%'
    )
  );

ALTER POLICY student_photos_authenticated_update ON storage.objects
  TO authenticated
  USING (
    bucket_id = 'student-photos'
    AND (
      public.is_current_user_admin()
      OR name LIKE 'photos/' || coalesce((SELECT id::text FROM public.students WHERE profile_id = auth.uid() LIMIT 1), '00000000-none') || '_%'
    )
  )
  WITH CHECK (
    bucket_id = 'student-photos'
    AND (
      public.is_current_user_admin()
      OR name LIKE 'photos/' || coalesce((SELECT id::text FROM public.students WHERE profile_id = auth.uid() LIMIT 1), '00000000-none') || '_%'
    )
  );

-- 3. Scope broad authenticated read policies strictly to user's institute/record
ALTER POLICY batch_topic_progress_read ON public.batch_topic_progress
  TO authenticated
  USING (institute_id = public.current_user_institute_id());

ALTER POLICY syllabus_chapters_read ON public.syllabus_chapters
  TO authenticated
  USING (institute_id = public.current_user_institute_id());

ALTER POLICY syllabus_topics_read ON public.syllabus_topics
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.syllabus_chapters sc
      WHERE sc.id = syllabus_topics.chapter_id
        AND sc.institute_id = public.current_user_institute_id()
    )
  );

ALTER POLICY student_badges_read ON public.student_badges
  TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND (public.is_staff() OR public.is_current_user_admin() OR public.is_student_owner_of_record(student_id))
  );

ALTER POLICY student_certificates_read ON public.student_certificates
  TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND (public.is_staff() OR public.is_current_user_admin() OR public.is_student_owner_of_record(student_id))
  );

ALTER POLICY student_streaks_read ON public.student_streaks
  TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND (public.is_staff() OR public.is_current_user_admin() OR public.is_student_owner_of_record(student_id))
  );

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='error_logs' AND policyname='error_logs_admin_all') THEN
    CREATE POLICY error_logs_admin_all
      ON public.error_logs FOR ALL TO authenticated
      USING (public.is_current_user_admin())
      WITH CHECK (public.is_current_user_admin());
  END IF;
END $$;

-- 4. Enforce authorization inside unguarded SECURITY DEFINER RPCs
CREATE OR REPLACE FUNCTION public.delete_announcement(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_inst uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only institute admins or owners can delete announcements';
  END IF;
  v_inst := public.current_user_institute_id();
  DELETE FROM public.announcements
  WHERE id = p_id
    AND (v_inst IS NULL OR institute_id = v_inst);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.enqueue_whatsapp_automation_messages(p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_inserted_ids uuid[];
  v_count integer := 0;
  v_inst uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT (
    public.is_staff()
    OR public.is_current_user_admin()
    OR public.current_user_role() = 'accountant'
  ) THEN
    RAISE EXCEPTION 'Unauthorized: Staff or admin access required to enqueue dispatches';
  END IF;

  v_inst := public.current_user_institute_id();
  IF v_inst IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Missing institute scope';
  END IF;

  IF p_rows IS NULL OR jsonb_array_length(p_rows) = 0 THEN
    RETURN jsonb_build_object('success', true, 'count', 0, 'ids', '[]'::jsonb);
  END IF;

  IF jsonb_array_length(p_rows) > 250 THEN
    RAISE EXCEPTION 'Batch limit exceeded: Maximum 250 queued messages per request';
  END IF;

  WITH inserted AS (
    INSERT INTO public.whatsapp_message_queue (
      institute_id, student_id, recipient_phone, recipient_name, event_type,
      template_name, message_body, parameters, status, scheduled_for,
      attempts, max_attempts, error_message
    )
    SELECT
      v_inst,
      CASE WHEN (r->>'student_id') IS NOT NULL AND (r->>'student_id') ~ '^[0-9a-fA-F-]{36}$'
           THEN (r->>'student_id')::uuid ELSE NULL END,
      r->>'recipient_phone',
      COALESCE(r->>'recipient_name', 'Student / Parent'),
      r->>'event_type',
      COALESCE(r->>'template_name', 'general_notice'),
      r->>'message_body',
      COALESCE(r->'parameters', '{}'::jsonb),
      COALESCE(r->>'status', 'pending'),
      COALESCE((r->>'scheduled_for')::timestamptz, now()),
      COALESCE((r->>'attempts')::integer, 0),
      COALESCE((r->>'max_attempts')::integer, 3),
      r->>'error_message'
    FROM jsonb_array_elements(p_rows) AS r
    RETURNING id
  )
  SELECT array_agg(id), count(*) INTO v_inserted_ids, v_count FROM inserted;

  RETURN jsonb_build_object(
    'success', true,
    'count', v_count,
    'ids', to_jsonb(COALESCE(v_inserted_ids, ARRAY[]::uuid[]))
  );
END;
$$;

-- 5. Server-side rate limiting trigger on public admission_enquiries
CREATE OR REPLACE FUNCTION public.fn_rate_limit_admission_enquiries()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_phone_recent int;
  v_global_recent int;
BEGIN
  SELECT count(*)::int INTO v_phone_recent
  FROM public.admission_enquiries
  WHERE phone = NEW.phone
    AND created_at > now() - interval '1 hour';

  IF v_phone_recent >= 3 THEN
    RAISE EXCEPTION 'Too many enquiries submitted from this phone number. Please wait before submitting again.';
  END IF;

  SELECT count(*)::int INTO v_global_recent
  FROM public.admission_enquiries
  WHERE created_at > now() - interval '5 minutes';

  IF v_global_recent >= 20 THEN
    RAISE EXCEPTION 'Enquiry desk is temporarily busy. Please try again in a few minutes or call +91 81261 80408.';
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_rate_limit_admission_enquiries') THEN
    CREATE TRIGGER trg_rate_limit_admission_enquiries
      BEFORE INSERT ON public.admission_enquiries
      FOR EACH ROW
      EXECUTE FUNCTION public.fn_rate_limit_admission_enquiries();
  END IF;
END $$;

-- 6. Fix mutable search_path on functions and restrict anon EXECUTE on privileged RPCs
ALTER FUNCTION public.fn_sync_announcements_columns() SET search_path = 'public';
ALTER FUNCTION public.fn_sync_institute_settings() SET search_path = 'public';
ALTER FUNCTION public.admin_set_user_role(uuid, public.app_role, uuid) SET search_path = 'public';
ALTER FUNCTION public.is_staff() SET search_path = 'public';
ALTER FUNCTION public.generate_fee_receipt_no() SET search_path = 'public';
ALTER FUNCTION public.fn_prevent_payment_ledger_tampering() SET search_path = 'public';
ALTER FUNCTION public.fn_check_timetable_conflicts() SET search_path = 'public';
ALTER FUNCTION public.fn_sync_batch_status() SET search_path = 'public';
ALTER FUNCTION public.is_current_user_admin() SET search_path = 'public';
ALTER FUNCTION public.generate_monthly_teacher_payrolls(text) SET search_path = 'public';

REVOKE EXECUTE ON FUNCTION public.admin_create_institute_user(text, text, text, text, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_institute_user(text, text, text, text, uuid, uuid, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_delete_institute_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_institute_user(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_list_institute_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_institute_users() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_reset_user_password(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_user_password(uuid, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_set_user_role(uuid, public.app_role, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(uuid, public.app_role, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_toggle_user_status(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_toggle_user_status(uuid, boolean) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_update_user_username(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_user_username(uuid, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_announcement(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_announcement(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.enqueue_whatsapp_automation_messages(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_whatsapp_automation_messages(jsonb) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.generate_monthly_teacher_payrolls(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_monthly_teacher_payrolls(text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_institute_financial_dashboard(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_institute_financial_dashboard(date, date) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.lock_student_profile(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lock_student_profile(uuid, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.queue_attendance_whatsapp_notification(uuid, uuid, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.queue_attendance_whatsapp_notification(uuid, uuid, text, date, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.record_teacher_payroll_payment(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_teacher_payroll_payment(uuid, text, text, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.update_own_student_profile(text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_own_student_profile(text, date) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.bootstrap_initial_owner(text) FROM PUBLIC, anon, authenticated;
