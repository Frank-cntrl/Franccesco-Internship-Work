-- Migration 013: Library Sharing
-- Creates tables for the new library sharing system (replaces per-video inbox sharing)
--
-- PRIVACY MODEL:
-- The library sharing system provides whole-library access via a single share link.
-- The server stores:
--   - shares: token, owner_id, encrypted_blob (opaque), credential_hash (opaque)
--   - account_manifests: encrypted blob per user (opaque)
--
-- The server CANNOT see:
--   - Library keys (encrypted in the blob)
--   - Share secrets (never transmitted; embedded in URL fragment)
--   - Manifest contents (encrypted with user's master key)
--   - Who the recipient is (no identity stored until claim)
--
-- See docs/specs/LIBRARY-SHARING-SPEC.md for full design.

-- New shares table for library sharing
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

-- Add library_key generation flag to users
ALTER TABLE users ADD COLUMN has_library_key INTEGER DEFAULT 0;

-- Add wrapped_library_key column to videos (AM1)
-- This stores the video key wrapped with the user's library key,
-- enabling shared-library recipients to decrypt videos.
ALTER TABLE videos ADD COLUMN wrapped_library_key TEXT;
