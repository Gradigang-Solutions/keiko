import { Hono } from 'hono'
import type { Pool } from 'pg'
import { z } from 'zod'
import type { Auth } from '../auth/auth.ts'
import { sessionOf } from '../auth/signedIn.ts'

const device = z.object({
  deviceId: z.string().min(1).max(100),
  name: z.string().min(1).max(100),
  platform: z.string().min(1).max(50),
})

export function deviceRoutes(pool: Pool, auth: Auth) {
  const app = new Hono()
  const sessionFor = (request: Request) => sessionOf(auth, request)

  app.get('/devices', async (c) => {
    const session = await sessionFor(c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    const rows = await pool.query<{
      device_id: string
      name: string
      platform: string
      last_sync_at: Date | null
    }>(
      `SELECT device_id, name, platform, last_sync_at FROM keiko_devices
       WHERE user_id = $1 ORDER BY created_at DESC`,
      [session.user.id],
    )
    return c.json({
      devices: rows.rows.map((row) => ({
        deviceId: row.device_id,
        name: row.name,
        platform: row.platform,
        lastSyncAt: row.last_sync_at?.getTime() ?? null,
      })),
    })
  })

  app.post('/devices', async (c) => {
    const session = await sessionFor(c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    const body = device.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid device' }, 400)
    const { deviceId, name, platform } = body.data
    await pool.query(
      `INSERT INTO keiko_devices (user_id, device_id, name, platform, session_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, device_id) DO UPDATE
       SET name = EXCLUDED.name, platform = EXCLUDED.platform, session_id = EXCLUDED.session_id`,
      [session.user.id, deviceId, name, platform, session.session.id],
    )
    return c.json({ deviceId })
  })

  // Revoking the session signs the device out; its outbox keeps its pending changes.
  app.delete('/devices/:deviceId', async (c) => {
    const session = await sessionFor(c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    const removed = await pool.query<{ session_id: string | null }>(
      'DELETE FROM keiko_devices WHERE user_id = $1 AND device_id = $2 RETURNING session_id',
      [session.user.id, c.req.param('deviceId')],
    )
    await pool.query('DELETE FROM keiko_reminders WHERE user_id = $1 AND device_id = $2', [
      session.user.id,
      c.req.param('deviceId'),
    ])
    const sessionId = removed.rows[0]?.session_id
    if (sessionId) {
      const context = await auth.$context
      await context.adapter.delete({ model: 'session', where: [{ field: 'id', value: sessionId }] })
    }
    return c.json({ removed: Boolean(removed.rowCount) })
  })

  return app
}
