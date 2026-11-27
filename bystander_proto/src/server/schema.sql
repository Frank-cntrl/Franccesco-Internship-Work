CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(100) NOT NULL,
  push_subscription JSONB,
  deadman_interval_hours INTEGER DEFAULT 24,
  last_checkin TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE contacts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contact_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  name VARCHAR(100) NOT NULL,
  phone VARCHAR(20),
  email VARCHAR(255),
  is_app_user BOOLEAN DEFAULT FALSE,
  invite_token UUID DEFAULT uuid_generate_v4(),
  invite_accepted BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE video_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'recording',
  chunk_count INTEGER DEFAULT 0,
  started_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  CHECK (status IN ('recording', 'complete', 'wiped'))
);

CREATE TABLE session_contacts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES video_sessions(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  download_status VARCHAR(20) NOT NULL DEFAULT 'pending',
  downloaded_at TIMESTAMPTZ,
  notified_at TIMESTAMPTZ,
  CHECK (download_status IN ('pending', 'notified', 'downloaded')),
  UNIQUE(session_id, contact_id)
);

CREATE INDEX idx_contacts_owner ON contacts(owner_id);
CREATE INDEX idx_sessions_owner ON video_sessions(owner_id);
CREATE INDEX idx_session_contacts_session ON session_contacts(session_id);
CREATE INDEX idx_session_contacts_status ON session_contacts(download_status);
CREATE INDEX idx_users_last_checkin ON users(last_checkin);
