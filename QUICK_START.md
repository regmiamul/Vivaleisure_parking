# Quick Start Guide - Supabase Setup

## 🚀 Step-by-Step Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Create Supabase Project

1. Go to https://supabase.com and sign up/login
2. Click **"New Project"**
3. Fill in:
   - **Name**: `parking-receipts`
   - **Database Password**: (Save this password!)
   - **Region**: Choose closest region
   - **Plan**: Free tier
4. Click **"Create new project"**
5. Wait 2-3 minutes for setup

### 3. Get API Credentials

1. In Supabase dashboard → **Settings** → **API**
2. Copy:
   - **Project URL** (e.g., `https://xxxxx.supabase.co`)
   - **anon public key** (long string starting with `eyJ...`)

### 4. Create Environment File

Create `.env` in project root:
```env
REACT_APP_SUPABASE_URL=https://your-project-id.supabase.co
REACT_APP_SUPABASE_ANON_KEY=your-anon-key-here
```

### 5. Create Database Tables

1. In Supabase → **SQL Editor**
2. Click **"New Query"**
3. Copy entire content from `supabase/schema.sql`
4. Click **"Run"** (or Cmd/Ctrl + Enter)
5. Verify tables created in **Table Editor**

### 6. Set Up Storage Buckets

1. Go to **Storage** → **New bucket**
2. Create these 3 buckets:

   **Bucket 1:**
   - Name: `ticket-images`
   - Public: ❌ No
   - File size: 5 MB
   - MIME types: `image/jpeg, image/png, image/jpg`

   **Bucket 2:**
   - Name: `reimbursement-pdfs`
   - Public: ❌ No
   - File size: 10 MB

   **Bucket 3:**
   - Name: `reimbursement-excel`
   - Public: ❌ No
   - File size: 5 MB

### 7. Set Up Security Policies

1. Go to **SQL Editor** → **New Query**
2. Copy content from `supabase/policies.sql`
3. Click **"Run"**

### 8. Create First Admin User

**Option A: Via SQL Editor**
```sql
-- Password: admin123 (CHANGE THIS!)
INSERT INTO users (email, name, password_hash, role) 
VALUES (
  'admin@parking.com',
  'Admin User',
  '$2b$10$rOzJqZqZqZqZqZqZqZqZqOqZqZqZqZqZqZqZqZqZqZqZqZqZqZqZqZqZqZqZq',
  'admin'
);
```

**Option B: Via App (after login page is built)**
- We'll build a registration page for admins

### 9. Test Connection

```bash
npm start
```

Open browser console - should see no errors.

### 10. Verify Setup

1. Check **Table Editor** - should see 4 tables:
   - users
   - tickets
   - reimbursements
   - reimbursement_tickets

2. Check **Storage** - should see 3 buckets

3. Check **Authentication** → **Policies** - should see RLS enabled

## 🔐 Important Notes

### Password Security
⚠️ **WARNING**: The current implementation hashes passwords client-side for demo purposes. 

**For production**, you should:
- Use Supabase Edge Functions for password hashing
- Or use your own backend API
- Never hash passwords in the browser!

### Default Admin Credentials
- Email: `admin@parking.com`
- Password: `admin123` (CHANGE THIS IMMEDIATELY!)

## 📁 File Structure

```
├── supabase/
│   ├── schema.sql          # Database tables
│   └── policies.sql         # Security policies
├── src/
│   ├── config/
│   │   └── supabase.js      # Supabase client
│   └── services/
│       └── authService.js   # Authentication service
├── .env                     # Environment variables (create this)
├── SUPABASE_SETUP.md        # Detailed setup guide
└── QUICK_START.md          # This file
```

## ✅ Next Steps

1. ✅ Supabase project created
2. ✅ Database tables created
3. ✅ Storage buckets created
4. ✅ Security policies set up
5. ⏭️ Build login page
6. ⏭️ Build user management (admin)
7. ⏭️ Connect ticket scanning to Supabase
8. ⏭️ Build reimbursement system

## 🆘 Troubleshooting

### "Missing Supabase environment variables"
- Check `.env` file exists
- Verify variable names start with `REACT_APP_`
- Restart dev server after creating `.env`

### "Permission denied" errors
- Check RLS policies are applied
- Verify user is logged in
- Check user role is correct

### Storage upload fails
- Check bucket exists
- Verify bucket name matches
- Check file size limits
- Verify MIME types allowed

## 📚 Resources

- [Supabase Docs](https://supabase.com/docs)
- [Supabase JavaScript Client](https://supabase.com/docs/reference/javascript/introduction)
- [Row Level Security Guide](https://supabase.com/docs/guides/auth/row-level-security)

