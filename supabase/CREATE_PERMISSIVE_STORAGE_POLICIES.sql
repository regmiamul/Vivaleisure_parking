-- Create Permissive Storage Policies
-- Since we can't disable RLS on storage.objects, we'll create policies that allow everything
-- Run this in Supabase SQL Editor

-- ============================================
-- DROP EXISTING POLICIES FIRST
-- ============================================
-- Drop any existing policies that might be blocking

DROP POLICY IF EXISTS "Allow authenticated uploads to ticket-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated access to ticket-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated updates to ticket-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated deletes from ticket-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon uploads to ticket-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon access to ticket-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon updates to ticket-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon deletes from ticket-images" ON storage.objects;

DROP POLICY IF EXISTS "Allow authenticated uploads to eimbursement-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated access to eimbursement-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated updates to eimbursement-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated deletes from eimbursement-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon uploads to eimbursement-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon access to eimbursement-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon updates to eimbursement-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon deletes from eimbursement-pdfs" ON storage.objects;

DROP POLICY IF EXISTS "Allow authenticated uploads to reimbursement-excel" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated access to reimbursement-excel" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated updates to reimbursement-excel" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated deletes from reimbursement-excel" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon uploads to reimbursement-excel" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon access to reimbursement-excel" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon updates to reimbursement-excel" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon deletes from reimbursement-excel" ON storage.objects;

-- Drop folder-specific policies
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
-- CREATE PERMISSIVE POLICIES (Allow Everything)
-- ============================================
-- These policies allow ALL operations for anon role (which is what we use with custom auth)

-- For ticket-images bucket
CREATE POLICY "Allow all operations on ticket-images"
ON storage.objects FOR ALL
TO anon
USING (bucket_id = 'ticket-images')
WITH CHECK (bucket_id = 'ticket-images');

-- For eimbursement-pdfs bucket
CREATE POLICY "Allow all operations on eimbursement-pdfs"
ON storage.objects FOR ALL
TO anon
USING (bucket_id = 'eimbursement-pdfs')
WITH CHECK (bucket_id = 'eimbursement-pdfs');

-- For reimbursement-excel bucket
CREATE POLICY "Allow all operations on reimbursement-excel"
ON storage.objects FOR ALL
TO anon
USING (bucket_id = 'reimbursement-excel')
WITH CHECK (bucket_id = 'reimbursement-excel');

-- ============================================
-- VERIFY POLICIES WERE CREATED
-- ============================================
SELECT policyname, cmd, roles 
FROM pg_policies 
WHERE schemaname = 'storage' 
  AND tablename = 'objects'
  AND policyname LIKE '%ticket-images%' 
     OR policyname LIKE '%eimbursement-pdfs%' 
     OR policyname LIKE '%reimbursement-excel%'
ORDER BY policyname;

