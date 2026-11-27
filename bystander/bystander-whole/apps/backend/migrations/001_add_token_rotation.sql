-- Migration: Add refresh token rotation support
-- Date: 2026-02-02
-- Description: Adds token_family and replaced_by columns to enable refresh token rotation
--              and token theft detection via reuse detection.

-- Add token_family column (groups tokens from same login session)
ALTER TABLE refresh_tokens ADD COLUMN token_family TEXT;

-- Add replaced_by column (tracks token rotation chain)
ALTER TABLE refresh_tokens ADD COLUMN replaced_by TEXT;

-- Create foreign key relationship for replaced_by
-- Note: SQLite doesn't support adding foreign keys to existing tables
-- We'll enforce this in application code and new schema

-- Create index for token family lookups (for breach detection)
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_token_family ON refresh_tokens(token_family);

-- Backfill existing tokens with a unique family ID each
-- This ensures existing tokens continue to work but won't benefit from family tracking
-- until the user logs in again and gets a new token with proper family tracking
UPDATE refresh_tokens
SET token_family = id
WHERE token_family IS NULL;

-- Make token_family NOT NULL after backfill
-- Note: SQLite doesn't support ALTER COLUMN, so we can't enforce this at DB level
-- The application code will ensure all new tokens have token_family set

-- Migration complete
-- New logins will create tokens with token_family set
-- Existing tokens will continue to work but each is its own family
-- Token rotation will work for all tokens going forward
