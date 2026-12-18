import { statfs } from 'node:fs/promises'
import { realEmail } from '@keiko/commands'
import { Hono } from 'hono'
import type { Pool } from 'pg'
import { z } from 'zod'
import { deleteAccount, type Auth, type AuthConfig } from '../auth/auth.ts'
import { sessionOf } from '../auth/signedIn.ts'
import type { Files } from '../files/files.ts'
import { REGISTRATION_MODES, type Registration } from './registration.ts'

export interface AdminRoutesOptions {
  auth: Auth
  pool: Pool
  registration: Registration
  dataDir: string
  files: Files | null
  librarySize(userId: string): number
  mcpSize(userId: string): number
  rowCounts(userId: string): Promise<Record<string, number> | null>
  removal: Pick<AuthConfig, 'pool' | 'deleteLibrary' | 'deleteFiles'>
}

interface AccountRow {
  id: string
  name: string
  email: string
  image: string | null
  created_at: Date
  last_sync_at: Date | null
  devices: number
  providers: string[]
  passkey: boolean
  admin: boolean
  file_bytes: string | null
  file_count: number | null
}

const ACCOUNTS = `
  SELECT u.id, u.name, u.email, u.image, u."createdAt" AS created_at,
    (SELECT max(last_sync_at) FROM keiko_devices d WHERE d.user_id = u.id::text) AS last_sync_at,
    (SELECT count(*)::integer FROM keiko_devices d WHERE d.user_id = u.id::text) AS devices,
    ARRAY(SELECT DISTINCT a."providerId" FROM account a WHERE a."userId" = u.id) AS providers,
    EXISTS (SELECT 1 FROM passkey p WHERE p."userId" = u.id) AS passkey,
    EXISTS (SELECT 1 FROM keiko_admins k WHERE k.user_id = u.id::text) AS admin,
    us.file_bytes, us.file_count
  FROM "user" u LEFT JOIN keiko_usage us ON us.user_id = u.id::text`

const WEEKS = 12
const TOP = 6

const role = z.object({ admin: z.boolean() })
const mode = z.object({ mode: z.enum(REGISTRATION_MODES) })
const invite = z.object({
  id: z.uuid(),
  label: z.string().trim().min(1).max(100),
  maxUses: z.number().int().min(1).max(10_000),
  expiresAt: z.number().int().positive().nullable(),
})

