-- Row Level Security (RLS) Policies
-- Run this AFTER creating tables

-- ============================================
-- ENABLE RLS ON ALL TABLES
-- ============================================
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE reimbursements ENABLE ROW LEVEL SECURITY;
ALTER TABLE reimbursement_tickets ENABLE ROW LEVEL SECURITY;

-- ============================================
-- USERS POLICIES
-- ============================================

-- Users can read their own profile
CREATE POLICY "Users can view own profile"
ON users FOR SELECT
USING (auth.uid()::text = id::text OR 
       (SELECT role FROM users WHERE id::text = auth.uid()::text) = 'admin');

-- Users can update their own profile (except role)
CREATE POLICY "Users can update own profile"
ON users FOR UPDATE
USING (auth.uid()::text = id::text)
WITH CHECK (auth.uid()::text = id::text AND role = (SELECT role FROM users WHERE id::text = auth.uid()::text));

-- Admins can view all users
CREATE POLICY "Admins can view all users"
ON users FOR SELECT
USING ((SELECT role FROM users WHERE id::text = auth.uid()::text) = 'admin');

-- Admins can insert/update/delete users
CREATE POLICY "Admins can manage users"
ON users FOR ALL
USING ((SELECT role FROM users WHERE id::text = auth.uid()::text) = 'admin')
WITH CHECK ((SELECT role FROM users WHERE id::text = auth.uid()::text) = 'admin');

-- ============================================
-- TICKETS POLICIES
-- ============================================

-- Users can view their own tickets
CREATE POLICY "Users can view own tickets"
ON tickets FOR SELECT
USING (
  user_id::text = auth.uid()::text OR 
  (SELECT role FROM users WHERE id::text = auth.uid()::text) = 'admin'
);

-- Users can insert their own tickets
CREATE POLICY "Users can create own tickets"
ON tickets FOR INSERT
WITH CHECK (user_id::text = auth.uid()::text);

-- Users can update their own tickets (if not finalized)
CREATE POLICY "Users can update own tickets"
ON tickets FOR UPDATE
USING (
  user_id::text = auth.uid()::text AND 
  is_finalized = FALSE
)
WITH CHECK (
  user_id::text = auth.uid()::text AND 
  is_finalized = FALSE
);

-- Users can delete their own tickets (if not finalized)
CREATE POLICY "Users can delete own tickets"
ON tickets FOR DELETE
USING (
  user_id::text = auth.uid()::text AND 
  is_finalized = FALSE
);

-- Admins can do everything with tickets
CREATE POLICY "Admins can manage all tickets"
ON tickets FOR ALL
USING ((SELECT role FROM users WHERE id::text = auth.uid()::text) = 'admin')
WITH CHECK ((SELECT role FROM users WHERE id::text = auth.uid()::text) = 'admin');

-- ============================================
-- REIMBURSEMENTS POLICIES
-- ============================================

-- Users can view their own reimbursements
CREATE POLICY "Users can view own reimbursements"
ON reimbursements FOR SELECT
USING (
  user_id::text = auth.uid()::text OR 
  (SELECT role FROM users WHERE id::text = auth.uid()::text) = 'admin'
);

-- Only admins can create/update/delete reimbursements
CREATE POLICY "Admins can manage reimbursements"
ON reimbursements FOR ALL
USING ((SELECT role FROM users WHERE id::text = auth.uid()::text) = 'admin')
WITH CHECK ((SELECT role FROM users WHERE id::text = auth.uid()::text) = 'admin');

-- ============================================
-- REIMBURSEMENT_TICKETS POLICIES
-- ============================================

-- Users can view their reimbursement tickets
CREATE POLICY "Users can view own reimbursement tickets"
ON reimbursement_tickets FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM reimbursements r 
    WHERE r.id = reimbursement_tickets.reimbursement_id 
    AND r.user_id::text = auth.uid()::text
  ) OR
  (SELECT role FROM users WHERE id::text = auth.uid()::text) = 'admin'
);

-- Only admins can manage reimbursement tickets
CREATE POLICY "Admins can manage reimbursement tickets"
ON reimbursement_tickets FOR ALL
USING ((SELECT role FROM users WHERE id::text = auth.uid()::text) = 'admin')
WITH CHECK ((SELECT role FROM users WHERE id::text = auth.uid()::text) = 'admin');

-- ============================================
-- STORAGE POLICIES
-- ============================================
-- Note: Storage policies are set via Supabase Dashboard or Storage API
-- Go to Storage → Policies → New Policy

-- Policy for ticket-images bucket:
-- Users can upload to their own folder: {user_id}/{ticket_id}.jpg
-- Users can read their own images
-- Admins can read all images

-- Policy for reimbursement-pdfs bucket:
-- Only admins can upload
-- Users can read their own PDFs
-- Admins can read all PDFs

-- Policy for reimbursement-excel bucket:
-- Only admins can upload
-- Users can read their own Excel files
-- Admins can read all Excel files

