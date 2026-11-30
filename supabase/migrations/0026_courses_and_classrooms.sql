-- Migration: 0026_courses_and_classrooms.sql
-- Description: Dynamic courses catalog and standardized coaching classroom support

CREATE TABLE IF NOT EXISTS public.courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institute_id UUID REFERENCES public.institutes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    code TEXT,
    description TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to view courses
DROP POLICY IF EXISTS "Allow authenticated read courses" ON public.courses;
CREATE POLICY "Allow authenticated read courses"
    ON public.courses FOR SELECT
    TO authenticated
    USING (true);

-- Allow admins, owners, and super_admins to manage courses
DROP POLICY IF EXISTS "Allow staff manage courses" ON public.courses;
CREATE POLICY "Allow staff manage courses"
    ON public.courses FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
            AND profiles.role IN ('super_admin', 'owner', 'admin')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
            AND profiles.role IN ('super_admin', 'owner', 'admin')
        )
    );

-- Seed default courses for Pradeep Classes
DO $$
DECLARE
    inst_id UUID;
BEGIN
    SELECT id INTO inst_id FROM public.institutes LIMIT 1;

    IF inst_id IS NOT NULL THEN
        INSERT INTO public.courses (institute_id, name, code, description)
        VALUES
            (inst_id, 'Foundation 9th', 'F9', 'Class 9th comprehensive foundation & board preparation'),
            (inst_id, 'Foundation 10th', 'F10', 'Class 10th board prep & competitive foundation'),
            (inst_id, 'Primary & Middle Foundation', 'PMF', 'Classes KG through 4th foundational skills'),
            (inst_id, 'Navodaya & Sainik Entrance', 'NSE', 'Classes 5th through 8th entrance examination coaching'),
            (inst_id, 'Special Target Batch (JEE/NEET/11th-12th)', 'STB', 'Senior secondary competitive target batch'),
            (inst_id, 'Crash Course', 'CC', 'Intensive revision & mock test series')
        ON CONFLICT DO NOTHING;
    END IF;
END $$;
