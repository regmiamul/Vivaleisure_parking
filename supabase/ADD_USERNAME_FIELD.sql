-- Add username field to users table
-- Run this in Supabase SQL Editor

-- Add username column
ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT UNIQUE;

-- Create index for faster username lookups
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);

-- Update existing users to use email as username (if username is null)
UPDATE users SET username = email WHERE username IS NULL;

-- Make username required for new users (but allow null for existing)
-- Note: You may want to set NOT NULL after updating all existing users

