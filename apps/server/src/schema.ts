import type { Pool, PoolClient } from 'pg'

/**
 * The server's own tables, beside the store's (`store-postgres`) and Better Auth's: devices
 * (server.md §3.3) and the files known to be stored (§5). Only adds what's missing.
 */
export async function migrateServer(pool: Pool): Promise<void> {
  const client = await pool.connect()
  try {
    // Concurrent starts wait for each other, as the store's `migrate` does.
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['keiko:migrate-server'])
    await createTables(client)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

async function createTables(pool: PoolClient): Promise<void> {
  await pool.query(`CREATE TABLE IF NOT EXISTS keiko_devices (
    user_id text NOT NULL,
    device_id text NOT NULL,
    name text NOT NULL,
    platform text NOT NULL,
    session_id text,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_sync_at timestamptz,
    PRIMARY KEY (user_id, device_id)
  )`)
  await pool.query(
    'CREATE INDEX IF NOT EXISTS i_keiko_devices_session ON keiko_devices (session_id)',
  )
  // Files known to be in the object store (server.md §5).
  await pool.query(`CREATE TABLE IF NOT EXISTS keiko_files (
    user_id text NOT NULL,
    hash text NOT NULL,
    size bigint NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, hash)
  )`)
  // Uploads granted and not yet known to be stored, counted against the quota (server.md §5).
  await pool.query(`CREATE TABLE IF NOT EXISTS keiko_file_grants (
    user_id text NOT NULL,
    hash text NOT NULL,
    size bigint NOT NULL,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (user_id, hash)
  )`)
}

/** Removes the server's rows of a user (account deletion): devices, file records. */
export async function deleteServerData(pool: Pool, userId: string): Promise<void> {
  await pool.query('DELETE FROM keiko_devices WHERE user_id = $1', [userId])
  await pool.query('DELETE FROM keiko_files WHERE user_id = $1', [userId])
  await pool.query('DELETE FROM keiko_file_grants WHERE user_id = $1', [userId])
}
