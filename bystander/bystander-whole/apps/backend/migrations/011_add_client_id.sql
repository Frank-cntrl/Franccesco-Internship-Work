-- Add client_id column to videos table
-- This stores the client-generated video ID for key matching
-- The client stores encryption keys by client_id, not server-assigned UUID

ALTER TABLE videos ADD COLUMN client_id TEXT;

-- Create index for lookup by client_id
CREATE INDEX IF NOT EXISTS idx_videos_client_id ON videos(client_id);
