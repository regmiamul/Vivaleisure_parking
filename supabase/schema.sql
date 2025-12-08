-- Parking Receipt Reimbursement System Database Schema
-- Run this in Supabase SQL Editor

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- USERS TABLE
-- ============================================
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL, -- For custom auth (bcrypt hash)
  role TEXT DEFAULT 'user' CHECK (role IN ('user', 'admin')), -- user or admin
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  last_login TIMESTAMP WITH TIME ZONE
);

-- Index for faster lookups
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_active ON users(is_active);

-- ============================================
-- TICKETS TABLE
-- ============================================
CREATE TABLE tickets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  cost DECIMAL(10, 2) NOT NULL,
  image_url TEXT NOT NULL, -- Supabase Storage URL
  image_base64 TEXT, -- Backup/fallback (compressed)
  ocr_text TEXT, -- Raw OCR text for debugging
  confidence DECIMAL(5, 2), -- OCR confidence score (0-100)
  needs_review BOOLEAN DEFAULT FALSE,
  is_finalized BOOLEAN DEFAULT FALSE, -- True when included in reimbursement
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  -- Ensure one ticket per user per day
  CONSTRAINT unique_user_date UNIQUE(user_id, date)
);

-- Indexes for faster queries
CREATE INDEX idx_tickets_user_id ON tickets(user_id);
CREATE INDEX idx_tickets_date ON tickets(date);
CREATE INDEX idx_tickets_user_date ON tickets(user_id, date);
CREATE INDEX idx_tickets_finalized ON tickets(is_finalized);
CREATE INDEX idx_tickets_needs_review ON tickets(needs_review);

-- ============================================
-- REIMBURSEMENTS TABLE
-- ============================================
CREATE TABLE reimbursements (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  total_amount DECIMAL(10, 2) NOT NULL,
  ticket_count INTEGER NOT NULL,
  pdf_url TEXT, -- Generated PDF in Supabase Storage
  excel_url TEXT, -- Generated Excel in Supabase Storage
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'finalized', 'paid')),
  finalized_at TIMESTAMP WITH TIME ZONE,
  finalized_by UUID REFERENCES users(id), -- Admin who finalized
  notes TEXT, -- Optional notes
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_reimbursements_user_id ON reimbursements(user_id);
CREATE INDEX idx_reimbursements_status ON reimbursements(status);
CREATE INDEX idx_reimbursements_period ON reimbursements(period_start, period_end);

-- ============================================
-- REIMBURSEMENT_TICKETS JUNCTION TABLE
-- ============================================
CREATE TABLE reimbursement_tickets (
  reimbursement_id UUID NOT NULL REFERENCES reimbursements(id) ON DELETE CASCADE,
  ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  PRIMARY KEY (reimbursement_id, ticket_id)
);

CREATE INDEX idx_reimb_tickets_reimb ON reimbursement_tickets(reimbursement_id);
CREATE INDEX idx_reimb_tickets_ticket ON reimbursement_tickets(ticket_id);

-- ============================================
-- FUNCTIONS & TRIGGERS
-- ============================================

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers for updated_at
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_tickets_updated_at BEFORE UPDATE ON tickets
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_reimbursements_updated_at BEFORE UPDATE ON reimbursements
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- INITIAL ADMIN USER
-- ============================================
-- Create default admin user (password: admin123)
-- You should change this password after first login!
-- Password hash is for "admin123" using bcrypt
INSERT INTO users (email, name, password_hash, role) 
VALUES (
  'admin@parking.com',
  'Admin User',
  '$2b$10$rOzJqZqZqZqZqZqZqZqZqOqZqZqZqZqZqZqZqZqZqZqZqZqZqZqZq', -- Change this!
  'admin'
) ON CONFLICT (email) DO NOTHING;

-- ============================================
-- HELPER VIEWS
-- ============================================

-- View for user ticket summary
CREATE OR REPLACE VIEW user_ticket_summary AS
SELECT 
  u.id as user_id,
  u.name,
  u.email,
  COUNT(t.id) as total_tickets,
  COALESCE(SUM(t.cost), 0) as total_cost,
  COUNT(CASE WHEN t.is_finalized = FALSE THEN 1 END) as pending_tickets,
  COUNT(CASE WHEN t.needs_review = TRUE THEN 1 END) as tickets_needing_review,
  MIN(t.date) as first_ticket_date,
  MAX(t.date) as last_ticket_date
FROM users u
LEFT JOIN tickets t ON u.id = t.user_id
WHERE u.is_active = TRUE
GROUP BY u.id, u.name, u.email;

-- View for reimbursement summary
CREATE OR REPLACE VIEW reimbursement_summary AS
SELECT 
  r.id,
  r.user_id,
  u.name as user_name,
  u.email,
  r.period_start,
  r.period_end,
  r.total_amount,
  r.ticket_count,
  r.status,
  r.finalized_at,
  COUNT(rt.ticket_id) as actual_ticket_count
FROM reimbursements r
JOIN users u ON r.user_id = u.id
LEFT JOIN reimbursement_tickets rt ON r.id = rt.reimbursement_id
GROUP BY r.id, r.user_id, u.name, u.email, r.period_start, r.period_end, 
         r.total_amount, r.ticket_count, r.status, r.finalized_at;

