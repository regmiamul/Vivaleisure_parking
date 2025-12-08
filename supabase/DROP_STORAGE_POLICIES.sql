-- Drop ALL existing storage policies
-- Run this in Supabase SQL Editor
-- This will remove all RLS policies from storage.objects table

-- Drop policies for ticket-images bucket
DROP POLICY IF EXISTS "Allow authenticated uploads to ticket-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated access to ticket-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated updates to ticket-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated deletes from ticket-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon uploads to ticket-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon access to ticket-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon updates to ticket-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon deletes from ticket-images" ON storage.objects;

-- Drop policies for eimbursement-pdfs bucket
DROP POLICY IF EXISTS "Allow authenticated uploads to eimbursement-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated access to eimbursement-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated updates to eimbursement-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated deletes from eimbursement-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon uploads to eimbursement-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon access to eimbursement-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon updates to eimbursement-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon deletes from eimbursement-pdfs" ON storage.objects;

-- Drop policies for reimbursement-excel bucket
DROP POLICY IF EXISTS "Allow authenticated uploads to reimbursement-excel" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated access to reimbursement-excel" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated updates to reimbursement-excel" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated deletes from reimbursement-excel" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon uploads to reimbursement-excel" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon access to reimbursement-excel" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon updates to reimbursement-excel" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon deletes from reimbursement-excel" ON storage.objects;

-- Drop folder-specific policies that might be blocking uploads
DROP POLICY IF EXISTS "Give access to a folder rux27c_0" ON storage.objects;
DROP POLICY IF EXISTS "Give access to a folder rux27c_1" ON storage.objects;
DROP POLICY IF EXISTS "Give access to a folder rux27c_2" ON storage.objects;
DROP POLICY IF EXISTS "Give access to a folder rux27c_3" ON storage.objects;
DROP POLICY IF EXISTS "Give anon users access to JPG images in folder rux27c_0" ON storage.objects;
DROP POLICY IF EXISTS "Give anon users access to JPG images in folder rux27c_1" ON storage.objects;
DROP POLICY IF EXISTS "Give anon users access to JPG images in folder rux27c_2" ON storage.objects;
DROP POLICY IF EXISTS "Give anon users access to JPG images in folder rux27c_3" ON storage.objects;
DROP POLICY IF EXISTS "Give users access to own folder rux27c_0" ON storage.objects;
DROP POLICY IF EXISTS "Give users access to own folder rux27c_1" ON storage.objects;
DROP POLICY IF EXISTS "Give users access to own folder rux27c_2" ON storage.objects;
DROP POLICY IF EXISTS "Give users access to own folder rux27c_3" ON storage.objects;
DROP POLICY IF EXISTS "Give users authenticated access to folder rux27c_0" ON storage.objects;
DROP POLICY IF EXISTS "Give users authenticated access to folder rux27c_1" ON storage.objects;
DROP POLICY IF EXISTS "Give users authenticated access to folder rux27c_2" ON storage.objects;
DROP POLICY IF EXISTS "Give users authenticated access to folder rux27c_3" ON storage.objects;

-- ============================================
-- IMPORTANT: After running this script
-- ============================================
-- 1. Make sure all buckets are PUBLIC (Settings → Public bucket: ON)
-- 2. If buckets are public, no policies are needed - uploads will work
-- 3. Try uploading again - it should work now!

-- After running this, if buckets are public, uploads should work without RLS blocking

