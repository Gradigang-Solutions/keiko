import { FRESH_SIGN_IN } from '@keiko/data'
import { Hono } from 'hono'
import type { Pool } from 'pg'
import { isFresh, type Auth } from './auth.ts'
import { sessionOf } from './signedIn.ts'

const PROVIDERS = ['google', 'github', 'discord']

interface MethodRow {
  id: string
  kind: string
  name: string | null
  added_at: Date
}

// Better Auth keeps passkeys and provider identities apart: an account's ways to sign in are both.
const METHODS = `
  SELECT id, 'passkey' AS kind, name, "createdAt" AS added_at FROM passkey WHERE "userId" = $1
  UNION ALL
  SELECT id, "providerId" AS kind, NULL AS name, "createdAt" AS added_at FROM account
  WHERE "userId" = $1 AND "providerId" = ANY($2)
  ORDER BY added_at`

export function signInMethodRoutes(pool: Pool, auth: Auth) {
  const app = new Hono()

  app.get('/account/sign-in-methods', async (c) => {
    const session = await sessionOf(auth, c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    const { rows } = await pool.query<MethodRow>(METHODS, [session.user.id, PROVIDERS])
    return c.json({
      methods: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        name: row.name,
        addedAt: row.added_at.getTime(),
      })),
    })
  })

  // The account's row is locked while it counts, so two removals at once can't leave none.
  app.delete('/account/sign-in-methods/:id', async (c) => {
    const session = await sessionOf(auth, c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    const { sessionConfig } = await auth.$context
    if (!isFresh(session.session, sessionConfig.freshAge)) {
      return c.json({ error: 'Sign in again to remove it', reason: FRESH_SIGN_IN }, 403)
    }
    const id = c.req.param('id')
    const userId = session.user.id
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('SELECT 1 FROM "user" WHERE id = $1 FOR UPDATE', [userId])
      const { rows } = await client.query<MethodRow>(METHODS, [userId, PROVIDERS])
      const method = rows.find((row) => row.id === id)
      if (method && rows.length === 1) {
        await client.query('ROLLBACK')
        return c.json(
          { error: 'It’s the only way to sign in to this account', reason: 'lastSignInMethod' },
          409,
        )
      }
      if (method) {
        const table = method.kind === 'passkey' ? 'passkey' : 'account'
        await client.query(`DELETE FROM ${table} WHERE id = $1 AND "userId" = $2`, [id, userId])
      }
      await client.query('COMMIT')
      return c.json({ removed: method !== undefined })
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  })

  return app
}
