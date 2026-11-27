-- Remove Deprecated Social Graph Tables
-- Migration: 005_remove_deprecated_social_graph
--
-- Context:
-- The database schema included three tables from the original "social graph" design:
-- 1. invites - Pending contact invitations
-- 2. contacts - Contact relationships (user_id -> contact_user_id)
-- 3. shares - Video shares to contact user IDs
--
-- These tables were replaced by the anonymous inbox system (migrations 002-004)
-- which provides privacy-preserving video sharing without exposing the social graph.
--
-- Old design risk: Under subpoena, could reveal "Alice shared with Bob, Carol"
-- New design: Only reveal that videos were shared to anonymous inbox IDs
--
-- This migration removes the deprecated tables to:
-- 1. Reduce attack surface (fewer tables with social graph data)
-- 2. Simplify schema maintenance
-- 3. Enforce use of new privacy-preserving design
--
-- IMPORTANT: Before running this migration:
-- - Verify no application code uses these tables
-- - Migrate any legacy data (if needed) to anonymous inbox system
-- - Review the DECISION-LOG.md for rationale (D12, D24-D28)
-- ============================================================================

-- Drop deprecated indices (dropped automatically when tables drop)
-- But listed here for clarity:
-- - idx_invites_invite_code
-- - idx_invites_user_id
-- - idx_contacts_user_id
-- - idx_contacts_contact_user_id
-- - idx_shares_contact_user_id
-- - idx_shares_video_id

-- Drop shares table (depends on contacts.user_id via FOREIGN KEY)
DROP TABLE IF EXISTS shares;

-- Drop contacts table (depends on invites.id via FOREIGN KEY)
DROP TABLE IF EXISTS contacts;

-- Drop invites table (root of the dependency chain)
DROP TABLE IF EXISTS invites;
