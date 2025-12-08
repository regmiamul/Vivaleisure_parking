-- Check what storage policies exist
-- Run this in Supabase SQL Editor to see all active policies

SELECT 
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'storage' 
  AND tablename = 'objects'
ORDER BY policyname;

-- If you see policies listed above, they need to be dropped
-- Run DROP_STORAGE_POLICIES.sql to remove them

-- Also check if buckets are public:
-- Go to Storage → [Bucket Name] → Settings → Check "Public bucket" status

