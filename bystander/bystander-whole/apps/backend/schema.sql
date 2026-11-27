-- Witness Backend Database Schema
-- Cloudflare D1 (SQLite)
-- Version: 3.0.0
-- Updated: 2026-02-11
-- Note: Deprecated social graph tables (invites, contacts, shares) removed in migration 005
-- Note: D5=A columns, contact_backups table, push_token removed in migration 016
-- Note: D20 PIN, D26 pin_sessions, D27 recovery_sessions, D28 per-video keys added in migration 016

-- ============================================================================
-- CORE USER & VIDEO TABLES
-- ============================================================================

-- Users table
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,              -- UUID
    email TEXT UNIQUE NOT NULL,
    email_verified INTEGER DEFAULT 0, -- Boolean (0/1)
    password_hash TEXT NOT NULL,      -- Argon2id or PBKDF2 hash
    signing_public_key TEXT,          -- Base64 encoded Ed25519 public key (for chunk signatures)
    x25519_pubkey TEXT,               -- Base64 encoded X25519 public key (device key, D16)
    encrypted_pin TEXT,               -- iOS only; encrypted for PIN verification
    recovery_key_hash TEXT,           -- SHA-256 hash of recovery key (for account recovery)
    recovery_wrapped_master_key TEXT, -- Master key wrapped with recovery key (for password reset)
    pin_hash TEXT,                    -- D20: server-verified PIN hash
    pin_attempts INTEGER DEFAULT 0,   -- D20: failed PIN attempts counter
    pin_locked_until INTEGER,         -- D20: Unix timestamp ms when PIN lockout expires
    reset_token_hash TEXT,            -- D27: HKDF-derived reset token hash (PIN lockout recovery)
    blob_auth_token_hash TEXT,        -- D27: HKDF-derived blob auth token hash (new-device blob auth)
    library_key_blob TEXT,            -- D6: encrypted library key blob for recovery
    contact_backup_blob TEXT,         -- D6: encrypted contact list blob for recovery
    contact_backup_version INTEGER DEFAULT 0, -- D6: version counter for contact backup
    storage_used_bytes INTEGER DEFAULT 0,
    created_at INTEGER NOT NULL,      -- Unix timestamp ms
    updated_at INTEGER NOT NULL
);

-- Index for email lookups (login)
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- Refresh tokens for session management with rotation support
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id TEXT PRIMARY KEY,              -- Token ID (used as the token value)
    user_id TEXT NOT NULL,
    token_family TEXT NOT NULL,       -- Groups tokens from same login session
    expires_at INTEGER NOT NULL,      -- Unix timestamp ms
    created_at INTEGER NOT NULL,
    revoked_at INTEGER,               -- Set when token is revoked (logout)
    replaced_by TEXT,                 -- ID of token that replaced this one
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (replaced_by) REFERENCES refresh_tokens(id)
);

-- Index for refresh token user lookups
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);

-- Index for token family lookups (for breach detection)
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_token_family ON refresh_tokens(token_family);

-- PIN sessions for area-gate authentication (D26)
-- 256-bit opaque random token, 5-min idle timeout, server-enforced
CREATE TABLE IF NOT EXISTS pin_sessions (
    session_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,         -- SHA-256 hash of session token
    created_at INTEGER NOT NULL,      -- Unix timestamp ms
    last_activity INTEGER NOT NULL,   -- Unix timestamp ms (idle timeout check)
    invalidated_at INTEGER            -- Set when session is invalidated
);

CREATE INDEX IF NOT EXISTS idx_pin_sessions_user_id ON pin_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_pin_sessions_token_hash ON pin_sessions(token_hash);

-- Recovery sessions for PIN lockout recovery (D27)
-- HKDF commitment scheme: client proves knowledge of reset_token
CREATE TABLE IF NOT EXISTS recovery_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,         -- SHA-256 hash of recovery session token
    created_at INTEGER NOT NULL,      -- Unix timestamp ms
    expires_at INTEGER,               -- Unix timestamp ms (5-min TTL)
    invalidated_at INTEGER            -- Set when session is invalidated
);

CREATE INDEX IF NOT EXISTS idx_recovery_sessions_user_id ON recovery_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_recovery_sessions_token_hash ON recovery_sessions(token_hash);

-- Recovery tokens for password reset flow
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

