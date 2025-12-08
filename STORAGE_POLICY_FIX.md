# Fix Storage RLS Policy Error

## Problem
Getting error: "new row violates row-level security policy" when uploading files to storage buckets.

## Cause
Storage buckets have RLS (Row Level Security) policies that use `auth.uid()`, which doesn't work with custom authentication.

## Solution: Fix Storage Policies

### Option 1: Make Buckets Public (Quick Fix for Development)

1. Go to **Supabase Dashboard → Storage**
2. Click on each bucket:
   - `eimbursement-pdfs`
   - `reimbursement-excel`
   - `ticket-images`
3. Click **Settings** tab
4. Toggle **"Public bucket"** to **ON**
5. Save

This allows uploads without RLS checks (for development/testing).

### Option 2: Create Storage Policies (Better for Production)

For each bucket (`eimbursement-pdfs`, `reimbursement-excel`, `ticket-images`):

1. Go to **Storage → [Bucket Name] → Policies**
2. Click **"New Policy"**
3. Create policy:

   **Policy Name:** "Allow authenticated uploads"
   
   **Allowed operation:** 
   - ✅ INSERT
   - ✅ SELECT  
   - ✅ UPDATE
   - ✅ DELETE
   
   **Target roles:** `authenticated`
   
   **USING expression:** `true`
   
   **WITH CHECK expression:** `true`

4. Click **"Review"** then **"Save policy"**

### Option 3: Disable RLS on Storage (Not Recommended)

Storage RLS can't be fully disabled via SQL, but you can:
1. Make buckets public (Option 1)
2. Or create permissive policies (Option 2)

## Quick Steps (Recommended)

**For Development:**
1. Go to Storage → `eimbursement-pdfs` → Settings → Toggle "Public bucket" ON
2. Go to Storage → `reimbursement-excel` → Settings → Toggle "Public bucket" ON  
3. Go to Storage → `ticket-images` → Settings → Toggle "Public bucket" ON

**For Production:**
Create policies as described in Option 2 above.

## After Fixing

1. Refresh your app
2. Try finalizing reimbursement again
3. It should work now!

## Security Note

- **Public buckets**: Anyone with the URL can access files (OK for development)
- **Private buckets with policies**: More secure, requires proper policies
- For production, use Option 2 with proper policies

