import { deviceReminders } from '@keiko/commands'
import { Hono } from 'hono'
import type { Pool } from 'pg'
import type { Auth } from '../auth/auth.ts'
import { sessionOf } from '../auth/signedIn.ts'

const body = deviceReminders.omit({ deviceId: true })

export function reminderRoutes(pool: Pool, auth: Auth, publicKey: string | null) {
  const app = new Hono()

  app.get('/reminders/key', (c) => c.json({ publicKey }))

  // A reminder whose time changed may fire again the same day.
  app.put('/devices/:deviceId/reminders', async (c) => {
    const session = await sessionOf(auth, c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    const parsed = body.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'Invalid reminders' }, 400)
    const userId = session.user.id
    const deviceId = c.req.param('deviceId')
    const own = await pool.query(
      'SELECT 1 FROM keiko_devices WHERE user_id = $1 AND device_id = $2',
      [userId, deviceId],
    )
    if (!own.rowCount) return c.json({ error: 'No such device' }, 404)
    const { subscription, timeZone, language, daily, streak } = parsed.data
    if (!subscription || (!daily && !streak)) {
      await pool.query('DELETE FROM keiko_reminders WHERE user_id = $1 AND device_id = $2', [
        userId,
        deviceId,
      ])
      return c.json({ reminders: false })
    }
    await pool.query(
      `INSERT INTO keiko_reminders
         (user_id, device_id, endpoint, p256dh, auth, time_zone, language, daily_time, streak_time)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (user_id, device_id) DO UPDATE SET
         endpoint = EXCLUDED.endpoint, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
         time_zone = EXCLUDED.time_zone, language = EXCLUDED.language,
         daily_sent_on = CASE WHEN keiko_reminders.daily_time IS DISTINCT FROM EXCLUDED.daily_time
           THEN NULL ELSE keiko_reminders.daily_sent_on END,
         streak_sent_on = CASE WHEN keiko_reminders.streak_time IS DISTINCT FROM EXCLUDED.streak_time
           THEN NULL ELSE keiko_reminders.streak_sent_on END,
         daily_time = EXCLUDED.daily_time, streak_time = EXCLUDED.streak_time`,
      [
        userId,
        deviceId,
        subscription.endpoint,
        subscription.keys.p256dh,
        subscription.keys.auth,
        timeZone,
        language,
        daily,
        streak,
      ],
    )
    return c.json({ reminders: true })
  })

  return app
}
