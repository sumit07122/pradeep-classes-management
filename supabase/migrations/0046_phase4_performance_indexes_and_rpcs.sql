-- ============================================================================
-- Migration 0046: Phase 4 Performance Indexes & Read-Only Aggregate RPCs
-- Purpose:
--   1. Add high-throughput composite indexes for paginated student, fee, payment,
--      attendance, and enquiry queries at scale (thousands of students & ledger rows).
--   2. Provide institute-isolated read-only aggregate RPCs so dashboards and directory
--      headers do not need to scan or download thousands of rows client-side:
--        - public.get_student_directory_summary()
--        - public.get_institute_fee_summary()
--        - public.get_dashboard_attendance_summary(p_start_date, p_end_date, p_batch_ids)
-- ============================================================================

-- 1. Composite Performance Indexes
CREATE INDEX IF NOT EXISTS idx_students_institute_status_admission_no
  ON public.students (institute_id, status, admission_no);

CREATE INDEX IF NOT EXISTS idx_students_institute_status_created_at
  ON public.students (institute_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_fee_records_institute_status_created_at
  ON public.fee_records (institute_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_fee_records_institute_balance_due
  ON public.fee_records (institute_id, balance_due)
  WHERE balance_due > 0;

CREATE INDEX IF NOT EXISTS idx_fee_payments_institute_payment_date_created
  ON public.fee_payments (institute_id, payment_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attendance_sessions_institute_date_batch
  ON public.attendance_sessions (institute_id, session_date DESC, batch_id);

CREATE INDEX IF NOT EXISTS idx_attendance_records_session_status
  ON public.attendance_records (session_id, status);

CREATE INDEX IF NOT EXISTS idx_admission_enquiries_institute_status_created
  ON public.admission_enquiries (institute_id, status, created_at DESC);


-- 2. Student Directory Summary RPC (KPI counts + distinct class/school filter facets)
CREATE OR REPLACE FUNCTION public.get_student_directory_summary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_institute_id UUID := public.current_user_institute_id();
  v_result JSONB;
BEGIN
  IF v_institute_id IS NULL THEN
    RETURN jsonb_build_object(
      'total_count', 0,
      'active_count', 0,
      'inactive_count', 0,
      'graduated_count', 0,
      'dropped_count', 0,
      'missing_phone_count', 0,
      'classes', '[]'::jsonb,
      'schools', '[]'::jsonb
    );
  END IF;

  SELECT jsonb_build_object(
    'total_count', COUNT(*)::int,
    'active_count', COUNT(*) FILTER (WHERE status = 'active')::int,
    'inactive_count', COUNT(*) FILTER (WHERE status IN ('inactive', 'on_hold'))::int,
    'graduated_count', COUNT(*) FILTER (WHERE status IN ('graduated', 'alumni'))::int,
    'dropped_count', COUNT(*) FILTER (WHERE status IN ('dropped', 'dropped_out', 'rusticated', 'archived'))::int,
    'missing_phone_count', COUNT(*) FILTER (
      WHERE COALESCE(NULLIF(BTRIM(phone), ''), NULLIF(BTRIM(parent_phone), '')) IS NULL
    )::int,
    'classes', COALESCE(
      (
        SELECT jsonb_agg(c_name ORDER BY c_name)
        FROM (
          SELECT DISTINCT BTRIM(class_name) AS c_name
          FROM public.students
          WHERE institute_id = v_institute_id
            AND class_name IS NOT NULL
            AND BTRIM(class_name) <> ''
        ) sub_c
      ),
      '[]'::jsonb
    ),
    'schools', COALESCE(
      (
        SELECT jsonb_agg(s_name ORDER BY s_name)
        FROM (
          SELECT DISTINCT BTRIM(school_name) AS s_name
          FROM public.students
          WHERE institute_id = v_institute_id
            AND school_name IS NOT NULL
            AND BTRIM(school_name) <> ''
        ) sub_s
      ),
      '[]'::jsonb
    )
  )
  INTO v_result
  FROM public.students
  WHERE institute_id = v_institute_id;

  RETURN COALESCE(v_result, '{}'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_student_directory_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_directory_summary() TO authenticated;


-- 3. Institute Fee Summary RPC (replaces 5,000-row client-side scan in feesService.getFeeSummary)
CREATE OR REPLACE FUNCTION public.get_institute_fee_summary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_institute_id UUID := public.current_user_institute_id();
  v_result JSONB;
BEGIN
  IF v_institute_id IS NULL THEN
    RETURN jsonb_build_object(
      'total_fee_Assigned', 0,
      'total_collected', 0,
      'pending_dues', 0,
      'overdue_count', 0,
      'paid_count', 0,
      'partial_count', 0,
      'pending_count', 0
    );
  END IF;

  SELECT jsonb_build_object(
    'total_fee_Assigned', COALESCE(SUM(net_amount), 0)::numeric,
    'total_collected', COALESCE(SUM(paid_amount), 0)::numeric,
    'pending_dues', COALESCE(SUM(GREATEST(balance_due, 0)), 0)::numeric,
    'overdue_count', COUNT(*) FILTER (
      WHERE balance_due > 0 AND (status = 'overdue' OR (due_date IS NOT NULL AND due_date < CURRENT_DATE))
    )::int,
    'paid_count', COUNT(*) FILTER (WHERE status = 'paid' OR balance_due <= 0)::int,
    'partial_count', COUNT(*) FILTER (WHERE status = 'partial' AND balance_due > 0)::int,
    'pending_count', COUNT(*) FILTER (WHERE status = 'pending' AND balance_due > 0)::int
  )
  INTO v_result
  FROM public.fee_records
  WHERE institute_id = v_institute_id;

  RETURN COALESCE(v_result, '{}'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_institute_fee_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_institute_fee_summary() TO authenticated;


-- 4. Dashboard Attendance Aggregate RPC (replaces downloading raw attendance_records on Dashboard)
CREATE OR REPLACE FUNCTION public.get_dashboard_attendance_summary(
  p_start_date DATE,
  p_end_date DATE,
  p_batch_ids UUID[] DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_institute_id UUID := public.current_user_institute_id();
  v_present INT := 0;
  v_absent INT := 0;
  v_late INT := 0;
  v_total INT := 0;
BEGIN
  IF v_institute_id IS NULL THEN
    RETURN jsonb_build_object(
      'present', 0,
      'absent', 0,
      'late', 0,
      'total', 0
    );
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE ar.status = 'present')::int,
    COUNT(*) FILTER (WHERE ar.status = 'absent')::int,
    COUNT(*) FILTER (WHERE ar.status = 'late')::int,
    COUNT(*)::int
  INTO v_present, v_absent, v_late, v_total
  FROM public.attendance_sessions s
  JOIN public.attendance_records ar ON ar.session_id = s.id
  WHERE s.institute_id = v_institute_id
    AND (p_start_date IS NULL OR s.session_date >= p_start_date)
    AND (p_end_date IS NULL OR s.session_date <= p_end_date)
    AND (p_batch_ids IS NULL OR s.batch_id = ANY(p_batch_ids));

  RETURN jsonb_build_object(
    'present', COALESCE(v_present, 0),
    'absent', COALESCE(v_absent, 0),
    'late', COALESCE(v_late, 0),
    'total', COALESCE(v_total, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_dashboard_attendance_summary(DATE, DATE, UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_dashboard_attendance_summary(DATE, DATE, UUID[]) TO authenticated;
