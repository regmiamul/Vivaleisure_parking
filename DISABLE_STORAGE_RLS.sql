-- Disable RLS on storage.objects entirely
-- WARNING: This disables ALL RLS on storage.objects
-- Only use if buckets are public and you want no restrictions

-- First, check current RLS status
SELECT tablename, rowsecurity 
FROM pg_tables 
WHERE schemaname = 'storage' AND tablename = 'objects';

-- Disable RLS (if needed)
ALTER TABLE storage.objects DISABLE ROW LEVEL SECURITY;

-- Re-enable RLS (if you want to turn it back on later)
-- ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- Note: Even with RLS disabled, if buckets are private, you still need policies
-- But if buckets are PUBLIC, disabling RLS should allow uploads

