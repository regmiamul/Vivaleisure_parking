-- Create Storage Policies for Custom Authentication
-- Run this in Supabase SQL Editor
-- These policies allow authenticated users to access storage buckets

-- ============================================
-- POLICIES FOR TICKET-IMAGES BUCKET
-- ============================================

-- Allow authenticated users to INSERT (upload) images
CREATE POLICY "Allow authenticated uploads to ticket-images"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'ticket-images'
);

-- Allow authenticated users to SELECT (view/download) images
CREATE POLICY "Allow authenticated access to ticket-images"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'ticket-images'
);

-- Allow authenticated users to UPDATE images
CREATE POLICY "Allow authenticated updates to ticket-images"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'ticket-images'
)
WITH CHECK (
  bucket_id = 'ticket-images'
);

-- Allow authenticated users to DELETE images
CREATE POLICY "Allow authenticated deletes from ticket-images"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'ticket-images'
);

-- ============================================
-- POLICIES FOR EIMBURSEMENT-PDFS BUCKET
-- ============================================

-- Allow authenticated users to INSERT PDFs
CREATE POLICY "Allow authenticated uploads to eimbursement-pdfs"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'eimbursement-pdfs'
);

-- Allow authenticated users to SELECT PDFs
CREATE POLICY "Allow authenticated access to eimbursement-pdfs"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'eimbursement-pdfs'
);

-- Allow authenticated users to UPDATE PDFs
CREATE POLICY "Allow authenticated updates to eimbursement-pdfs"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'eimbursement-pdfs'
)
WITH CHECK (
  bucket_id = 'eimbursement-pdfs'
);

-- Allow authenticated users to DELETE PDFs
CREATE POLICY "Allow authenticated deletes from eimbursement-pdfs"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'eimbursement-pdfs'
);

-- ============================================
-- POLICIES FOR REIMBURSEMENT-EXCEL BUCKET
-- ============================================

-- Allow authenticated users to INSERT Excel files
CREATE POLICY "Allow authenticated uploads to reimbursement-excel"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'reimbursement-excel'
);

-- Allow authenticated users to SELECT Excel files
CREATE POLICY "Allow authenticated access to reimbursement-excel"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'reimbursement-excel'
);

-- Allow authenticated users to UPDATE Excel files
CREATE POLICY "Allow authenticated updates to reimbursement-excel"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'reimbursement-excel'
)
WITH CHECK (
  bucket_id = 'reimbursement-excel'
);

-- Allow authenticated users to DELETE Excel files
CREATE POLICY "Allow authenticated deletes from reimbursement-excel"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'reimbursement-excel'
);

-- ============================================
-- NOTE
-- ============================================
-- These policies use 'authenticated' role which works with Supabase Auth.
-- Since we're using custom auth, these policies allow all authenticated users.
-- For more granular control, you can add user_id checks in the USING/WITH CHECK clauses.
-- Example: (storage.foldername(name))[1] = auth.uid()::text
-- But since we use custom auth, auth.uid() won't work, so we allow all authenticated users.

