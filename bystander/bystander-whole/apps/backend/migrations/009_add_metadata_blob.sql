-- Migration 009: Add metadata_blob column to video_inbox_links
-- Date: 2026-02-04
-- Purpose: Store encrypted sharer name metadata for web viewer display
--
-- Design: The metadata_blob contains AES-256-GCM encrypted JSON with sharer's
-- display name. Encrypted with inbox_key (derived from video key).
-- See docs/architecture/048-web-viewer-auth-design.md for full design.
--
-- Format: nonce (12 bytes) || ciphertext (includes 16-byte GCM auth tag)
-- Encoded as base64 for storage.
--
-- Privacy: Server never sees plaintext - only the recipient can decrypt.

ALTER TABLE video_inbox ADD COLUMN metadata_blob TEXT;
