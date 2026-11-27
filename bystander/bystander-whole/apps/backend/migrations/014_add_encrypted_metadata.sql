-- Migration 014: Add encrypted metadata column for per-video GPS + thumbnail
-- This column stores an opaque encrypted blob (AES-256-GCM with library key)
-- Server never decrypts it; client decrypts for display
ALTER TABLE videos ADD COLUMN encrypted_metadata TEXT;
