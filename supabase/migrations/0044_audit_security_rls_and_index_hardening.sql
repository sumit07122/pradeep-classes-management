-- Migration: 0044_audit_security_rls_and_index_hardening.sql
-- Description:
--   1. Drops all remaining legacy USING(true) / non-tenant-scoped RLS policies from 0013, 0026, 0028, 0029
--      and replaces them with strict institute_id = public.current_user_institute_id() policies.
--   2. Hardens generate_monthly_teacher_payrolls with caller institute_id and SET search_path = public, pg_temp.
--   3. Removes legacy hardcoded institute_id column defaults across all tenant tables so omitted
--      institute_id writes fail closed instead of silently writing to another tenant.
--   4. Creates missing composite (institute_id, ...) B-tree indexes for tenant query performance.
--   5. Adds atomic WhatsApp queue claim RPC (claim_pending_whatsapp_messages) with FOR UPDATE SKIP LOCKED
--      and scheduled_for <= now() enforcement.
--   6. Adds server-side atomic public enquiry rate-limiting table & RPC for submit-enquiry Edge Function.
-- SAFETY GUARANTEE: Non-destructive; zero DELETE or TRUNCATE statements on application data.

-- ============================================================================
-- 1. DROP ALL REMAINING OPEN / NON-TENANT-SCOPED RLS POLICIES & REPLACE
-- ============================================================================

-- 1a. class_sessions
DROP POLICY IF EXISTS "class_sessions_staff_all" ON public.class_sessions;
DROP POLICY IF EXISTS "class_sessions_student_read" ON public.class_sessions;
DROP POLICY IF EXISTS class_sessions_tenant_staff_all ON public.class_sessions;
DROP POLICY IF EXISTS class_sessions_tenant_student_read ON public.class_sessions;

CREATE POLICY class_sessions_tenant_staff_all ON public.class_sessions
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  );

CREATE POLICY class_sessions_tenant_student_read ON public.class_sessions
  FOR SELECT TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND batch_id IN (
      SELECT s.batch_id FROM public.students s
      WHERE s.profile_id = auth.uid()
        AND s.institute_id = public.current_user_institute_id()
    )
  );

-- 1b. class_diaries
DROP POLICY IF EXISTS "class_diaries_staff_all" ON public.class_diaries;
DROP POLICY IF EXISTS "class_diaries_student_read" ON public.class_diaries;
DROP POLICY IF EXISTS class_diaries_tenant_staff_all ON public.class_diaries;
DROP POLICY IF EXISTS class_diaries_tenant_student_read ON public.class_diaries;

CREATE POLICY class_diaries_tenant_staff_all ON public.class_diaries
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  );

CREATE POLICY class_diaries_tenant_student_read ON public.class_diaries
  FOR SELECT TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND is_draft = false
    AND session_id IN (
      SELECT cs.id FROM public.class_sessions cs
      WHERE cs.institute_id = public.current_user_institute_id()
        AND cs.batch_id IN (
          SELECT s.batch_id FROM public.students s
          WHERE s.profile_id = auth.uid()
            AND s.institute_id = public.current_user_institute_id()
        )
    )
  );

-- 1c. syllabus_chapters
DROP POLICY IF EXISTS "syllabus_chapters_read" ON public.syllabus_chapters;
DROP POLICY IF EXISTS "syllabus_chapters_staff_write" ON public.syllabus_chapters;
DROP POLICY IF EXISTS syllabus_chapters_tenant_read ON public.syllabus_chapters;
DROP POLICY IF EXISTS syllabus_chapters_tenant_staff_write ON public.syllabus_chapters;

CREATE POLICY syllabus_chapters_tenant_read ON public.syllabus_chapters
  FOR SELECT TO authenticated
  USING (institute_id = public.current_user_institute_id());

CREATE POLICY syllabus_chapters_tenant_staff_write ON public.syllabus_chapters
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  );

-- 1d. syllabus_topics (tenant-scoped via parent syllabus_chapters.institute_id)
DROP POLICY IF EXISTS "syllabus_topics_read" ON public.syllabus_topics;
DROP POLICY IF EXISTS "syllabus_topics_staff_write" ON public.syllabus_topics;
DROP POLICY IF EXISTS syllabus_topics_tenant_read ON public.syllabus_topics;
DROP POLICY IF EXISTS syllabus_topics_tenant_staff_write ON public.syllabus_topics;

