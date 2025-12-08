-- Create Storage Policies for Custom Authentication
-- Use 'anon' role instead of 'authenticated' since we use custom auth
-- Run this in Supabase SQL Editor

-- ============================================
-- POLICIES FOR TICKET-IMAGES BUCKET (using anon)
-- ============================================

CREATE POLICY "Allow anon uploads to ticket-images"
ON storage.objects FOR INSERT
TO anon
WITH CHECK (bucket_id = 'ticket-images');

CREATE POLICY "Allow anon access to ticket-images"
ON storage.objects FOR SELECT
TO anon
USING (bucket_id = 'ticket-images');

CREATE POLICY "Allow anon updates to ticket-images"
ON storage.objects FOR UPDATE
TO anon
USING (bucket_id = 'ticket-images')
WITH CHECK (bucket_id = 'ticket-images');

CREATE POLICY "Allow anon deletes from ticket-images"
ON storage.objects FOR DELETE
TO anon
USING (bucket_id = 'ticket-images');

-- ============================================
-- POLICIES FOR EIMBURSEMENT-PDFS BUCKET (using anon)
-- ============================================

CREATE POLICY "Allow anon uploads to eimbursement-pdfs"
ON storage.objects FOR INSERT
TO anon
WITH CHECK (bucket_id = 'eimbursement-pdfs');

CREATE POLICY "Allow anon access to eimbursement-pdfs"
ON storage.objects FOR SELECT
TO anon
USING (bucket_id = 'eimbursement-pdfs');

CREATE POLICY "Allow anon updates to eimbursement-pdfs"
ON storage.objects FOR UPDATE
TO anon
USING (bucket_id = 'eimbursement-pdfs')
WITH CHECK (bucket_id = 'eimbursement-pdfs');

CREATE POLICY "Allow anon deletes from eimbursement-pdfs"
ON storage.objects FOR DELETE
TO anon
USING (bucket_id = 'eimbursement-pdfs');

-- ============================================
-- POLICIES FOR REIMBURSEMENT-EXCEL BUCKET (using anon)
-- ============================================

CREATE POLICY "Allow anon uploads to reimbursement-excel"
ON storage.objects FOR INSERT
TO anon
WITH CHECK (bucket_id = 'reimbursement-excel');

CREATE POLICY "Allow anon access to reimbursement-excel"
ON storage.objects FOR SELECT
TO anon
USING (bucket_id = 'reimbursement-excel');

CREATE POLICY "Allow anon updates to reimbursement-excel"
ON storage.objects FOR UPDATE
TO anon
USING (bucket_id = 'reimbursement-excel')
WITH CHECK (bucket_id = 'reimbursement-excel');

CREATE POLICY "Allow anon deletes from reimbursement-excel"
ON storage.objects FOR DELETE
TO anon
USING (bucket_id = 'reimbursement-excel');

