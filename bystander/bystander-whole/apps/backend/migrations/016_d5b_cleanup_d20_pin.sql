-- D5=B Cleanup + D20 PIN Area-Gate + D26/D27 Session/Recovery Tokens + D28 Per-Video Keys
-- Migration: 016_d5b_cleanup_d20_pin
--
-- Context:
-- Architecture decisions D5, D20, D26, D27, D28 locked. This migration aligns
-- the database schema with the final crypto/auth model:
--
-- D5=B: Password protects zero key material. Drop D5=A columns (master_key_salt,
--   encrypted_private_key, encrypted_signing_private_key, public_key).
-- D20: PIN area-gate model. Add pin_hash, pin_attempts, pin_locked_until to users.
-- D26: PIN session tokens. Create pin_sessions table.
-- D27: HKDF-derived recovery/blob-auth tokens. Add columns + recovery_sessions table.
-- D28: Per-video random keys (wrapped by library_key). Add wrapped_video_key to videos.
-- D6: Recovery blob columns on users (library_key_blob, contact_backup_blob).
-- D16: Device key column (x25519_pubkey on users).
-- Inbox capability model: locator, access_secret_hash, revoke_token_hash, claimed.
-- Remove push_token from inboxes (deferred to notification relay at beta).
-- Rename wrapped_key -> contact_wrapped_key in video_inbox.
--
-- Requires SQLite 3.35.0+ for DROP COLUMN (Cloudflare D1 supports this).
-- ============================================================================

-- Section 1: DROP D5=A columns from users
ALTER TABLE users DROP COLUMN master_key_salt;
ALTER TABLE users DROP COLUMN encrypted_private_key;
ALTER TABLE users DROP COLUMN encrypted_signing_private_key;
ALTER TABLE users DROP COLUMN public_key;

-- Section 2: DROP obsolete tables
DROP TABLE IF EXISTS contact_backups;

-- Section 3: ADD D20 PIN columns to users
ALTER TABLE users ADD COLUMN pin_hash TEXT;
ALTER TABLE users ADD COLUMN pin_attempts INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN pin_locked_until INTEGER;

-- Section 4: CREATE pin_sessions table (D26)
CREATE TABLE IF NOT EXISTS pin_sessions (
    session_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_activity INTEGER NOT NULL,
    invalidated_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_pin_sessions_user_id ON pin_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_pin_sessions_token_hash ON pin_sessions(token_hash);

-- Section 5: ADD D27 recovery token columns to users
ALTER TABLE users ADD COLUMN reset_token_hash TEXT;
ALTER TABLE users ADD COLUMN blob_auth_token_hash TEXT;

-- Section 6: CREATE recovery_sessions table (D27)
CREATE TABLE IF NOT EXISTS recovery_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER,
    invalidated_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_recovery_sessions_user_id ON recovery_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_recovery_sessions_token_hash ON recovery_sessions(token_hash);

-- Section 7: ADD D16 device key column
-- signing_public_key already exists (migration 004) — NO-OP for that column
ALTER TABLE users ADD COLUMN x25519_pubkey TEXT;

-- Section 8: ADD D6 recovery blob columns to users
ALTER TABLE users ADD COLUMN library_key_blob TEXT;
ALTER TABLE users ADD COLUMN contact_backup_blob TEXT;
ALTER TABLE users ADD COLUMN contact_backup_version INTEGER DEFAULT 0;

-- Section 9: ADD D28 per-video wrapped key
ALTER TABLE videos ADD COLUMN wrapped_video_key TEXT;

-- Section 10: UPDATE inboxes table (capability model)
ALTER TABLE inboxes ADD COLUMN revoke_token_hash TEXT;
ALTER TABLE inboxes ADD COLUMN access_secret_hash TEXT;
ALTER TABLE inboxes ADD COLUMN x25519_pubkey TEXT;
ALTER TABLE inboxes ADD COLUMN locator TEXT;
ALTER TABLE inboxes ADD COLUMN claimed INTEGER DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS idx_inboxes_locator ON inboxes(locator) WHERE locator IS NOT NULL;

DROP INDEX IF EXISTS idx_inboxes_push_token;
ALTER TABLE inboxes DROP COLUMN push_token;

-- Section 11: RENAME video_inbox column
ALTER TABLE video_inbox RENAME COLUMN wrapped_key TO contact_wrapped_key;

-- Section 12: ADD missing indexes
CREATE INDEX IF NOT EXISTS idx_share_tokens_email_hash ON share_tokens(recipient_email_hash, revoked_at);
