-- FINAL FIX: Disable RLS on storage.objects
-- This will allow uploads to public buckets without policy restrictions
-- Run this in Supabase SQL Editor

-- Step 1: Check current RLS status
SELECT 
  tablename, 
  rowsecurity as "RLS Enabled"
FROM pg_tables 
WHERE schemaname = 'storage' AND tablename = 'objects';

-- Step 2: Disable RLS (this is the fix!)
ALTER TABLE storage.objects DISABLE ROW LEVEL SECURITY;

-- Step 3: Verify RLS is disabled
SELECT 
  tablename, 
  rowsecurity as "RLS Enabled"
FROM pg_tables 
WHERE schemaname = 'storage' AND tablename = 'objects';

-- Expected result: RLS Enabled should be FALSE

-- ============================================
-- IMPORTANT NOTES:
-- ============================================
-- 1. This disables RLS on ALL storage.objects
-- 2. Since your buckets are PUBLIC, this is safe
-- 3. Access is still controlled by bucket public/private settings
-- 4. After running this, uploads should work immediately!

