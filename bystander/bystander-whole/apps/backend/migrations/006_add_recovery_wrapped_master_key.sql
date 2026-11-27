-- Migration 006: Add recovery_wrapped_master_key to users table
-- Date: 2026-02-03
-- Purpose: Enable key recovery during password reset (Task #94)
--
-- The recovery_wrapped_master_key field stores the user's master key
-- encrypted with their recovery key. This allows:
-- 1. Password reset without losing access to old videos
-- 2. Device recovery using only the recovery key
--
-- Flow:
-- - Signup: Client wraps master key with recovery key, sends to server
-- - Recovery: Server returns wrapped master key when recovery key verified
-- - Reset: Client unwraps old master key, re-wraps with new password

ALTER TABLE users ADD COLUMN recovery_wrapped_master_key TEXT;

-- Update schema version comment
-- Version: 2.2.0
