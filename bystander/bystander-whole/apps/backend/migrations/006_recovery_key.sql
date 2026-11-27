-- Migration 006: Add recovery key support
-- Allows users to recover their account if they forget their password
--
-- The recovery key is:
-- 1. Generated during signup (256-bit random)
-- 2. Displayed as BIP39-style mnemonic (24 words) or base58
-- 3. Hash stored server-side for verification
-- 4. Original key is NEVER stored - only shown once to user
--
-- Recovery flow:
-- 1. User provides email + recovery key
-- 2. Server verifies hash matches
-- 3. User sets new password
-- 4. Client re-wraps all encrypted keys with new master key

-- Add recovery_key_hash column to users table
ALTER TABLE users ADD COLUMN recovery_key_hash TEXT;

-- Add recovery token table for password reset flow
CREATE TABLE IF NOT EXISTS recovery_tokens (
    id TEXT PRIMARY KEY,              -- UUID
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL,         -- SHA-256 hash of the reset token
    expires_at INTEGER NOT NULL,      -- Unix timestamp ms (15 min validity)
    used_at INTEGER,                  -- Set when token is used
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Index for token lookups
CREATE INDEX IF NOT EXISTS idx_recovery_tokens_user_id ON recovery_tokens(user_id);

-- Index for cleanup of expired tokens
CREATE INDEX IF NOT EXISTS idx_recovery_tokens_expires_at ON recovery_tokens(expires_at);
