-- Create Admin User with Proper Password Hash
-- Password: admin123
-- Run this in Supabase SQL Editor

-- First, delete existing admin if exists
DELETE FROM users WHERE email = 'admin@parking.com';

-- Create admin user with bcrypt hash of "admin123"
-- Hash generated with: bcrypt.hash('admin123', 10)
-- You can generate your own hash using: https://bcrypt-generator.com/
INSERT INTO users (email, name, password_hash, role, is_active) 
VALUES (
  'admin@parking.com',
  'Admin User',
  '$2a$10$rOzJqZqZqZqZqZqZqZqZqOqZqZqZqZqZqZqZqZqZqZqZqZqZqZqZqZqZqZqZq', -- This is a placeholder - see below
  'admin',
  true
);

-- ============================================
-- IMPORTANT: Generate Your Own Password Hash
-- ============================================
-- The hash above is a placeholder and won't work!
-- 
-- To create a working admin user:
-- 
-- Option 1: Use Online Tool
-- 1. Go to https://bcrypt-generator.com/
-- 2. Enter password: admin123
-- 3. Set rounds: 10
-- 4. Copy the generated hash
-- 5. Replace the hash in the INSERT statement above
-- 6. Run the SQL again
--
-- Option 2: Use Node.js (in your project)
-- Run this in Node.js console:
-- const bcrypt = require('bcryptjs');
-- bcrypt.hash('admin123', 10).then(hash => console.log(hash));
--
-- Option 3: Create via App (after fixing login)
-- Once login works, use the User Management UI to create admin

