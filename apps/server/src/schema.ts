import type { Pool, PoolClient } from 'pg'

export async function migrateServer(pool: Pool): Promise<void> {
  const client = await pool.connect()
  try {
    // Concurrent starts wait for each other.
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

const migrations: readonly (readonly string[])[] = [
  [
    `CREATE TABLE IF NOT EXISTS keiko_devices (
      user_id text NOT NULL,
      device_id text NOT NULL,
      name text NOT NULL,
      platform text NOT NULL,
      session_id text,
      created_at timestamptz NOT NULL DEFAULT now(),
      last_sync_at timestamptz,
      PRIMARY KEY (user_id, device_id)
    )`,
    'CREATE INDEX IF NOT EXISTS i_keiko_devices_session ON keiko_devices (session_id)',
  ],
  [
    `CREATE TABLE IF NOT EXISTS keiko_reminders (
      user_id text NOT NULL,
      device_id text NOT NULL,
      endpoint text NOT NULL,
      p256dh text NOT NULL,
      auth text NOT NULL,
      time_zone text NOT NULL,
      language text NOT NULL,
      daily_time text,
      streak_time text,
      daily_sent_on text,
      streak_sent_on text,
      PRIMARY KEY (user_id, device_id)
    )`,
  ],
]

async function createTables(pool: PoolClient): Promise<void> {
  await pool.query(`CREATE TABLE IF NOT EXISTS keiko_migrations (
    version integer PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`)
  const { rows } = await pool.query<{ version: number }>(
    'SELECT coalesce(max(version), 0)::integer AS version FROM keiko_migrations',
  )
  const applied = rows[0]!.version
  if (applied > migrations.length) {
    throw new Error(
      `The database has Keiko's migration ${applied}; this server knows ${migrations.length}`,
    )
  }
  for (const [index, statements] of migrations.entries()) {
    if (index < applied) continue
    for (const statement of statements) await pool.query(statement)
    await pool.query('INSERT INTO keiko_migrations (version) VALUES ($1)', [index + 1])
  }
}

export async function deleteServerData(pool: Pool, userId: string): Promise<void> {
  await pool.query('DELETE FROM keiko_reminders WHERE user_id = $1', [userId])
  await pool.query('DELETE FROM keiko_devices WHERE user_id = $1', [userId])
}
