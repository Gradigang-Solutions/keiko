import { statfs } from 'node:fs/promises'
import { realEmail } from '@keiko/commands'
import { Hono } from 'hono'
import type { Pool } from 'pg'
import { z } from 'zod'
import { deleteAccount, type Auth, type AuthConfig } from '../auth/auth.ts'
import { sessionOf } from '../auth/signedIn.ts'
import type { Files } from '../files/files.ts'
import { SHARED_FILES, type Limits, type Usage } from './limits.ts'
import { REGISTRATION_MODES, SIGN_UP_METHODS, type Registration } from './registration.ts'

export interface AdminRoutesOptions {
  auth: Auth
  pool: Pool
  registration: Registration
  limits: Limits
  providers: readonly string[]
  dataDir: string
  files: Files | null
  mcpSize(userId: string): number
  rowCounts(userId: string): Promise<Record<string, number> | null>
  removal: Pick<AuthConfig, 'pool' | 'deleteLibrary' | 'deleteFiles'>
  collectFiles: (() => Promise<number>) | null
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
  file_count: number | null
}

const ACCOUNTS = `
  SELECT u.id, u.name, u.email, u.image, u."createdAt" AS created_at,
    (SELECT max(last_sync_at) FROM keiko_devices d WHERE d.user_id = u.id::text) AS last_sync_at,
    (SELECT count(*)::integer FROM keiko_devices d WHERE d.user_id = u.id::text) AS devices,
    ARRAY(SELECT DISTINCT a."providerId" FROM account a WHERE a."userId" = u.id) AS providers,
    EXISTS (SELECT 1 FROM passkey p WHERE p."userId" = u.id) AS passkey,
    EXISTS (SELECT 1 FROM keiko_admins k WHERE k.user_id = u.id::text) AS admin,
    us.file_count
  FROM "user" u LEFT JOIN keiko_usage us ON us.user_id = u.id::text`

const WEEKS = 12
const TOP = 6

const role = z.object({ admin: z.boolean() })
const mode = z.object({ mode: z.enum(REGISTRATION_MODES) })
const invite = z.object({
  id: z.uuid(),
  label: z.string().trim().min(1).max(100),
  expiresAt: z.number().int().positive().nullable(),
})
const bytes = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
const quota = z.object({ quota: z.union([z.literal('default'), z.literal('unlimited'), bytes]) })
const storage = z.object({
  quota: bytes.nullable().optional(),
  sharedFiles: z.enum(SHARED_FILES).optional(),
})
const rules = z.object({
  methods: z.array(z.enum(SIGN_UP_METHODS)).max(SIGN_UP_METHODS.length).optional(),
})

function summaryOf(row: AccountRow, usage: Usage) {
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
    libraryBytes: usage.libraryBytes,
    fileBytes: usage.fileBytes,
    usedBytes: usage.usedBytes,
    limit: usage.limit,
  }
}

export function adminRoutes(options: AdminRoutesOptions) {
  const { auth, pool, registration, limits } = options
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

  async function summaries(rows: AccountRow[]) {
    const usages = await limits.usages(rows.map((row) => row.id))
    return rows.map((row) => summaryOf(row, usages.get(row.id)!))
  }

  async function accounts(search: string | null) {
    const pattern = search ? `%${search.replaceAll(/[\\%_]/g, '\\$&')}%` : null
    const { rows } = await pool.query<AccountRow>(
      `${ACCOUNTS} WHERE $1::text IS NULL OR u.name ILIKE $1 OR u.email ILIKE $1 OR u.id::text = $2`,
      [pattern, search],
    )
    return (await summaries(rows)).toSorted((a, b) => b.usedBytes - a.usedBytes)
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
    const stored = await pool.query<{ bytes: string | null }>(
      'SELECT sum(coalesce(file_share_bytes, file_bytes)) AS bytes FROM keiko_usage',
    )
    const fileBytes = stored.rows[0]!.bytes
    return c.json({
      accounts: all.length,
      syncedToday: totals.rows[0]!.synced,
      devices: totals.rows[0]!.devices,
      storage: {
        files: fileBytes === null ? null : Number(fileBytes),
        libraries: all.reduce((sum, account) => sum + account.libraryBytes, 0),
        mcpCache: all.reduce((sum, account) => sum + options.mcpSize(account.userId), 0),
      },
      disk: { total: disk.blocks * disk.bsize, free: disk.bavail * disk.bsize },
      newAccounts,
      top: all.slice(0, TOP),
      overLimit: all.filter(
        (account) => account.limit !== null && account.usedBytes > account.limit,
      ).length,
      services: {
        postgres: await pool.query('SELECT 1').then(
          () => 'up' as const,
          () => 'down' as const,
        ),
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
    const usage = await limits.usage(userId)
    return c.json({
      ...summaryOf(row, usage),
      quota: usage.own,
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

  app.put('/admin/accounts/:userId/quota', async (c) => {
    const body = quota.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid limit' }, 400)
    const userId = c.req.param('userId')
    const found = await pool.query('SELECT 1 FROM "user" WHERE id::text = $1', [userId])
    if (found.rowCount === 0) return c.json({ error: 'No such account', reason: 'notFound' }, 404)
    await limits.setQuota(userId, body.data.quota)
    return c.json({ ok: true })
  })

  app.get('/admin/registration', async (c) => {
    return c.json({
      mode: await registration.mode(),
      locked: registration.locked,
      invites: await registration.invites(),
      ...(await registration.rules()),
      available: [...options.providers, 'passkey'],
    })
  })

  app.put('/admin/registration/rules', async (c) => {
    const body = rules.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid sign-up rules' }, 400)
    const { methods } = body.data
    await registration.setRules(methods ? { methods } : {})
    return c.json({ ok: true })
  })

  app.post('/admin/files/collect', async (c) => {
    if (!options.collectFiles) return c.json({ error: 'This server keeps no files' }, 404)
    return c.json({ deleted: await options.collectFiles() })
  })

  app.get('/admin/storage', async (c) =>
    c.json({ quota: await limits.defaultQuota(), sharedFiles: await limits.sharedFiles() }),
  )

  app.put('/admin/storage', async (c) => {
    const body = storage.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid storage settings' }, 400)
    if (body.data.quota !== undefined) await limits.setDefaultQuota(body.data.quota)
    if (body.data.sharedFiles) await limits.setSharedFiles(body.data.sharedFiles)
    return c.json({ ok: true })
  })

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

  app.delete('/admin/invites/spent', async (c) =>
    c.json({ deleted: await registration.deleteSpentInvites() }),
  )

  app.delete('/admin/invites/:id', async (c) => {
    await registration.deleteInvite(c.req.param('id'))
    return c.json({ ok: true })
  })

  return app
}