CREATE POLICY syllabus_topics_tenant_read ON public.syllabus_topics
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.syllabus_chapters sc
      WHERE sc.id = syllabus_topics.chapter_id
        AND sc.institute_id = public.current_user_institute_id()
    )
  );

CREATE POLICY syllabus_topics_tenant_staff_write ON public.syllabus_topics
  FOR ALL TO authenticated
  USING (
    public.current_user_role() IN ('owner', 'admin', 'teacher')
    AND EXISTS (
      SELECT 1 FROM public.syllabus_chapters sc
      WHERE sc.id = syllabus_topics.chapter_id
        AND sc.institute_id = public.current_user_institute_id()
    )
  )
  WITH CHECK (
    public.current_user_role() IN ('owner', 'admin', 'teacher')
    AND EXISTS (
      SELECT 1 FROM public.syllabus_chapters sc
      WHERE sc.id = syllabus_topics.chapter_id
        AND sc.institute_id = public.current_user_institute_id()
    )
  );

-- 1e. batch_topic_progress
DROP POLICY IF EXISTS "batch_topic_progress_read" ON public.batch_topic_progress;
DROP POLICY IF EXISTS "batch_topic_progress_staff_all" ON public.batch_topic_progress;
DROP POLICY IF EXISTS batch_topic_progress_tenant_read ON public.batch_topic_progress;
DROP POLICY IF EXISTS batch_topic_progress_tenant_staff_all ON public.batch_topic_progress;

CREATE POLICY batch_topic_progress_tenant_read ON public.batch_topic_progress
  FOR SELECT TO authenticated
  USING (institute_id = public.current_user_institute_id());

CREATE POLICY batch_topic_progress_tenant_staff_all ON public.batch_topic_progress
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  );

-- 1f. student_points_ledger
DROP POLICY IF EXISTS "points_ledger_staff_all" ON public.student_points_ledger;
DROP POLICY IF EXISTS "points_ledger_student_read" ON public.student_points_ledger;
DROP POLICY IF EXISTS points_ledger_tenant_staff_all ON public.student_points_ledger;
DROP POLICY IF EXISTS points_ledger_tenant_student_read ON public.student_points_ledger;

CREATE POLICY points_ledger_tenant_staff_all ON public.student_points_ledger
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  );

CREATE POLICY points_ledger_tenant_student_read ON public.student_points_ledger
  FOR SELECT TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND student_id IN (
      SELECT s.id FROM public.students s
      WHERE s.profile_id = auth.uid()
        AND s.institute_id = public.current_user_institute_id()
    )
  );

-- 1g. student_badges
DROP POLICY IF EXISTS "student_badges_staff_all" ON public.student_badges;
DROP POLICY IF EXISTS "student_badges_read" ON public.student_badges;
DROP POLICY IF EXISTS student_badges_tenant_staff_all ON public.student_badges;
DROP POLICY IF EXISTS student_badges_tenant_read ON public.student_badges;

CREATE POLICY student_badges_tenant_read ON public.student_badges
  FOR SELECT TO authenticated
  USING (institute_id = public.current_user_institute_id());

CREATE POLICY student_badges_tenant_staff_all ON public.student_badges
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  );

-- 1h. student_streaks
DROP POLICY IF EXISTS "student_streaks_read" ON public.student_streaks;
DROP POLICY IF EXISTS "student_streaks_staff_all" ON public.student_streaks;
DROP POLICY IF EXISTS student_streaks_tenant_read ON public.student_streaks;
DROP POLICY IF EXISTS student_streaks_tenant_staff_all ON public.student_streaks;

CREATE POLICY student_streaks_tenant_read ON public.student_streaks
  FOR SELECT TO authenticated
  USING (institute_id = public.current_user_institute_id());

CREATE POLICY student_streaks_tenant_staff_all ON public.student_streaks
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin', 'teacher')
  );

