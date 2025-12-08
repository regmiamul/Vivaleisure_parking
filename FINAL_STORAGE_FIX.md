# Final Fix for Storage Upload Error

## Problem
Even though buckets are public, you're still getting "row-level security policy" errors.

## Root Cause
There are existing RLS policies on `storage.objects` that are blocking uploads, even though buckets are public.

## Solution: Drop All Storage Policies

### Step 1: Drop All Policies
1. Go to **Supabase Dashboard → SQL Editor**
2. Copy and paste the entire contents of `supabase/DROP_STORAGE_POLICIES.sql`
3. Click **"Run"**
4. This will remove all existing storage policies

### Step 2: Verify Buckets Are Public
1. Go to **Storage** → Click on `eimbursement-pdfs`
2. Go to **Settings** tab
3. Make sure **"Public bucket"** is **ON** ✅
4. Repeat for `reimbursement-excel` and `ticket-images`

### Step 3: Test Upload
1. Refresh your app
2. Try finalizing reimbursement again
3. It should work now! ✅

## Why This Works

- **Public buckets** bypass RLS when there are NO policies
- **Existing policies** were blocking uploads even though buckets are public
- **Dropping policies** + **public buckets** = unrestricted access (perfect for custom auth)

## Alternative: If You Want to Keep Policies

If you want to keep buckets private and use policies instead:

1. Keep buckets **private** (Public: OFF)
2. Run `supabase/CREATE_STORAGE_POLICIES_ANON.sql` (uses `anon` role)
3. This should work with custom auth

But for now, **public buckets + no policies** is the simplest solution!

