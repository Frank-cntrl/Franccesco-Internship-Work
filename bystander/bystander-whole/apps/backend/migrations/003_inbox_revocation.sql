-- Inbox Revocation Support
-- Migration: 003_inbox_revocation
--
-- Adds revoked_at timestamp to inboxes table for tracking when an inbox was revoked.
-- This supplements the existing active flag with precise timing information.

-- Add revoked_at column to inboxes
ALTER TABLE inboxes ADD COLUMN revoked_at INTEGER;

-- Update schema comment: revoked_at is set when inbox is revoked (DELETE endpoint)
-- This allows tracking when revocation occurred for audit purposes.
