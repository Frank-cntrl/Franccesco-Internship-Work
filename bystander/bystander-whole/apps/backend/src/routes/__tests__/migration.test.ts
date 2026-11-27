/**
 * Migration 016 Verification Tests
 *
 * Verifies that the schema changes from migration 016_d5b_cleanup_d20_pin.sql
 * are correctly reflected in the codebase:
 *
 * 1. New columns exist in schema.sql
 * 2. New tables exist (pin_sessions, recovery_sessions)
 * 3. Dropped columns are absent from schema.sql
 * 4. Dropped tables are absent from schema.sql
 * 5. Column renames are reflected (wrapped_key -> contact_wrapped_key)
 * 6. POST /auth/signup accepts new J0 fields
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Read schema.sql once for all tests
const schemaPath = resolve(__dirname, '../../../schema.sql');
const schema = readFileSync(schemaPath, 'utf-8');

// Read migration file for reference
const migrationPath = resolve(__dirname, '../../../migrations/016_d5b_cleanup_d20_pin.sql');
const migration = readFileSync(migrationPath, 'utf-8');

describe('Migration 016: Schema Verification', () => {
  describe('New columns on users table', () => {
    it('has pin_hash column (D20)', () => {
      expect(schema).toContain('pin_hash TEXT');
    });

    it('has pin_attempts column (D20)', () => {
      expect(schema).toContain('pin_attempts INTEGER DEFAULT 0');
    });

    it('has pin_locked_until column (D20)', () => {
      expect(schema).toContain('pin_locked_until INTEGER');
    });

    it('has reset_token_hash column (D27)', () => {
      expect(schema).toContain('reset_token_hash TEXT');
    });

    it('has blob_auth_token_hash column (D27)', () => {
      expect(schema).toContain('blob_auth_token_hash TEXT');
    });

    it('has x25519_pubkey column (D16)', () => {
      expect(schema).toContain('x25519_pubkey TEXT');
    });

    it('has library_key_blob column (D6)', () => {
      expect(schema).toContain('library_key_blob TEXT');
    });

    it('has contact_backup_blob column (D6)', () => {
      expect(schema).toContain('contact_backup_blob TEXT');
    });

    it('has contact_backup_version column (D6)', () => {
      expect(schema).toContain('contact_backup_version INTEGER DEFAULT 0');
    });
  });

  describe('New tables', () => {
    it('pin_sessions table exists (D26)', () => {
      expect(schema).toContain('CREATE TABLE IF NOT EXISTS pin_sessions');
    });

    it('pin_sessions has required columns', () => {
      expect(schema).toContain('session_id TEXT PRIMARY KEY');
      // token_hash appears in multiple tables, check within pin_sessions context
      expect(schema).toMatch(/pin_sessions[\s\S]*?token_hash TEXT NOT NULL/);
      expect(schema).toMatch(/pin_sessions[\s\S]*?last_activity INTEGER NOT NULL/);
      expect(schema).toMatch(/pin_sessions[\s\S]*?invalidated_at INTEGER/);
    });

    it('recovery_sessions table exists (D27)', () => {
      expect(schema).toContain('CREATE TABLE IF NOT EXISTS recovery_sessions');
    });

    it('recovery_sessions has required columns', () => {
      expect(schema).toMatch(/recovery_sessions[\s\S]*?token_hash TEXT NOT NULL/);
      expect(schema).toMatch(/recovery_sessions[\s\S]*?invalidated_at INTEGER/);
    });
  });

  describe('New column on videos table', () => {
    it('has wrapped_video_key column (D28)', () => {
      expect(schema).toContain('wrapped_video_key TEXT');
    });
  });

  describe('New columns on inboxes table', () => {
    it('has revoke_token_hash column', () => {
      expect(schema).toContain('revoke_token_hash TEXT');
    });

    it('has access_secret_hash column', () => {
      expect(schema).toContain('access_secret_hash TEXT');
    });

    it('has locator column', () => {
      expect(schema).toContain('locator TEXT');
    });

    it('has claimed column', () => {
      expect(schema).toContain('claimed INTEGER DEFAULT 0');
    });

    it('has locator index instead of push_token index', () => {
      expect(schema).toContain('idx_inboxes_locator');
      expect(schema).not.toMatch(/CREATE\s+INDEX.*idx_inboxes_push_token/);
    });
  });

  describe('Column rename: wrapped_key -> contact_wrapped_key', () => {
    it('video_inbox table uses contact_wrapped_key', () => {
      // Match within the video_inbox CREATE TABLE block
      expect(schema).toMatch(/video_inbox[\s\S]*?contact_wrapped_key TEXT NOT NULL/);
    });

    it('video_inbox table does not use old wrapped_key column name', () => {
      // Extract the video_inbox CREATE TABLE block and verify no bare wrapped_key
      const videoInboxMatch = schema.match(
        /CREATE TABLE IF NOT EXISTS video_inbox\s*\([^;]+\)/
      );
      expect(videoInboxMatch).not.toBeNull();
      const videoInboxDDL = videoInboxMatch![0];
      // Should have contact_wrapped_key but not bare wrapped_key
      expect(videoInboxDDL).toContain('contact_wrapped_key');
      expect(videoInboxDDL).not.toMatch(/\bwrapped_key\b(?!.*contact_wrapped_key)/);
    });
  });

  describe('Dropped columns (D5=B cleanup)', () => {
    it('users table does not have master_key_salt', () => {
      // Extract users CREATE TABLE block
      const usersMatch = schema.match(
        /CREATE TABLE IF NOT EXISTS users\s*\([^;]+\)/
      );
      expect(usersMatch).not.toBeNull();
      const usersDDL = usersMatch![0];
      expect(usersDDL).not.toContain('master_key_salt');
    });

    it('users table does not have public_key as column', () => {
      const usersMatch = schema.match(
        /CREATE TABLE IF NOT EXISTS users\s*\([^;]+\)/
      );
      expect(usersMatch).not.toBeNull();
      const usersDDL = usersMatch![0];
      // Should not have standalone public_key column (signing_public_key and x25519_pubkey are OK)
      expect(usersDDL).not.toMatch(/^\s+public_key\s+TEXT/m);
    });

    it('users table does not have encrypted_private_key', () => {
      const usersMatch = schema.match(
        /CREATE TABLE IF NOT EXISTS users\s*\([^;]+\)/
      );
      expect(usersMatch).not.toBeNull();
      const usersDDL = usersMatch![0];
      expect(usersDDL).not.toContain('encrypted_private_key');
    });

    it('users table does not have encrypted_signing_private_key', () => {
      const usersMatch = schema.match(
        /CREATE TABLE IF NOT EXISTS users\s*\([^;]+\)/
      );
      expect(usersMatch).not.toBeNull();
      const usersDDL = usersMatch![0];
      expect(usersDDL).not.toContain('encrypted_signing_private_key');
    });
  });

  describe('Dropped tables', () => {
    it('contact_backups table does not exist', () => {
      expect(schema).not.toContain('CREATE TABLE IF NOT EXISTS contact_backups');
    });
  });

  describe('Dropped columns from inboxes', () => {
    it('inboxes table does not have push_token column', () => {
      const inboxesMatch = schema.match(
        /CREATE TABLE IF NOT EXISTS inboxes\s*\([^;]+\)/
      );
      expect(inboxesMatch).not.toBeNull();
      const inboxesDDL = inboxesMatch![0];
      expect(inboxesDDL).not.toContain('push_token');
    });
  });
});

describe('Migration 016: DDL File Verification', () => {
  it('migration file exists and is non-empty', () => {
    expect(migration.length).toBeGreaterThan(0);
  });

  it('migration drops D5=A columns', () => {
    expect(migration).toContain('master_key_salt');
    expect(migration).toContain('encrypted_private_key');
    expect(migration).toContain('encrypted_signing_private_key');
    expect(migration).toContain('public_key');
  });

  it('migration drops contact_backups table', () => {
    expect(migration).toContain('DROP TABLE');
    expect(migration).toContain('contact_backups');
  });

  it('migration adds PIN columns', () => {
    expect(migration).toContain('pin_hash');
    expect(migration).toContain('pin_attempts');
    expect(migration).toContain('pin_locked_until');
  });

  it('migration creates pin_sessions table', () => {
    expect(migration).toContain('CREATE TABLE');
    expect(migration).toContain('pin_sessions');
  });

  it('migration creates recovery_sessions table', () => {
    expect(migration).toContain('recovery_sessions');
  });

  it('migration adds D27 token columns', () => {
    expect(migration).toContain('reset_token_hash');
    expect(migration).toContain('blob_auth_token_hash');
  });

  it('migration adds wrapped_video_key', () => {
    expect(migration).toContain('wrapped_video_key');
  });

  it('migration renames wrapped_key to contact_wrapped_key', () => {
    expect(migration).toContain('contact_wrapped_key');
  });

  it('migration removes push_token from inboxes', () => {
    expect(migration).toContain('push_token');
  });
});

describe('Migration 016: Signup Route Accepts New Fields', () => {
  it('signup body type includes pin_hash', () => {
    // Read auth.ts and verify it accepts pin_hash in the signup body
    const authPath = resolve(__dirname, '../../routes/auth.ts');
    const authCode = readFileSync(authPath, 'utf-8');

    expect(authCode).toContain('pin_hash');
  });

  it('signup body type includes reset_token_hash', () => {
    const authPath = resolve(__dirname, '../../routes/auth.ts');
    const authCode = readFileSync(authPath, 'utf-8');

    expect(authCode).toContain('reset_token_hash');
  });

  it('signup body type includes blob_auth_token_hash', () => {
    const authPath = resolve(__dirname, '../../routes/auth.ts');
    const authCode = readFileSync(authPath, 'utf-8');

    expect(authCode).toContain('blob_auth_token_hash');
  });

  it('signup body type includes library_key_blob', () => {
    const authPath = resolve(__dirname, '../../routes/auth.ts');
    const authCode = readFileSync(authPath, 'utf-8');

    expect(authCode).toContain('library_key_blob');
  });

  it('signup body type includes x25519_pubkey', () => {
    const authPath = resolve(__dirname, '../../routes/auth.ts');
    const authCode = readFileSync(authPath, 'utf-8');

    expect(authCode).toContain('x25519_pubkey');
  });

  it('signup INSERT does not include dropped D5=A columns', () => {
    const authPath = resolve(__dirname, '../../routes/auth.ts');
    const authCode = readFileSync(authPath, 'utf-8');

    // Find the signup INSERT statement
    const signupSection = authCode.substring(
      authCode.indexOf("post('/signup'"),
      authCode.indexOf("post('/login'")
    );

    expect(signupSection).not.toContain('master_key_salt');
    expect(signupSection).not.toContain('encrypted_private_key');
    expect(signupSection).not.toContain('encrypted_signing_private_key');
    // public_key should not appear as a standalone column in INSERT
    // (signing_public_key is OK)
    expect(signupSection).not.toMatch(/[^_]public_key[^_]/);
  });

  it('login SELECT does not return dropped D5=A columns', () => {
    const authPath = resolve(__dirname, '../../routes/auth.ts');
    const authCode = readFileSync(authPath, 'utf-8');

    // Find the login SELECT statement specifically (not comments)
    // Match the .prepare(`SELECT ... FROM users ...`) in the login handler
    const loginSelectMatch = authCode.match(
      /post\('\/login'[\s\S]*?\.prepare\(\s*`\s*(SELECT[\s\S]*?FROM users[\s\S]*?)`\s*\)/
    );

    expect(loginSelectMatch).not.toBeNull();
    const loginSelect = loginSelectMatch![1];

    expect(loginSelect).not.toContain('master_key_salt');
    expect(loginSelect).not.toContain('encrypted_private_key');
    expect(loginSelect).not.toContain('encrypted_signing_private_key');
  });
});

// ============================================================================
// Migration 017: Drop wrapped_library_key column
// ============================================================================

describe('Migration 017: Drop wrapped_library_key', () => {
  const migrationPath = resolve(__dirname, '../../../migrations/017_drop_wrapped_library_key.sql');
  const schemaPath = resolve(__dirname, '../../../schema.sql');

  it('migration file exists and drops wrapped_library_key', () => {
    const migration = readFileSync(migrationPath, 'utf-8');
    expect(migration).toContain('DROP COLUMN wrapped_library_key');
  });

  it('schema.sql does not contain wrapped_library_key', () => {
    const schema = readFileSync(schemaPath, 'utf-8');
    expect(schema).not.toContain('wrapped_library_key');
  });

  it('schema.sql still contains wrapped_video_key', () => {
    const schema = readFileSync(schemaPath, 'utf-8');
    expect(schema).toContain('wrapped_video_key TEXT');
  });
});
