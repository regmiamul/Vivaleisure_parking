-- Fix Storage Policies for Custom Authentication
-- Run this in Supabase SQL Editor

-- ============================================
-- DISABLE RLS ON STORAGE BUCKETS
-- ============================================
-- Since we use custom auth, we'll handle security in application code
-- Storage RLS needs to be disabled or policies need to allow all

-- Note: Storage policies are managed via Supabase Dashboard or Storage API
-- Go to Storage → [Bucket Name] → Policies

-- ============================================
-- ALTERNATIVE: Set Policies via Dashboard
-- ============================================
-- For each bucket (ticket-images, eimbursement-pdfs, reimbursement-excel):
-- 
-- 1. Go to Storage → [Bucket Name] → Policies
-- 2. Delete existing policies
-- 3. Create new policy:
--    - Policy Name: "Allow authenticated uploads"
--    - Allowed operation: INSERT, SELECT, UPDATE, DELETE
--    - Target roles: authenticated
--    - USING expression: true
--    - WITH CHECK expression: true
--
-- OR simply disable RLS:
-- 1. Go to Storage → [Bucket Name] → Settings
-- 2. Toggle "Public bucket" ON (if you want public access)
--    OR keep it private but disable RLS policies

-- ============================================
-- QUICK FIX: Make Buckets Public (Temporary)
-- ============================================
-- For development/testing:
-- 1. Go to Storage → [Bucket Name] → Settings
-- 2. Toggle "Public bucket" ON
-- 3. This bypasses RLS for now
-- 4. Later, implement proper storage policies

-- ============================================
-- PROPER FIX: Update Storage Policies
-- ============================================
-- Since we can't use auth.uid() with custom auth,
-- we need to either:
-- 1. Disable RLS on storage (not recommended for production)
-- 2. Use service role key for storage operations (server-side only)
-- 3. Make buckets public (for development)
-- 4. Implement custom storage access control in app code

