# How to Create Storage Policies via Supabase UI

Since you're using the Policy Editor in Supabase Dashboard, follow these steps:

## For Each Bucket (ticket-images, eimbursement-pdfs, reimbursement-excel):

### Step 1: Navigate to Storage Policies
1. Go to **Supabase Dashboard → Storage**
2. Click on the bucket name (e.g., `eimbursement-pdfs`)
3. Click on the **"Policies"** tab
4. Click **"New Policy"**

### Step 2: Create INSERT Policy (Upload)
1. **Policy Name:** `Allow authenticated uploads`
2. **Allowed operation:** Select **INSERT** ✅
3. **Target roles:** Select **authenticated** ✅
4. **USING expression:** Leave empty or use `true`
5. **WITH CHECK expression:** 
   ```
   bucket_id = 'eimbursement-pdfs'
   ```
   (Replace `eimbursement-pdfs` with the actual bucket name)
6. Click **"Review"** then **"Save policy"**

### Step 3: Create SELECT Policy (Download/View)
1. **Policy Name:** `Allow authenticated access`
2. **Allowed operation:** Select **SELECT** ✅
3. **Target roles:** Select **authenticated** ✅
4. **USING expression:**
   ```
   bucket_id = 'eimbursement-pdfs'
   ```
   (Replace with actual bucket name)
5. **WITH CHECK expression:** Leave empty
6. Click **"Review"** then **"Save policy"**

### Step 4: Create UPDATE Policy
1. **Policy Name:** `Allow authenticated updates`
2. **Allowed operation:** Select **UPDATE** ✅
3. **Target roles:** Select **authenticated** ✅
4. **USING expression:**
   ```
   bucket_id = 'eimbursement-pdfs'
   ```
5. **WITH CHECK expression:**
   ```
   bucket_id = 'eimbursement-pdfs'
   ```
6. Click **"Review"** then **"Save policy"**

### Step 5: Create DELETE Policy
1. **Policy Name:** `Allow authenticated deletes`
2. **Allowed operation:** Select **DELETE** ✅
3. **Target roles:** Select **authenticated** ✅
4. **USING expression:**
   ```
   bucket_id = 'eimbursement-pdfs'
   ```
5. **WITH CHECK expression:** Leave empty
6. Click **"Review"** then **"Save policy"**

## Quick Summary for Each Bucket

Repeat Steps 1-5 for:
- ✅ `ticket-images`
- ✅ `eimbursement-pdfs` (note: missing 'r' at start)
- ✅ `reimbursement-excel`

## Alternative: Use SQL Editor (If UI Doesn't Work)

If the UI doesn't work, try running this in **SQL Editor** (not Policy Editor):

```sql
-- For ticket-images bucket
CREATE POLICY "Allow authenticated uploads to ticket-images"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'ticket-images');

CREATE POLICY "Allow authenticated access to ticket-images"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'ticket-images');

CREATE POLICY "Allow authenticated updates to ticket-images"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'ticket-images')
WITH CHECK (bucket_id = 'ticket-images');

CREATE POLICY "Allow authenticated deletes from ticket-images"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'ticket-images');

-- For eimbursement-pdfs bucket
CREATE POLICY "Allow authenticated uploads to eimbursement-pdfs"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'eimbursement-pdfs');

CREATE POLICY "Allow authenticated access to eimbursement-pdfs"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'eimbursement-pdfs');

CREATE POLICY "Allow authenticated updates to eimbursement-pdfs"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'eimbursement-pdfs')
WITH CHECK (bucket_id = 'eimbursement-pdfs');

CREATE POLICY "Allow authenticated deletes from eimbursement-pdfs"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'eimbursement-pdfs');

-- For reimbursement-excel bucket
CREATE POLICY "Allow authenticated uploads to reimbursement-excel"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'reimbursement-excel');

CREATE POLICY "Allow authenticated access to reimbursement-excel"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'reimbursement-excel');

CREATE POLICY "Allow authenticated updates to reimbursement-excel"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'reimbursement-excel')
WITH CHECK (bucket_id = 'reimbursement-excel');

CREATE POLICY "Allow authenticated deletes from reimbursement-excel"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'reimbursement-excel');
```

## After Creating Policies

1. Refresh your app
2. Try finalizing reimbursement again
3. It should work now!