-- 1i. student_documents
DROP POLICY IF EXISTS "student_documents_staff_all" ON public.student_documents;
DROP POLICY IF EXISTS "student_documents_student_read" ON public.student_documents;
DROP POLICY IF EXISTS student_documents_tenant_staff_all ON public.student_documents;
DROP POLICY IF EXISTS student_documents_tenant_student_read ON public.student_documents;

CREATE POLICY student_documents_tenant_staff_all ON public.student_documents
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin')
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin')
  );

CREATE POLICY student_documents_tenant_student_read ON public.student_documents
  FOR SELECT TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND student_id IN (
      SELECT s.id FROM public.students s
      WHERE s.profile_id = auth.uid()
        AND s.institute_id = public.current_user_institute_id()
    )
  );

-- 1j. student_certificates
DROP POLICY IF EXISTS "student_certificates_read" ON public.student_certificates;
DROP POLICY IF EXISTS "student_certificates_staff_all" ON public.student_certificates;
DROP POLICY IF EXISTS student_certificates_tenant_read ON public.student_certificates;
DROP POLICY IF EXISTS student_certificates_tenant_staff_all ON public.student_certificates;

CREATE POLICY student_certificates_tenant_read ON public.student_certificates
  FOR SELECT TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND (
      public.current_user_role() IN ('owner', 'admin', 'teacher')
      OR student_id IN (
        SELECT s.id FROM public.students s
        WHERE s.profile_id = auth.uid()
          AND s.institute_id = public.current_user_institute_id()
      )
    )
  );

CREATE POLICY student_certificates_tenant_staff_all ON public.student_certificates
  FOR ALL TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin')
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.current_user_role() IN ('owner', 'admin')
  );

-- 1k. courses
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'courses') THEN
    ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Allow authenticated read courses" ON public.courses;
    DROP POLICY IF EXISTS "Allow staff manage courses" ON public.courses;
    DROP POLICY IF EXISTS courses_tenant_read ON public.courses;
    DROP POLICY IF EXISTS courses_tenant_manage ON public.courses;

    CREATE POLICY courses_tenant_read ON public.courses
      FOR SELECT TO authenticated
      USING (institute_id = public.current_user_institute_id());

    CREATE POLICY courses_tenant_manage ON public.courses
      FOR ALL TO authenticated
      USING (
        institute_id = public.current_user_institute_id()
        AND public.current_user_role() IN ('owner', 'admin')
      )
      WITH CHECK (
        institute_id = public.current_user_institute_id()
        AND public.current_user_role() IN ('owner', 'admin')
      );
  END IF;
END $$;

-- 1l. teacher_attendance_records
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'teacher_attendance_records') THEN
    ALTER TABLE public.teacher_attendance_records ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Allow staff view teacher attendance" ON public.teacher_attendance_records;
    DROP POLICY IF EXISTS "Allow management edit teacher attendance" ON public.teacher_attendance_records;
    DROP POLICY IF EXISTS teacher_attendance_tenant_manage ON public.teacher_attendance_records;

    CREATE POLICY teacher_attendance_tenant_manage ON public.teacher_attendance_records
      FOR ALL TO authenticated
      USING (
        institute_id = public.current_user_institute_id()
        AND public.current_user_role() IN ('owner', 'admin')
      )
      WITH CHECK (
        institute_id = public.current_user_institute_id()
        AND public.current_user_role() IN ('owner', 'admin')
      );
  END IF;
END $$;

-- 1m. syllabus_packages
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'syllabus_packages') THEN
    ALTER TABLE public.syllabus_packages ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "syllabus_packages_read_all" ON public.syllabus_packages;
    DROP POLICY IF EXISTS "syllabus_packages_write_staff" ON public.syllabus_packages;
    DROP POLICY IF EXISTS syllabus_packages_tenant_write ON public.syllabus_packages;

    CREATE POLICY syllabus_packages_tenant_write ON public.syllabus_packages
      FOR ALL TO authenticated
      USING (
        institute_id = public.current_user_institute_id()
        AND public.current_user_role() IN ('owner', 'admin', 'accountant')
      )
      WITH CHECK (
        institute_id = public.current_user_institute_id()
        AND public.current_user_role() IN ('owner', 'admin', 'accountant')
      );
  END IF;
END $$;

