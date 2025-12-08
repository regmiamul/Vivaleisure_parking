# Supabase Setup Guide - Step by Step

## Step 1: Create Supabase Account & Project

1. Go to https://supabase.com
2. Click "Start your project" or "Sign Up"
3. Sign up with GitHub, Google, or Email
4. Click "New Project"
5. Fill in project details:
   - **Name**: `parking-receipts` (or your preferred name)
   - **Database Password**: Create a strong password (SAVE THIS!)
   - **Region**: Choose closest to your users
   - **Pricing Plan**: Free tier is fine to start
6. Click "Create new project"
7. Wait 2-3 minutes for project to initialize

## Step 2: Get Your Project Credentials

1. In your Supabase dashboard, click on **Settings** (gear icon) → **API**
2. You'll see:
   - **Project URL**: `https://xxxxx.supabase.co`
   - **anon/public key**: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...`
   - **service_role key**: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...` (KEEP SECRET!)

3. Copy these values - you'll need them for your `.env` file

## Step 3: Create Database Tables

1. In Supabase dashboard, go to **SQL Editor** (left sidebar)
2. Click **New Query**
3. Copy and paste the SQL from `supabase/schema.sql` (we'll create this)
4. Click **Run** (or press Cmd/Ctrl + Enter)
5. Verify tables are created in **Table Editor**

## Step 4: Set Up Storage Buckets

1. Go to **Storage** (left sidebar)
2. Click **New bucket**
3. Create three buckets:

   **Bucket 1: `ticket-images`**
   - Name: `ticket-images`
   - Public: ❌ No (unchecked)
   - File size limit: 5 MB
   - Allowed MIME types: `image/jpeg, image/png, image/jpg`

   **Bucket 2: `reimbursement-pdfs`**
   - Name: `reimbursement-pdfs`
   - Public: ❌ No (unchecked)
   - File size limit: 10 MB

   **Bucket 3: `reimbursement-excel`**
   - Name: `reimbursement-excel`
   - Public: ❌ No (unchecked)
   - File size limit: 5 MB

## Step 5: Set Up Row Level Security (RLS)

1. Go to **Authentication** → **Policies**
2. We'll create policies via SQL (see `supabase/policies.sql`)

## Step 6: Create Environment Variables

1. In your project root, create `.env` file:
```env
REACT_APP_SUPABASE_URL=your_project_url_here
REACT_APP_SUPABASE_ANON_KEY=your_anon_key_here
REACT_APP_SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here
```

2. Add `.env` to `.gitignore` (already there)

## Step 7: Install Supabase Client

Run in terminal:
```bash
npm install @supabase/supabase-js
```

## Step 8: Test Connection

1. Start your React app: `npm start`
2. Check browser console for connection errors
3. Try creating a test user via the app

## Next Steps

- Set up authentication
- Create admin user
- Test ticket upload
- Test image storage

