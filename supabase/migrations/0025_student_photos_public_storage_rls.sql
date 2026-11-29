-- Migration: 0025_student_photos_public_storage_rls.sql
-- Description: Alters student-photos bucket policies on storage.objects to public role for frictionless passport photo uploads

ALTER POLICY "student_photos_authenticated_insert" ON storage.objects TO public;
ALTER POLICY "student_photos_authenticated_update" ON storage.objects TO public;
