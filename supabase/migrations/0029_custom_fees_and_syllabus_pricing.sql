-- Migration: 0029_custom_fees_and_syllabus_pricing.sql
-- Description: Adds concession fields to fee_records and creates syllabus_packages table

ALTER TABLE public.fee_records 
ADD COLUMN IF NOT EXISTS concession_amount NUMERIC(10,2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS concession_reason TEXT,
ADD COLUMN IF NOT EXISTS syllabus_package_id UUID;

CREATE TABLE IF NOT EXISTS public.syllabus_packages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    course_name TEXT,
    subjects TEXT[] DEFAULT '{}',
    package_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
    description TEXT,
    institute_id UUID,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.syllabus_packages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "syllabus_packages_read_all" ON public.syllabus_packages;
CREATE POLICY "syllabus_packages_read_all" ON public.syllabus_packages
    FOR SELECT TO public
    USING (true);

DROP POLICY IF EXISTS "syllabus_packages_write_staff" ON public.syllabus_packages;
CREATE POLICY "syllabus_packages_write_staff" ON public.syllabus_packages
    FOR ALL TO public
    USING (true)
    WITH CHECK (true);

-- Seed default syllabus packages for Pradeep Classes
INSERT INTO public.syllabus_packages (name, course_name, subjects, package_fee, description)
VALUES
    ('All Subjects Comprehensive (9th/10th)', 'Foundation 10th', ARRAY['Mathematics', 'Science (Phy/Chem/Bio)', 'Social Science', 'English'], 18000, 'Full foundation covering all academic subjects for CBSE/State Board with mock tests'),
    ('Science & Mathematics Double-Major', 'Foundation 9th', ARRAY['Mathematics', 'Physics', 'Chemistry'], 12000, 'Intensive concept building for Mathematics and Science'),
    ('Single Subject Mastery (Maths Only)', 'Foundation 9th', ARRAY['Mathematics'], 6000, 'Specialized mathematics focus with problem-solving batches'),
    ('Navodaya & Sainik Vidyalaya Entrance Package', 'Navodaya & Sainik Entrance', ARRAY['Mental Ability', 'Arithmetic', 'Language Test', 'General Knowledge'], 10000, 'Complete entrance syllabus with weekly OMR mock drills'),
    ('Junior Foundation (Primary & Middle)', 'Primary & Middle Foundation', ARRAY['Maths', 'English', 'Science', 'Hindi'], 8000, 'Comprehensive syllabus package for 1st through 8th class students')
ON CONFLICT DO NOTHING;
