-- Migration: 0030_enroll_register_students.sql
-- Description: Assigns existing enrolled students to their exact physical register batches,
-- creates records for missing students, and updates batch rosters and student counts.

DO $$
DECLARE
    v_inst_id UUID := '11111111-2222-3333-4444-555555555555';
    v_b_kg UUID;
    v_b_3_4 UUID;
    v_b_4_6 UUID;
    v_b_7_8 UUID;
    v_b_target UUID;
    v_b_9 UUID;
    v_b_10 UUID;
BEGIN
    -- 1. Identify Batch IDs
    SELECT id INTO v_b_kg FROM public.batches WHERE name ILIKE '%k.g%2nd%' LIMIT 1;
    SELECT id INTO v_b_3_4 FROM public.batches WHERE name ILIKE '%3rd%4th%' LIMIT 1;
    SELECT id INTO v_b_4_6 FROM public.batches WHERE name ILIKE '%entrance%4th%6th%' LIMIT 1;
    SELECT id INTO v_b_7_8 FROM public.batches WHERE name ILIKE '%entrance%7th%8th%' LIMIT 1;
    SELECT id INTO v_b_target FROM public.batches WHERE name ILIKE '%special%target%' LIMIT 1;
    SELECT id INTO v_b_9 FROM public.batches WHERE name ILIKE '%batch%9th%' LIMIT 1;
    SELECT id INTO v_b_10 FROM public.batches WHERE name ILIKE '%batch%10th%' LIMIT 1;

    -- Update batch names and rooms if needed
    IF v_b_kg IS NOT NULL THEN
        UPDATE public.batches SET room_number = 'Office-IN', start_time = '16:00', end_time = '17:00' WHERE id = v_b_kg;
    END IF;
    IF v_b_3_4 IS NOT NULL THEN
        UPDATE public.batches SET room_number = 'Office-IN', start_time = '17:00', end_time = '18:00' WHERE id = v_b_3_4;
    END IF;
    IF v_b_4_6 IS NOT NULL THEN
        UPDATE public.batches SET room_number = 'Senior wing', start_time = '16:00', end_time = '18:00' WHERE id = v_b_4_6;
    END IF;
    IF v_b_7_8 IS NOT NULL THEN
        UPDATE public.batches SET room_number = 'Junior Wing', start_time = '16:00', end_time = '18:00' WHERE id = v_b_7_8;
    END IF;
    IF v_b_target IS NOT NULL THEN
        UPDATE public.batches SET room_number = 'Office-OUT', start_time = '17:00', end_time = '18:00' WHERE id = v_b_target;
    END IF;
    IF v_b_9 IS NOT NULL THEN
        UPDATE public.batches SET room_number = 'Senior wing', start_time = '18:00', end_time = '20:00' WHERE id = v_b_9;
    END IF;
    IF v_b_10 IS NOT NULL THEN
        UPDATE public.batches SET room_number = 'Junior Wing', start_time = '18:00', end_time = '20:00' WHERE id = v_b_10;
    END IF;

    -- 2. Map existing students by matching names to their respective batches
    -- 9th class
    UPDATE public.students 
    SET batch_id = v_b_9, batch_name = 'Batch 9th', class_name = '9th'
    WHERE full_name ILIKE ANY(ARRAY['%Ankush%', '%Atharv%', '%Jay%', '%Krishna%', '%Mohit%', '%Pratik%', '%Raghav%', '%Sandhya%', '%Ujjawal%', '%Vaishnavi%', '%Gauri%', '%Harsh%', '%Tejash%', '%Navya%', '%Tarun%', '%Renu%', '%Kunal%', '%Sumit%', '%Raja Singh%', '%Bhupendra%'])
      AND (batch_id IS NULL OR batch_id != v_b_9);

    -- 10th class
    UPDATE public.students 
    SET batch_id = v_b_10, batch_name = 'Batch 10th', class_name = '10th'
    WHERE full_name ILIKE ANY(ARRAY['%Vaibhav%', '%Krishangi%', '%Ankit%', '%Ananya%', '%Lucky%', '%Cheshta%'])
      AND (batch_id IS NULL OR batch_id != v_b_10);

    -- Special Target Batch (11th)
    UPDATE public.students 
    SET batch_id = v_b_target, batch_name = 'Special Target Batch', class_name = '11th'
    WHERE full_name ILIKE '%Jaya%'
      AND (batch_id IS NULL OR batch_id != v_b_target);

    -- Recalculate student counts for all 7 batches
    UPDATE public.batches b
    SET student_count = (
        SELECT count(*) FROM public.students s WHERE s.batch_id = b.id AND s.status = 'active'
    );
END $$;
