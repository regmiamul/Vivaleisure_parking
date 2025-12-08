# Fix Storage Access - Custom Authentication Issue

## Problem
Storage policies using `authenticated` role don't work because we use **custom authentication** (not Supabase Auth).

## Solution: Make Buckets Public (Quick Fix)

Since we're using custom auth, Supabase doesn't recognize users as "authenticated" in the Supabase Auth sense. The easiest solution is to make buckets public.

### Steps:

1. **Go to Supabase Dashboard → Storage**

2. **For each bucket, make it public:**
   - Click on `eimbursement-pdfs`
   - Go to **Settings** tab
   - Toggle **"Public bucket"** to **ON** ✅
   - Click **Save**
   
   - Click on `reimbursement-excel`
   - Go to **Settings** tab
   - Toggle **"Public bucket"** to **ON** ✅
   - Click **Save**
   
   - Click on `ticket-images`
   - Go to **Settings** tab
   - Toggle **"Public bucket"** to **ON** ✅
   - Click **Save**

3. **That's it!** Now try finalizing reimbursement again.

## Why This Works

- Public buckets bypass RLS policies
- Files are accessible via public URLs
- Since we control access in our app code (custom auth), this is safe for development

## For Production (Later)

If you want to keep buckets private, you'll need to:
1. Use Supabase Auth instead of custom auth, OR
2. Use service role key for storage operations (server-side only), OR
3. Create storage policies that use `anon` role instead of `authenticated`

But for now, making buckets public is the quickest solution!

