-- Migration 014: Waitlist tables for marketing site
-- Created: 2026-02-05

-- Beta waitlist signups
CREATE TABLE IF NOT EXISTS waitlist (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  created_at INTEGER NOT NULL,
  source TEXT
);

-- Organization partnership inquiries
CREATE TABLE IF NOT EXISTS organization_inquiries (
  id TEXT PRIMARY KEY,
  org_name TEXT NOT NULL,
  org_size TEXT,
  contact_name TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT,
  interest TEXT,
  created_at INTEGER NOT NULL
);

-- Index for admin queries
CREATE INDEX IF NOT EXISTS idx_waitlist_created_at ON waitlist(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_organization_inquiries_created_at ON organization_inquiries(created_at DESC);
