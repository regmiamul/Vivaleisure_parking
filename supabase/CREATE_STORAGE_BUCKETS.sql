-- Create Storage Buckets for Parking Receipts
-- Run this in Supabase SQL Editor if buckets don't exist

-- Note: Storage buckets are created via Supabase Dashboard, not SQL
-- But we can check if they exist and provide instructions

-- ============================================
-- INSTRUCTIONS TO CREATE BUCKETS:
-- ============================================
-- 1. Go to Supabase Dashboard → Storage
-- 2. Click "New bucket"
-- 3. Create these 3 buckets:

-- BUCKET 1: ticket-images
-- - Name: ticket-images
-- - Public: No (unchecked)
-- - File size limit: 5 MB
-- - Allowed MIME types: image/jpeg, image/png, image/jpg

-- BUCKET 2: reimbursement-pdfs
-- - Name: reimbursement-pdfs
-- - Public: No (unchecked)
-- - File size limit: 10 MB

-- BUCKET 3: reimbursement-excel
-- - Name: reimbursement-excel
-- - Public: No (unchecked)
-- - File size limit: 5 MB

-- ============================================
-- STORAGE POLICIES (Set via Dashboard)
-- ============================================
-- After creating buckets, set policies:

-- For ticket-images:
-- Policy: "Users can upload to own folder"
-- INSERT: true
-- SELECT: true
-- UPDATE: false
-- DELETE: true
-- Target roles: authenticated
-- USING: (bucket_id = 'ticket-images' AND (storage.foldername(name))[1] = auth.uid()::text)

-- For reimbursement-pdfs and reimbursement-excel:
-- Policy: "Users can read own files"
-- SELECT: true
-- INSERT: false (admin only)
-- UPDATE: false
-- DELETE: false
-- Target roles: authenticated
-- USING: (bucket_id IN ('reimbursement-pdfs', 'reimbursement-excel') AND (storage.foldername(name))[1] = auth.uid()::text)

