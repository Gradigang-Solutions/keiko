import type { Pool, PoolClient } from 'pg'

/**
 * The server's own tables in Postgres, beside Better Auth's (users' libraries are SQLite files): devices
 * (server.md §3.3). Only adds what's missing.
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
}

/** Removes the server's rows of a user (account deletion): their devices. */
export async function deleteServerData(pool: Pool, userId: string): Promise<void> {
  await pool.query('DELETE FROM keiko_devices WHERE user_id = $1', [userId])
}
