import { Pool, QueryResult, QueryResultRow } from "pg";

const connString = process.env.DATABASE_URL;
console.log("DATABASE_URL set:", !!connString);
console.log("DATABASE_URL starts with:", connString?.substring(0, 15));

const pool = new Pool({
  connectionString: connString,
  ssl: { rejectUnauthorized: false },
});

export async function query<T extends QueryResultRow = any>(
  text: string,
  params?: any[]
): Promise<QueryResult<T>> {
  return pool.query(text, params);
}

export async function getOne<T = any>(
  text: string,
  params?: any[]
): Promise<T | null> {
  const result = await pool.query(text, params);
  return result.rows[0] ?? null;
}

export async function getMany<T = any>(
  text: string,
  params?: any[]
): Promise<T[]> {
  const result = await pool.query(text, params);
  return result.rows;
}

export { pool };

// Auto-create tables on startup if they don't exist
export async function initializeDatabase(): Promise<void> {
  await pool.query(`
    CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      display_name VARCHAR(100) NOT NULL,
      push_subscription JSONB,
      deadman_interval_hours INTEGER DEFAULT 24,
      last_checkin TIMESTAMPTZ DEFAULT NOW(),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS contacts (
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

    CREATE TABLE IF NOT EXISTS video_sessions (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status VARCHAR(20) NOT NULL DEFAULT 'recording',
      chunk_count INTEGER DEFAULT 0,
      started_at TIMESTAMPTZ DEFAULT NOW(),
      completed_at TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS session_contacts (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      session_id UUID NOT NULL REFERENCES video_sessions(id) ON DELETE CASCADE,
      contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      download_status VARCHAR(20) NOT NULL DEFAULT 'pending',
      downloaded_at TIMESTAMPTZ,
      notified_at TIMESTAMPTZ,
      UNIQUE(session_id, contact_id)
    );
  `);
  console.log("Database tables initialized");
}
