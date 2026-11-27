-- Migration 007: Add master_key_salt to users table
-- Date: 2026-02-03
-- Purpose: Store salt for Argon2id password-derived master key
--
-- The master_key_salt is used with Argon2id to derive the master key
-- from the user's password. This enables client-side key derivation
-- for the zero-knowledge encryption architecture.

ALTER TABLE users ADD COLUMN master_key_salt TEXT;