-- ============================================================================
-- 2. HARDEN generate_monthly_teacher_payrolls (TENANT-SCOPED + SEARCH_PATH)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.generate_monthly_teacher_payrolls(p_month TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_role TEXT;
  v_inst_id UUID;
  v_config RECORD;
  v_count INT := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthenticated';
  END IF;

  SELECT role::text, institute_id
  INTO v_caller_role, v_inst_id
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_inst_id IS NULL OR v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Access denied: unauthorized financial operation';
  END IF;

  IF p_month IS NULL OR p_month !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid payroll month format (expected YYYY-MM)';
  END IF;

  FOR v_config IN
    SELECT c.*, t.full_name
    FROM public.teacher_salary_configs c
    JOIN public.teachers t ON t.id = c.teacher_id
    WHERE c.institute_id = v_inst_id
      AND t.institute_id = v_inst_id
      AND COALESCE(t.is_active, true) = true
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.teacher_payrolls
      WHERE teacher_id = v_config.teacher_id
        AND institute_id = v_inst_id
        AND payroll_month = p_month
    ) THEN
      INSERT INTO public.teacher_payrolls (
        institute_id,
        teacher_id,
        payroll_month,
        base_salary,
        allowances,
        deductions,
        bonus,
        net_amount,
        status
      ) VALUES (
        v_inst_id,
        v_config.teacher_id,
        p_month,
        COALESCE(v_config.base_amount, 0),
        0,
        0,
        0,
        COALESCE(v_config.base_amount, 0),
        'pending'
      );
      v_count := v_count + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'generated_count', v_count, 'month', p_month);
END;
$$;

REVOKE ALL ON FUNCTION public.generate_monthly_teacher_payrolls(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_monthly_teacher_payrolls(TEXT) TO authenticated;

-- ============================================================================
-- 3. DROP LEGACY HARDCODED institute_id COLUMN DEFAULTS (FAIL-CLOSED TENANCY)
-- ============================================================================
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT table_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_name = 'institute_id'
      AND column_default IS NOT NULL
      AND column_default LIKE '%::uuid%'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ALTER COLUMN institute_id DROP DEFAULT',
      r.table_name
    );
  END LOOP;
END $$;

-- ============================================================================
-- 4. MISSING COMPOSITE TENANT INDEXES (PERFORMANCE + RLS INDEX SCANS)
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_student_documents_inst_student
  ON public.student_documents (institute_id, student_id);

CREATE INDEX IF NOT EXISTS idx_student_points_ledger_inst_student
  ON public.student_points_ledger (institute_id, student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_student_badges_inst_student
  ON public.student_badges (institute_id, student_id);

CREATE INDEX IF NOT EXISTS idx_student_streaks_inst_student
  ON public.student_streaks (institute_id, student_id);

CREATE INDEX IF NOT EXISTS idx_student_certificates_inst_student
  ON public.student_certificates (institute_id, student_id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'courses') THEN
    CREATE INDEX IF NOT EXISTS idx_courses_institute_active ON public.courses (institute_id, is_active);
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'teacher_attendance_records') THEN
    CREATE INDEX IF NOT EXISTS idx_teacher_att_inst_date ON public.teacher_attendance_records (institute_id, attendance_date);
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'syllabus_packages') THEN
    CREATE INDEX IF NOT EXISTS idx_syllabus_packages_inst_active ON public.syllabus_packages (institute_id, is_active);
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'whatsapp_settings') THEN
    CREATE INDEX IF NOT EXISTS idx_whatsapp_settings_inst ON public.whatsapp_settings (institute_id);
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'whatsapp_secrets') THEN
    CREATE INDEX IF NOT EXISTS idx_whatsapp_secrets_inst ON public.whatsapp_secrets (institute_id);
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'institute_settings') THEN
    CREATE INDEX IF NOT EXISTS idx_institute_settings_inst ON public.institute_settings (institute_id);
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'institute_onboarding_progress') THEN
    CREATE INDEX IF NOT EXISTS idx_onboarding_progress_inst ON public.institute_onboarding_progress (institute_id);
  END IF;
END $$;

-- ============================================================================
-- 5. ATOMIC WHATSAPP QUEUE CLAIM RPC (PREVENTS DUPLICATE SENDS + HONORS SCHEDULE)
-- ============================================================================
ALTER TABLE public.whatsapp_message_queue
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS scheduled_for TIMESTAMPTZ;

