-- Migration 015: Invite Codes for Beta Gating
-- Requires a valid invite code to register during beta period

CREATE TABLE IF NOT EXISTS invite_codes (
    code TEXT PRIMARY KEY,
    max_uses INTEGER NOT NULL DEFAULT 1,
    use_count INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER,
    created_at INTEGER NOT NULL,
    note TEXT
);

-- Index for quick lookups
CREATE INDEX IF NOT EXISTS idx_invite_codes_expires ON invite_codes(expires_at);
