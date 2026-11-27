-- Migration 010: Add encrypted_signing_private_key to users table
-- Date: 2026-02-04
-- Purpose: Store user's Ed25519 signing private key wrapped with master key
--
-- Design: This completes the signing key pair storage. Users already have
-- signing_public_key stored (migration 004). The private key is needed so
-- users can sign video chunks after login.
--
-- Security: The signing private key is wrapped with the user's master key
-- (derived from password via Argon2id). Server never sees plaintext key.
-- Client unwraps after login using derived master key.
--
-- Format: AES-256-GCM encrypted, Base64 encoded
-- Contents: Ed25519 signing private key (64 bytes seed + public, or 32 bytes seed)
--
-- Backwards compatibility: Column is nullable for legacy accounts that were
-- created before signing keys were required. App will prompt for key
-- regeneration on these accounts.

ALTER TABLE users ADD COLUMN encrypted_signing_private_key TEXT;
