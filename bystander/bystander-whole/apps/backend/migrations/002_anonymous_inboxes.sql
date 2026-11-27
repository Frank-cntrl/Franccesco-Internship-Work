-- Anonymous Inbox Tables
-- Migration: 002_anonymous_inboxes
--
-- Design: Inboxes are anonymous - the server doesn't know who owns an inbox.
-- Users create inboxes client-side with a random ID, share via URL with inbox_id + key.
-- Recipients can register push tokens to receive notifications.
-- Videos are linked to inboxes via video_inbox_links, not directly to users.

-- Inboxes table
-- Stores anonymous inbox metadata
CREATE TABLE IF NOT EXISTS inboxes (
    inbox_id TEXT PRIMARY KEY,        -- Client-generated random ID (16-64 chars)
    active INTEGER DEFAULT 1,         -- Boolean: 1 = active, 0 = deactivated
    created_at INTEGER NOT NULL,      -- Unix timestamp ms
    deactivated_at INTEGER            -- Set when deactivated
);

-- Push tokens for inbox notifications
-- One token per inbox (recipient's device)
CREATE TABLE IF NOT EXISTS inbox_push_tokens (
    inbox_id TEXT PRIMARY KEY,        -- One token per inbox
    push_token TEXT NOT NULL,         -- APNS or FCM token
    platform TEXT NOT NULL,           -- 'apns' or 'fcm'
    registered_at INTEGER NOT NULL,   -- Unix timestamp ms
    FOREIGN KEY (inbox_id) REFERENCES inboxes(inbox_id) ON DELETE CASCADE
);

-- Links between videos and inboxes
-- When a video is shared to an inbox, a link is created
CREATE TABLE IF NOT EXISTS video_inbox_links (
    id TEXT PRIMARY KEY,              -- UUID
    video_id TEXT NOT NULL,           -- The shared video
    inbox_id TEXT NOT NULL,           -- The inbox it's shared to
    wrapped_key TEXT NOT NULL,        -- Video key wrapped for inbox recipient
    created_at INTEGER NOT NULL,      -- Unix timestamp ms
    FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE,
    FOREIGN KEY (inbox_id) REFERENCES inboxes(inbox_id) ON DELETE CASCADE,
    UNIQUE(video_id, inbox_id)        -- One link per video-inbox pair
);

-- Index for inbox video lookups
CREATE INDEX IF NOT EXISTS idx_video_inbox_links_inbox_id ON video_inbox_links(inbox_id);

-- Index for video's inbox shares
CREATE INDEX IF NOT EXISTS idx_video_inbox_links_video_id ON video_inbox_links(video_id);

-- Download/access log for inboxes
-- Privacy-preserving: stores hashed IPs, not raw IPs
-- Used for detecting abuse patterns
CREATE TABLE IF NOT EXISTS inbox_downloads (
    id TEXT PRIMARY KEY,              -- UUID
    inbox_id TEXT NOT NULL,           -- Which inbox was accessed
    ip_hash TEXT NOT NULL,            -- SHA-256 hash of IP + daily salt (truncated)
    downloaded_at INTEGER NOT NULL,   -- Unix timestamp ms
    FOREIGN KEY (inbox_id) REFERENCES inboxes(inbox_id) ON DELETE CASCADE
);

-- Index for inbox access history
CREATE INDEX IF NOT EXISTS idx_inbox_downloads_inbox_id ON inbox_downloads(inbox_id);

-- Index for abuse detection (by IP hash over time)
CREATE INDEX IF NOT EXISTS idx_inbox_downloads_ip_hash ON inbox_downloads(ip_hash);