-- Videos metadata
CREATE TABLE IF NOT EXISTS videos (
    id TEXT PRIMARY KEY,              -- UUID
    user_id TEXT NOT NULL,            -- Who recorded
    status TEXT NOT NULL DEFAULT 'recording',  -- 'recording', 'uploading', 'complete', 'failed'
    total_chunks INTEGER,             -- Total chunk count (set when complete)
    client_id TEXT,                   -- Client-generated video ID for key matching
    wrapped_video_key TEXT,           -- D28: per-video random key wrapped by library_key
    encrypted_metadata TEXT,          -- AES-256-GCM encrypted GPS + thumbnail blob
    created_at INTEGER NOT NULL,
    completed_at INTEGER,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Index for client_id lookup
CREATE INDEX IF NOT EXISTS idx_videos_client_id ON videos(client_id);

-- Index for user's videos
CREATE INDEX IF NOT EXISTS idx_videos_user_id ON videos(user_id);

-- Chunks tracking (for resume capability)
CREATE TABLE IF NOT EXISTS chunks (
    id TEXT PRIMARY KEY,              -- UUID
    video_id TEXT NOT NULL,
    chunk_index INTEGER NOT NULL,
    blob_key TEXT NOT NULL,           -- R2 object key
    size_bytes INTEGER NOT NULL,
    uploaded_at INTEGER NOT NULL,
    FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE,
    UNIQUE(video_id, chunk_index)
);

-- Index for video chunks lookup
CREATE INDEX IF NOT EXISTS idx_chunks_video_id ON chunks(video_id);

-- ============================================================================
-- ANONYMOUS INBOX SYSTEM (D24-D28)
-- ============================================================================
--
-- PRIVACY MODEL:
-- The anonymous inbox system protects the social graph from subpoena.
--
-- What we store:
--   - inboxes: random inbox_id + capability tokens (we DON'T know who owns this)
--   - video_inbox: which videos were shared to which inboxes
--   - inbox_downloads: which inboxes downloaded which videos
--   - contact_backup_blob on users: encrypted blob of contact list (we CAN'T read this)
--
-- What we DON'T store:
--   - user -> contact relationships (stored only on user's device)
--   - contact names, emails, or phone numbers
--   - who owns which inbox
--
-- Under subpoena, we can reveal:
--   - Alice has an account
--   - Alice uploaded N videos
--   - Videos were shared to inbox X, Y, Z
--
-- We CANNOT reveal:
--   - Alice shared with Bob, Carol, Dave
--   - Who owns inbox X, Y, or Z
--   - Contact names or relationships
--
-- See DECISION-LOG.md D12, D24-D28 for full rationale.
-- ============================================================================

-- Anonymous inboxes (D24)
-- Each trusted contact relationship creates one inbox (D26: one inbox per contact)
-- The inbox_id is random; we don't know which user owns it
-- Capability model: locator for discovery, access_secret for auth, revoke_token for revocation
CREATE TABLE IF NOT EXISTS inboxes (
    id TEXT PRIMARY KEY,              -- Random UUID (generated by sender's app)
    revoke_token_hash TEXT,           -- Hash of revocation token (sender holds plaintext)
    access_secret_hash TEXT,          -- Hash of access secret (recipient holds plaintext)
    x25519_pubkey TEXT,               -- Recipient's X25519 public key for key wrapping
    locator TEXT,                     -- Unique locator for inbox discovery
    claimed INTEGER DEFAULT 0,        -- Whether recipient has claimed this inbox
    created_at INTEGER NOT NULL,      -- Unix timestamp ms
    revoked_at INTEGER,               -- Set when inbox is revoked (soft delete)
    last_checked_at INTEGER           -- Last time recipient polled this inbox
);

-- Index for locator-based inbox discovery (unique, sparse)
CREATE UNIQUE INDEX IF NOT EXISTS idx_inboxes_locator ON inboxes(locator) WHERE locator IS NOT NULL;

-- Video-to-inbox mapping (D24)
-- When a user shares a video, it gets linked to their contacts' inboxes
-- contact_wrapped_key: video encryption key wrapped with inbox-specific key
CREATE TABLE IF NOT EXISTS video_inbox (
    id TEXT PRIMARY KEY,              -- UUID
    video_id TEXT NOT NULL,           -- Which video
    inbox_id TEXT NOT NULL,           -- Which inbox can access it
    contact_wrapped_key TEXT NOT NULL, -- Video key wrapped for this inbox
    metadata_blob TEXT,               -- Encrypted sharer name metadata (AES-256-GCM)
    created_at INTEGER NOT NULL,      -- Unix timestamp ms
    FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE,
    FOREIGN KEY (inbox_id) REFERENCES inboxes(id) ON DELETE CASCADE,
    UNIQUE(video_id, inbox_id)        -- Each video shared to each inbox once
);

-- Index for inbox polling (recipient fetches their videos)
CREATE INDEX IF NOT EXISTS idx_video_inbox_inbox_id ON video_inbox(inbox_id);

-- Index for video shares lookup (list all inboxes a video was shared to)
CREATE INDEX IF NOT EXISTS idx_video_inbox_video_id ON video_inbox(video_id);

-- Download tracking per inbox (D27)
-- Tracks when an inbox fetched a video (for sender awareness)
-- We know "inbox X downloaded video Y" but NOT "Bob downloaded video Y"
CREATE TABLE IF NOT EXISTS inbox_downloads (
    id TEXT PRIMARY KEY,              -- UUID
    inbox_id TEXT NOT NULL,           -- Which inbox downloaded
    video_id TEXT NOT NULL,           -- Which video was downloaded
    fetched_at INTEGER NOT NULL,      -- Unix timestamp ms
    FOREIGN KEY (inbox_id) REFERENCES inboxes(id) ON DELETE CASCADE,
    FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE,
    UNIQUE(inbox_id, video_id)        -- Track first download only
);

-- Index for inbox download history
CREATE INDEX IF NOT EXISTS idx_inbox_downloads_inbox_id ON inbox_downloads(inbox_id);

-- Index for video download status
CREATE INDEX IF NOT EXISTS idx_inbox_downloads_video_id ON inbox_downloads(video_id);

-- ============================================================================
-- WEB VIEWER SHARE TOKENS (Task #54)
-- ============================================================================
--
-- SECURITY MODEL:
-- Share tokens use invitation-based claiming where the sender specifies
-- the recipient's email upfront. This prevents link interception attacks.
--
-- What we store:
--   - share_token id (UUID, used in share URL)
--   - inbox_id (links to the anonymous inbox)
--   - recipient_email_hash: HMAC-SHA256(server_secret, lowercase(email))
--   - claim status (claimed_by_user_id, claimed_at)
--   - revocation status (revoked_at)
--
-- What we DON'T store:
--   - Plaintext recipient email (only HMAC hash)
--   - Sharer identity (that's in encrypted video metadata)
--
-- The HMAC with server secret prevents rainbow table attacks on email hashes.
-- See docs/architecture/048-web-viewer-auth-design.md for full design.
-- ============================================================================

-- Share tokens for web viewer access
CREATE TABLE IF NOT EXISTS share_tokens (
    id TEXT PRIMARY KEY,                    -- UUID (token in URL)
    inbox_id TEXT NOT NULL,                 -- Links to inboxes table
    recipient_email_hash TEXT NOT NULL,     -- HMAC-SHA256(secret, lowercase(email))
    claimed_by_user_id TEXT,                -- User who claimed (null until claimed)
    claimed_at INTEGER,                     -- Unix timestamp when claimed
    revoked_at INTEGER,                     -- Unix timestamp when revoked
    created_at INTEGER NOT NULL,
    FOREIGN KEY (inbox_id) REFERENCES inboxes(id),
    FOREIGN KEY (claimed_by_user_id) REFERENCES users(id)
);

-- Index for finding shares by inbox
CREATE INDEX IF NOT EXISTS idx_share_tokens_inbox ON share_tokens(inbox_id);

-- Index for finding user's claimed shares
CREATE INDEX IF NOT EXISTS idx_share_tokens_claimed_by ON share_tokens(claimed_by_user_id);

-- Index for email hash match optimization (shares.ts direct SQL query)
CREATE INDEX IF NOT EXISTS idx_share_tokens_email_hash ON share_tokens(recipient_email_hash, revoked_at);

-- ============================================================================
-- LIBRARY SHARING (Migration 013)
-- ============================================================================

-- Library shares table (whole-library access via single share link)
CREATE TABLE IF NOT EXISTS shares (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    token TEXT UNIQUE NOT NULL,
    owner_id TEXT NOT NULL REFERENCES users(id),
    encrypted_blob TEXT NOT NULL,
    claimed INTEGER DEFAULT 0,
    revoked INTEGER DEFAULT 0,
    credential_hash TEXT,
    push_tokens TEXT DEFAULT '[]',
    created_at TEXT DEFAULT (datetime('now')),
    expires_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_shares_token ON shares(token);
CREATE INDEX IF NOT EXISTS idx_shares_owner ON shares(owner_id);
CREATE INDEX IF NOT EXISTS idx_shares_credential ON shares(credential_hash);

-- Account manifests table (encrypted blob per user)
CREATE TABLE IF NOT EXISTS account_manifests (
    user_id TEXT PRIMARY KEY REFERENCES users(id),
    encrypted_manifest TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
);

-- ============================================================================
-- DEPRECATED TABLES - REMOVED
-- ============================================================================
--
-- The following tables were removed in migration 005:
-- - invites (pending contact invitations)
-- - contacts (contact relationships)
-- - shares (video shares to contact user IDs)
--
-- These were from the original design where we stored the social graph.
-- They have been replaced by the anonymous inbox system (video_inbox, inboxes)
-- which provides privacy-preserving video sharing.
--
-- The following table was removed in migration 016:
-- - contact_backups (replaced by contact_backup_blob column on users)
--
-- The following columns were removed in migration 016:
-- - users.master_key_salt (D5=B: password protects zero key material)
-- - users.public_key (D5=B: no more password-derived X25519 keys)
-- - users.encrypted_private_key (D5=B: no more password-wrapped private keys)
-- - users.encrypted_signing_private_key (D5=B: signing key managed by Rust vault)
-- - inboxes.push_token (deferred to notification relay service at beta)
--
-- See migration 005_remove_deprecated_social_graph.sql for details.
-- See migration 016_d5b_cleanup_d20_pin.sql for D5/D20/D26/D27/D28 changes.
-- See DECISION-LOG.md D12, D24-D28 for rationale.
-- ============================================================================
