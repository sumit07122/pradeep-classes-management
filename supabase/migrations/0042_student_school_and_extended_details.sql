-- Migration: 0042_student_school_and_extended_details.sql
-- Purpose:
--   1. Add dedicated school_name, school_board, medium, parent_occupation, and previous_percentage
--      columns to public.students for complete admission intake and Student Roster PDF reporting.
--   2. Non-destructively backfill school_name and parent_occupation from legacy notes format
--      (`School: ... | Parent Occ: ...`) for already-enrolled students.

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS school_name text,
  ADD COLUMN IF NOT EXISTS school_board text,
  ADD COLUMN IF NOT EXISTS medium text,
  ADD COLUMN IF NOT EXISTS parent_occupation text,
  ADD COLUMN IF NOT EXISTS previous_percentage text;

CREATE INDEX IF NOT EXISTS idx_students_institute_school_name
  ON public.students (institute_id, school_name)
  WHERE school_name IS NOT NULL;

-- Backfill school_name from legacy notes ("School: <name> | ...")
UPDATE public.students
SET school_name = NULLIF(
  trim(
    regexp_replace(
      substring(notes FROM 'School:\s*([^|]+)'),
      '\s+$',
      ''
    )
  ),
  ''
)
WHERE school_name IS NULL
  AND notes IS NOT NULL
  AND notes ~* 'School:\s*[^|]+'
  AND lower(trim(substring(notes FROM 'School:\s*([^|]+)'))) NOT IN ('n/a', 'na', 'none', '-');

-- Backfill parent_occupation from legacy notes ("Parent Occ: <occ>")
UPDATE public.students
SET parent_occupation = NULLIF(
  trim(
    regexp_replace(
      substring(notes FROM 'Parent Occ:\s*([^|]+)'),
      '\s+$',
      ''
    )
  ),
  ''
)
WHERE parent_occupation IS NULL
  AND notes IS NOT NULL
  AND notes ~* 'Parent Occ:\s*[^|]+'
  AND lower(trim(substring(notes FROM 'Parent Occ:\s*([^|]+)'))) NOT IN ('n/a', 'na', 'none', '-');
