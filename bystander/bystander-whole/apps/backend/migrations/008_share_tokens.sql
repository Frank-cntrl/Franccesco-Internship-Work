-- Migration 008: Add share_tokens table for web viewer authenticated access
-- Date: 2026-02-03
-- Purpose: Store share tokens for invitation-based web viewer access
--
-- Design: Uses HMAC-SHA256 with server secret for email hash verification.
-- This prevents rainbow table attacks on recipient email addresses.
-- See docs/architecture/048-web-viewer-auth-design.md for full design.

CREATE TABLE IF NOT EXISTS share_tokens (
    id TEXT PRIMARY KEY,                    -- UUID (token in URL)
    inbox_id TEXT NOT NULL,                 -- Links to inboxes table
    recipient_email_hash TEXT NOT NULL,     -- HMAC-SHA256(secret, lowercase(email))
    claimed_by_user_id TEXT,                -- User who claimed (null until claimed)
    claimed_at INTEGER,                     -- Unix timestamp when claimed
    revoked_at INTEGER,                     -- Unix timestamp when revoked
    created_at INTEGER NOT NULL,
    FOREIGN KEY (inbox_id) REFERENCES inboxes(inbox_id),
    FOREIGN KEY (claimed_by_user_id) REFERENCES users(id)
);

-- Index for finding shares by inbox (for checking multiple shares per inbox)
CREATE INDEX IF NOT EXISTS idx_share_tokens_inbox ON share_tokens(inbox_id);

-- Index for finding user's claimed shares (for GET /shares/mine)
CREATE INDEX IF NOT EXISTS idx_share_tokens_claimed_by ON share_tokens(claimed_by_user_id);