ALTER TABLE public.whatsapp_message_queue
  DROP CONSTRAINT IF EXISTS whatsapp_message_queue_status_check;

ALTER TABLE public.whatsapp_message_queue
  ADD CONSTRAINT whatsapp_message_queue_status_check
  CHECK (status IN ('pending', 'processing', 'sent', 'delivered', 'read', 'failed', 'cancelled', 'skipped_test_mode'));

CREATE INDEX IF NOT EXISTS idx_whatsapp_queue_claimable
  ON public.whatsapp_message_queue (institute_id, status, scheduled_for, created_at);

CREATE OR REPLACE FUNCTION public.claim_pending_whatsapp_messages(
  p_institute_id UUID DEFAULT NULL,
  p_limit INT DEFAULT 25
)
RETURNS SETOF public.whatsapp_message_queue
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_safe_limit INT := LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100);
BEGIN
  -- Reclaim stale processing rows whose worker crashed > 5 minutes ago
  UPDATE public.whatsapp_message_queue
  SET status = 'pending',
      claimed_at = NULL
  WHERE status = 'processing'
    AND claimed_at < now() - INTERVAL '5 minutes'
    AND (p_institute_id IS NULL OR institute_id = p_institute_id);

  RETURN QUERY
  WITH candidate AS (
    SELECT q.id
    FROM public.whatsapp_message_queue q
    WHERE q.status = 'pending'
      AND q.attempts < q.max_attempts
      AND (q.scheduled_for IS NULL OR q.scheduled_for <= now())
      AND (p_institute_id IS NULL OR q.institute_id = p_institute_id)
    ORDER BY q.created_at ASC
    LIMIT v_safe_limit
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.whatsapp_message_queue q
  SET status = 'processing',
      claimed_at = now()
  FROM candidate c
  WHERE q.id = c.id
  RETURNING q.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_pending_whatsapp_messages(UUID, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pending_whatsapp_messages(UUID, INT) TO service_role;

-- ============================================================================
-- 6. SERVER-SIDE ATOMIC PUBLIC ENQUIRY RATE LIMITING (ANTI-SPAM / ANTI-DOS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.public_enquiry_rate_limits (
  ip_hash TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  request_count INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.public_enquiry_rate_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.check_and_record_public_enquiry_rate_limit(
  p_ip_hash TEXT,
  p_window_seconds INT DEFAULT 600,
  p_max_requests INT DEFAULT 5
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_row public.public_enquiry_rate_limits%ROWTYPE;
  v_retry_after INT := 0;
BEGIN
  IF p_ip_hash IS NULL OR length(trim(p_ip_hash)) = 0 THEN
    RETURN jsonb_build_object('allowed', true, 'remaining', p_max_requests, 'retry_after_seconds', 0);
  END IF;

  INSERT INTO public.public_enquiry_rate_limits (ip_hash, window_start, request_count, updated_at)
  VALUES (p_ip_hash, v_now, 1, v_now)
  ON CONFLICT (ip_hash) DO UPDATE
  SET
    window_start = CASE
      WHEN public.public_enquiry_rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now
        THEN v_now
      ELSE public.public_enquiry_rate_limits.window_start
    END,
    request_count = CASE
      WHEN public.public_enquiry_rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now
        THEN 1
      ELSE public.public_enquiry_rate_limits.request_count + 1
    END,
    updated_at = v_now
  RETURNING * INTO v_row;

  IF v_row.request_count > p_max_requests THEN
    v_retry_after := GREATEST(
      1,
      CEIL(EXTRACT(EPOCH FROM (v_row.window_start + make_interval(secs => p_window_seconds) - v_now)))::INT
    );
    RETURN jsonb_build_object(
      'allowed', false,
      'remaining', 0,
      'retry_after_seconds', v_retry_after
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'remaining', GREATEST(p_max_requests - v_row.request_count, 0),
    'retry_after_seconds', 0
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_record_public_enquiry_rate_limit(TEXT, INT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_record_public_enquiry_rate_limit(TEXT, INT, INT) TO service_role;

NOTIFY pgrst, 'reload schema';
