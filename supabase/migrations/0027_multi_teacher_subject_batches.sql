-- Migration: 0027_multi_teacher_subject_batches.sql
-- Description: Adds custom subject allocation to teacher_batches junction table

ALTER TABLE IF EXISTS public.teacher_batches
ADD COLUMN IF NOT EXISTS subject TEXT;

-- Update existing records if any with the teacher's primary subject
UPDATE public.teacher_batches tb
SET subject = t.subject
FROM public.teachers t
WHERE tb.teacher_id = t.id AND tb.subject IS NULL;
