CREATE TABLE IF NOT EXISTS public.admission_enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id uuid NOT NULL DEFAULT '11111111-2222-3333-4444-555555555555'::uuid,
  student_name text NOT NULL CHECK (char_length(trim(student_name)) BETWEEN 2 AND 120),
  parent_name text,
  phone text NOT NULL CHECK (char_length(trim(phone)) BETWEEN 7 AND 25),
  class_level text,
  preferred_batch text,
  message text,
  source_page text DEFAULT '/',
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'demo_scheduled', 'enrolled', 'closed')),
  follow_up_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admission_enquiries_inst_status_created
  ON public.admission_enquiries (institute_id, status, created_at DESC);

ALTER TABLE public.admission_enquiries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admission_enquiries_public_insert ON public.admission_enquiries;
CREATE POLICY admission_enquiries_public_insert
  ON public.admission_enquiries
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (institute_id = '11111111-2222-3333-4444-555555555555'::uuid);

DROP POLICY IF EXISTS admission_enquiries_admin_all ON public.admission_enquiries;
CREATE POLICY admission_enquiries_admin_all
  ON public.admission_enquiries
  FOR ALL
  TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND public.is_current_user_admin()
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND public.is_current_user_admin()
  );

CREATE OR REPLACE FUNCTION public.get_public_institute_showcase()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inst jsonb;
  v_batches jsonb;
  v_students int;
  v_teachers int;
  v_batch_count int;
BEGIN
  SELECT jsonb_build_object(
    'institute_name', trim(coalesce(institute_name, 'Pradeep Classes')),
    'tagline', coalesce(tagline, 'Excellence in Coaching for entrance exams & Board Preparations'),
    'phone', coalesce(phone, '+91 81261 80408'),
    'email', coalesce(email, 'pradeepclasses.in@gmail.com'),
    'address', coalesce(address, 'Narsi Vihar, Transport Nagar, Sonkh Road, Mathura, Uttar Pradesh'),
    'city', coalesce(city, 'Mathura'),
    'state', coalesce(state, 'Uttar Pradesh'),
    'pincode', coalesce(pincode, '281001'),
    'website', coalesce(website, 'https://pradeepclasses.in'),
    'academic_year', coalesce(academic_year, '2026-2027')
  )
  INTO v_inst
  FROM public.institute_settings
  WHERE institute_id = '11111111-2222-3333-4444-555555555555'::uuid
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
  WHERE b.institute_id = '11111111-2222-3333-4444-555555555555'::uuid
    AND b.is_active = true;

  SELECT count(*)::int INTO v_students
  FROM public.students
  WHERE institute_id = '11111111-2222-3333-4444-555555555555'::uuid
    AND status = 'active';

  SELECT count(*)::int INTO v_teachers
  FROM public.teachers
  WHERE institute_id = '11111111-2222-3333-4444-555555555555'::uuid
    AND is_active = true;

  SELECT count(*)::int INTO v_batch_count
  FROM public.batches
  WHERE institute_id = '11111111-2222-3333-4444-555555555555'::uuid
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