export function adminRoutes(options: AdminRoutesOptions) {
  const { auth, pool, registration } = options
  const app = new Hono<{ Variables: { userId: string } }>()

  app.get('/admin/access', async (c) => {
    const session = await sessionOf(auth, c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    return c.json({ admin: await registration.isAdmin(session.user.id) })
  })

  app.use('/admin/*', async (c, next) => {
    const session = await sessionOf(auth, c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    if (!(await registration.isAdmin(session.user.id))) {
      return c.json({ error: 'Only the server’s admins can do this', reason: 'notAdmin' }, 403)
    }
    c.set('userId', session.user.id)
    await next()
  })

  function summaryOf(row: AccountRow) {
    return {
      userId: row.id,
      name: row.name,
      email: realEmail(row.email),
      image: row.image,
      createdAt: row.created_at.getTime(),
      lastSyncAt: row.last_sync_at?.getTime() ?? null,
      deviceCount: row.devices,
      signIn: [...row.providers.toSorted(), ...(row.passkey ? ['passkey'] : [])],
      admin: row.admin,
      libraryBytes: options.librarySize(row.id),
      fileBytes: row.file_bytes === null ? null : Number(row.file_bytes),
    }
  }

  const storageOf = (account: ReturnType<typeof summaryOf>) =>
    account.libraryBytes + (account.fileBytes ?? 0)

  async function accounts(search: string | null) {
    const pattern = search ? `%${search.replaceAll(/[\\%_]/g, '\\$&')}%` : null
    const { rows } = await pool.query<AccountRow>(
      `${ACCOUNTS} WHERE $1::text IS NULL OR u.name ILIKE $1 OR u.email ILIKE $1 OR u.id::text = $2`,
      [pattern, search],
    )
    return rows.map(summaryOf).toSorted((a, b) => storageOf(b) - storageOf(a))
  }

  async function filesState(): Promise<'up' | 'down' | 'off'> {
    if (!options.files) return 'off'
    return options.files.check().then(
      () => 'up' as const,
      () => 'down' as const,
    )
  }

  app.get('/admin/overview', async (c) => {
    const all = await accounts(null)
    const totals = await pool.query<{ synced: number; devices: number }>(
      `SELECT
        (SELECT count(DISTINCT user_id)::integer FROM keiko_devices
          WHERE last_sync_at > now() - interval '1 day') AS synced,
        (SELECT count(*)::integer FROM keiko_devices) AS devices`,
    )
    const weeks = await pool.query<{ week: number; count: number }>(
      `SELECT (date_part('day', date_trunc('week', now()) - date_trunc('week', "createdAt")) / 7)::integer AS week,
        count(*)::integer AS count
       FROM "user" WHERE "createdAt" >= date_trunc('week', now()) - interval '${WEEKS - 1} weeks'
       GROUP BY 1`,
    )
    const newAccounts = Array.from({ length: WEEKS }, () => 0)
    for (const { week, count } of weeks.rows) newAccounts[WEEKS - 1 - week] = count
    const collected = await pool.query<{ value: string }>(
      `SELECT value #>> '{}' AS value FROM keiko_settings WHERE key = 'lastCollect'`,
    )
    const disk = await statfs(options.dataDir)
    const measured = all.some((account) => account.fileBytes !== null)
    return c.json({
      accounts: all.length,
      syncedToday: totals.rows[0]!.synced,
      devices: totals.rows[0]!.devices,
      storage: {
        files: measured ? all.reduce((sum, account) => sum + (account.fileBytes ?? 0), 0) : null,
        libraries: all.reduce((sum, account) => sum + account.libraryBytes, 0),
        mcpCache: all.reduce((sum, account) => sum + options.mcpSize(account.userId), 0),
      },
      disk: { total: disk.blocks * disk.bsize, free: disk.bavail * disk.bsize },
      newAccounts,
      top: all.slice(0, TOP),
      services: {
        files: await filesState(),
        lastCollect: collected.rows[0] ? Date.parse(collected.rows[0].value) : null,
      },
    })
  })

  app.get('/admin/accounts', async (c) => {
    const search = c.req.query('search')?.trim().slice(0, 200) || null
    return c.json({ accounts: await accounts(search) })
  })

  app.get('/admin/accounts/:userId', async (c) => {
    const userId = c.req.param('userId')
    const { rows } = await pool.query<AccountRow>(`${ACCOUNTS} WHERE u.id::text = $1`, [userId])
    const row = rows[0]
    if (!row) return c.json({ error: 'No such account', reason: 'notFound' }, 404)
    const devices = await pool.query<{
      device_id: string
      name: string
      platform: string
      created_at: Date
      last_sync_at: Date | null
    }>(
      `SELECT device_id, name, platform, created_at, last_sync_at FROM keiko_devices
       WHERE user_id = $1 ORDER BY created_at`,
      [userId],
    )
    const counts = await pool.query<{ sessions: number; passkeys: number }>(
      `SELECT
        (SELECT count(*)::integer FROM session WHERE "userId"::text = $1 AND "expiresAt" > now()) AS sessions,
        (SELECT count(*)::integer FROM passkey WHERE "userId"::text = $1) AS passkeys`,
      [userId],
    )
    const library = await options.rowCounts(userId)
    return c.json({
      ...summaryOf(row),
      fileCount: row.file_count,
      mcpBytes: options.mcpSize(userId),
      sessions: counts.rows[0]!.sessions,
      passkeys: counts.rows[0]!.passkeys,
      devices: devices.rows.map((device) => ({
        deviceId: device.device_id,
        name: device.name,
        platform: device.platform,
        createdAt: device.created_at.getTime(),
        lastSyncAt: device.last_sync_at?.getTime() ?? null,
      })),
      library: library && {
        cards: library['cards'] ?? 0,
        notes: library['notes'] ?? 0,
        reviews: library['reviews'] ?? 0,
        media: library['media'] ?? 0,
      },
    })
  })

  app.post('/admin/accounts/:userId/sign-out', async (c) => {
    const context = await auth.$context
    await context.internalAdapter.deleteUserSessions(c.req.param('userId'))
    return c.json({ ok: true })
  })

  app.put('/admin/accounts/:userId/role', async (c) => {
    const body = role.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid role' }, 400)
    const userId = c.req.param('userId')
    if (userId === c.get('userId') && !body.data.admin) {
      return c.json({ error: 'Another admin has to do this', reason: 'yourself' }, 400)
    }
    const found = await pool.query('SELECT 1 FROM "user" WHERE id::text = $1', [userId])
    if (found.rowCount === 0) return c.json({ error: 'No such account', reason: 'notFound' }, 404)
    await registration.setAdmin(userId, body.data.admin)
    return c.json({ ok: true })
  })

  app.delete('/admin/accounts/:userId', async (c) => {
    const userId = c.req.param('userId')
    if (userId === c.get('userId')) {
      return c.json({ error: 'Delete your own account from Settings', reason: 'yourself' }, 400)
    }
    const found = await pool.query('SELECT 1 FROM "user" WHERE id::text = $1', [userId])
    if (found.rowCount !== 0) await deleteAccount(auth, options.removal, userId)
    return c.json({ ok: true })
  })

  app.get('/admin/registration', async (c) =>
    c.json({
      mode: await registration.mode(),
      locked: registration.locked,
      invites: await registration.invites(),
    }),
  )

  app.put('/admin/registration', async (c) => {
    const body = mode.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid registration' }, 400)
    if (registration.locked) {
      return c.json({ error: 'The server’s configuration sets this', reason: 'locked' }, 409)
    }
    await registration.setMode(body.data.mode)
    return c.json({ ok: true })
  })

  app.post('/admin/invites', async (c) => {
    const body = invite.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid invite' }, 400)
    return c.json(await registration.createInvite(body.data))
  })

  app.delete('/admin/invites/:id', async (c) => {
    await registration.deleteInvite(c.req.param('id'))
    return c.json({ ok: true })
  })

  return app
}
