-- Migration 004: Add signing_public_key to users table
-- Date: 2026-02-02
-- Purpose: Store user's Ed25519 signing public key for chunk signature verification

-- Add signing_public_key column to users table
ALTER TABLE users ADD COLUMN signing_public_key TEXT;

-- Comment: This is the user's Ed25519 public key (32 bytes, Base64 encoded)
-- Used to verify chunk signatures on the backend
-- Unlike public_key (X25519 for encryption), this is specifically for signing
