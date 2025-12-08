-- Row Level Security (RLS) Policies for Custom Authentication
-- Since we're using custom auth (not Supabase Auth), we need different policies
-- Run this AFTER schema.sql to replace the original policies

-- ============================================
-- DISABLE RLS FOR CUSTOM AUTH
-- ============================================
-- For custom authentication, we'll handle security in application logic
-- RLS will be enabled but policies will allow access (we secure via app code)

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view own profile" ON users;
DROP POLICY IF EXISTS "Users can update own profile" ON users;
DROP POLICY IF EXISTS "Admins can view all users" ON users;
DROP POLICY IF EXISTS "Admins can manage users" ON users;
DROP POLICY IF EXISTS "Users can view own tickets" ON tickets;
DROP POLICY IF EXISTS "Users can create own tickets" ON tickets;
DROP POLICY IF EXISTS "Users can update own tickets" ON tickets;
DROP POLICY IF EXISTS "Users can delete own tickets" ON tickets;
DROP POLICY IF EXISTS "Admins can manage all tickets" ON tickets;
DROP POLICY IF EXISTS "Users can view own reimbursements" ON reimbursements;
DROP POLICY IF EXISTS "Admins can manage reimbursements" ON reimbursements;
DROP POLICY IF EXISTS "Users can view own reimbursement tickets" ON reimbursement_tickets;
DROP POLICY IF EXISTS "Admins can manage reimbursement tickets" ON reimbursement_tickets;

-- ============================================
-- USERS POLICIES (Allow all - security in app)
-- ============================================
-- For custom auth, we handle security in application code
-- RLS allows all operations, but our app checks user permissions

CREATE POLICY "Allow all users operations"
ON users FOR ALL
USING (true)
WITH CHECK (true);

-- ============================================
-- TICKETS POLICIES
-- ============================================

-- Allow all ticket operations (app handles user filtering)
CREATE POLICY "Allow all ticket operations"
ON tickets FOR ALL
USING (true)
WITH CHECK (true);

-- ============================================
-- REIMBURSEMENTS POLICIES
-- ============================================

CREATE POLICY "Allow all reimbursement operations"
ON reimbursements FOR ALL
USING (true)
WITH CHECK (true);

-- ============================================
-- REIMBURSEMENT_TICKETS POLICIES
-- ============================================

CREATE POLICY "Allow all reimbursement ticket operations"
ON reimbursement_tickets FOR ALL
USING (true)
WITH CHECK (true);

-- ============================================
-- NOTE: Security is handled in application code
-- ============================================
-- The ticketService and authService check user permissions
-- before allowing operations. This is acceptable for custom auth.

