# Supabase Backend Setup - Complete Guide

## 📋 What We've Created

### 1. Database Schema (`supabase/schema.sql`)
- ✅ `users` table - User management with roles (user/admin)
- ✅ `tickets` table - Parking ticket storage
- ✅ `reimbursements` table - Reimbursement tracking
- ✅ `reimbursement_tickets` - Junction table
- ✅ Indexes for performance
- ✅ Triggers for auto-updating timestamps
- ✅ Views for easy queries

### 2. Security Policies (`supabase/policies.sql`)
- ✅ Row Level Security (RLS) enabled
- ✅ Users can only see/edit their own data
- ✅ Admins can manage all users and data
- ✅ Storage policies (set via dashboard)

### 3. Configuration Files
- ✅ `src/config/supabase.js` - Supabase client setup
- ✅ `src/services/authService.js` - Authentication service

### 4. Documentation
- ✅ `SUPABASE_SETUP.md` - Detailed setup guide
- ✅ `QUICK_START.md` - Quick reference
- ✅ `ARCHITECTURE.md` - System architecture

## 🚀 Setup Steps Summary

### Step 1: Install Packages
```bash
npm install
```

### Step 2: Create Supabase Project
1. Go to https://supabase.com
2. Create new project
3. Save your credentials

### Step 3: Create `.env` File
```env
REACT_APP_SUPABASE_URL=https://your-project.supabase.co
REACT_APP_SUPABASE_ANON_KEY=your-anon-key
```

### Step 4: Run SQL Scripts
1. Open Supabase SQL Editor
2. Run `supabase/schema.sql`
3. Run `supabase/policies.sql`

### Step 5: Create Storage Buckets
- `ticket-images` (private, 5MB)
- `reimbursement-pdfs` (private, 10MB)
- `reimbursement-excel` (private, 5MB)

### Step 6: Test Connection
```bash
npm start
```

## 🔑 Default Admin User

After running schema.sql, you'll have:
- Email: `admin@parking.com`
- Password: `admin123` (⚠️ CHANGE THIS!)

To create admin user manually:
```sql
INSERT INTO users (email, name, password_hash, role) 
VALUES (
  'admin@parking.com',
  'Admin User',
  '$2b$10$...', -- bcrypt hash of password
  'admin'
);
```

## 📊 Database Structure

```
users
├── id (UUID)
├── email (unique)
├── name
├── password_hash
├── role (user/admin)
└── is_active

tickets
├── id (UUID)
├── user_id → users.id
├── date (unique per user per day)
├── cost
├── image_url
├── ocr_text
└── is_finalized

reimbursements
├── id (UUID)
├── user_id → users.id
├── period_start
├── period_end
├── total_amount
├── pdf_url
└── excel_url

reimbursement_tickets
├── reimbursement_id
└── ticket_id
```

## 🔐 Security Features

1. **Row Level Security (RLS)**
   - Users see only their data
   - Admins see everything
   - Enforced at database level

2. **Storage Policies**
   - Private buckets
   - User-specific folders
   - Admin access control

3. **Password Hashing**
   - Currently client-side (demo)
   - Should be server-side in production

## 📝 API Usage Examples

### Login
```javascript
import authService from './services/authService';

const result = await authService.login('user@example.com', 'password');
if (result.success) {
  console.log('Logged in:', result.user);
}
```

### Get Current User
```javascript
const user = authService.getCurrentUser();
console.log(user); // { id, email, name, role }
```

### Check if Admin
```javascript
if (authService.isAdmin()) {
  // Admin-only code
}
```

### Create User (Admin)
```javascript
const result = await authService.registerUser(
  'newuser@example.com',
  'New User',
  'password123',
  'user'
);
```

## 🎯 Next Implementation Steps

1. ✅ Database setup (DONE)
2. ⏭️ Build login page
3. ⏭️ Build user management (admin)
4. ⏭️ Connect ticket scanning
5. ⏭️ Implement PDF generation
6. ⏭️ Build reimbursement workflow

## 🆘 Common Issues

### "Missing environment variables"
- Check `.env` file exists
- Restart dev server
- Verify variable names start with `REACT_APP_`

### "Permission denied"
- Check RLS policies are applied
- Verify user is logged in
- Check user role

### "Storage upload fails"
- Verify bucket exists
- Check file size limits
- Verify MIME types

## 📚 Files Created

```
├── supabase/
│   ├── schema.sql          ← Run this first
│   └── policies.sql         ← Run this second
├── src/
│   ├── config/
│   │   └── supabase.js      ← Supabase client
│   └── services/
│       └── authService.js   ← Auth functions
├── SUPABASE_SETUP.md       ← Detailed guide
├── QUICK_START.md          ← Quick reference
└── README_SUPABASE.md      ← This file
```

## ✅ Checklist

- [ ] Supabase project created
- [ ] `.env` file created with credentials
- [ ] `schema.sql` executed successfully
- [ ] `policies.sql` executed successfully
- [ ] Storage buckets created
- [ ] Admin user created
- [ ] Test connection works
- [ ] Ready to build frontend!

---

**Ready to proceed?** Follow `QUICK_START.md` for step-by-step instructions!

