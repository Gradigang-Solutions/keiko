import type { Pool } from 'pg'

export function createSettings(pool: Pool) {
  return {
    async get(key: string): Promise<unknown> {
      const { rows } = await pool.query<{ value: unknown }>(
        'SELECT value FROM keiko_settings WHERE key = $1',
        [key],
      )
      return rows[0]?.value
    },
    async set(key: string, value: unknown): Promise<void> {
      if (value === null) {
        await pool.query('DELETE FROM keiko_settings WHERE key = $1', [key])
        return
      }
      await pool.query(
        `INSERT INTO keiko_settings (key, value) VALUES ($1, $2::jsonb)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        [key, JSON.stringify(value)],
      )
    },
  }
}

export type Settings = ReturnType<typeof createSettings>
