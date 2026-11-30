-- Migration: 0028_teacher_attendance.sql
-- Description: Creates teacher attendance records table for tracking daily staff roll call

CREATE TABLE IF NOT EXISTS public.teacher_attendance_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institute_id UUID REFERENCES public.institutes(id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'half_day', 'on_leave')),
    check_in_time TIME,
    check_out_time TIME,
    remarks TEXT,
    recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT teacher_attendance_date_unique UNIQUE (teacher_id, attendance_date)
);

ALTER TABLE public.teacher_attendance_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow staff view teacher attendance" ON public.teacher_attendance_records;
CREATE POLICY "Allow staff view teacher attendance"
    ON public.teacher_attendance_records FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Allow management edit teacher attendance" ON public.teacher_attendance_records;
CREATE POLICY "Allow management edit teacher attendance"
    ON public.teacher_attendance_records FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
            AND profiles.role IN ('super_admin', 'owner', 'admin', 'accountant')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
            AND profiles.role IN ('super_admin', 'owner', 'admin', 'accountant')
        )
    );
