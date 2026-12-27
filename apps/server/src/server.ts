import { join } from 'node:path'
import { createSyncService, type Release } from '@keiko/data'
import { createMcpLibraries } from '@keiko/mcp'
import { createSqliteLibraries } from '@keiko/store-sqlite/server'
import { getMigrations } from 'better-auth/db/migration'
import { Hono } from 'hono'
import type { Pool } from 'pg'
import { adminRoutes } from './admin/routes.ts'
import { createRegistration, type RegistrationMode } from './admin/registration.ts'
import { createLimits } from './admin/limits.ts'
import { createSettings } from './admin/settings.ts'
import { apart } from './auth/apart.ts'
import { appSignInRoutes } from './auth/appSignIn.ts'
import { signInMethodRoutes } from './auth/methods.ts'
import { accountRoutes } from './auth/routes.ts'
import { syncRoutes } from './sync/routes.ts'
import { createLiveChannel } from './sync/live.ts'
import { createAuth, type AuthConfig } from './auth/auth.ts'
import { sameAccount, sessionOf } from './auth/signedIn.ts'
import { createFiles, type FilesConfig } from './files/files.ts'
import { collectFiles } from './files/collect.ts'
import { deviceRoutes } from './devices/routes.ts'
import { mcpRoutes } from './mcp/routes.ts'
import { fileRoutes } from './files/routes.ts'
import { createRateLimit } from './rateLimit.ts'
import { migrateServer } from './schema.ts'
import { createTokens } from './auth/tokens.ts'
import type { PushSender } from './reminders/push.ts'
import { reminderRoutes } from './reminders/routes.ts'
import { createReminders } from './reminders/send.ts'

export interface ServerConfig extends Omit<
  AuthConfig,
  'tokens' | 'deleteFiles' | 'deleteLibrary' | 'mcpResource' | 'registration'
> {
  /** Set by the host: the admin page shows it and can't change it. */
  registration?: RegistrationMode
  dataDir: string
  snapshotDir?: string
  /** Without it, file routes are off and pushes aren't checked for files. */
  files?: FilesConfig
  syncPerMinute?: number
  publicPerMinute?: number
  /** Without it, no reminders are sent. */
  push?: PushSender
  release?: Release
}

// Set by the proxy in front, overwriting what the client sent; without one, every client shares one limit.
const clientOf = (request: Request) => request.headers.get('x-real-ip') ?? 'direct'

const USE_TABLES = ['cards', 'notes', 'noteTypes', 'media', 'materials', 'proposals']

export function createServer(config: ServerConfig) {
  const { pool } = config
  const tokens = createTokens(config.secret)
  const files = config.files ? createFiles(config.files) : null
  const libraries = createSqliteLibraries({
    dir: config.dataDir,
    ...(config.snapshotDir ? { snapshotDir: config.snapshotDir } : {}),
    userExists: async (userId) =>
      (await pool.query('SELECT 1 FROM "user" WHERE id = $1', [userId])).rowCount !== 0,
  })
  const live = createLiveChannel()
  const apiUrl = config.publicUrl.replace(/\/$/, '')
  const settings = createSettings(pool)
  const registration = createRegistration(pool, settings, config.registration ?? null)
  const limits = createLimits(pool, settings, (userId) => libraries.sizeOf(userId))
  const afterPush = async (userId: string, tables: ReadonlySet<string> | 'all') => {
    await libraries.compact(userId)
    if (tables !== 'all' && !USE_TABLES.some((table) => tables.has(table))) return
    await limits.markUsed(userId, (await libraries.filesInUse(userId)) ?? new Set())
  }
  // MCP pushes come from no session, so every device hears of them.
  const mcpLibraries = createMcpLibraries({
    dir: join(config.dataDir, 'mcp'),
    ...(config.release ? { version: config.release.version } : {}),
    server: createSyncService(libraries.storage, {
      onChanged(userId, head, from) {
        live.changed(userId, head, from)
        afterPush(userId, new Set(['proposals'])).catch((error: unknown) =>
          console.error('Counting the files of an MCP proposal failed', error),
        )
      },
    }),
  })
  const providers = (['google', 'github', 'discord'] as const).filter(
    (name) => config.providers[name],
  )
  const removal = {
    pool,
    deleteLibrary: async (userId: string) => {
      await libraries.deleteUser(userId)
      await mcpLibraries.deleteUser(userId)
    },
    ...(files ? { deleteFiles: (userId: string) => files.deleteUser(userId) } : {}),
  }
  const auth = createAuth({
    ...config,
    ...removal,
    tokens,
    registration,
    mcpResource: `${apiUrl}/mcp`,
  })
  const app = new Hono()
  app.use('*', async (c, next) => {
    await next()
    if (!config.release) return
    c.res.headers.set('Keiko-Version', config.release.version)
    c.res.headers.set('Keiko-Compatible-App', config.release.compatibility.app)
  })
  app.use('*', apart())
  app.use('*', sameAccount(auth))

  // The host restarts what isn't up.
  app.get('/health', async (c) => {
    try {
      await pool.query('SELECT 1')
      await files?.check()
      return c.json({ ok: true })
    } catch {
      return c.json({ ok: false }, 503)
    }
  })
  app.get('/version', (c) =>
    c.json({
      version: config.release?.version ?? null,
      app: config.release?.compatibility.app ?? null,
    }),
  )
  // Better Auth matches requests on its public path: a proxy serving the API under a path strips
  // it, so it's put back.
  const publicPath = new URL(config.publicUrl).pathname.replace(/\/$/, '')
  app.on(['GET', 'POST'], '/auth/*', (c) => {
    const url = new URL(c.req.url)
    const request = newSignIn(url, c.req.raw) ? withoutSession(c.req.raw) : c.req.raw
    if (!publicPath) return auth.handler(request)
    url.pathname = `${publicPath}${url.pathname}`
    return auth.handler(new Request(url, request))
  })
  app.route(
    '/',
    accountRoutes({
      auth,
      tokens,
      publicLimit: createRateLimit({ max: config.publicPerMinute ?? 10, windowMs: 60_000 }),
      clientOf,
      providers,
      registration,
    }),
  )
  let collecting: Promise<number> | null = null
  const collect = files
    ? () =>
        (collecting ??= collectFiles({
          pool,
          files,
          limits,
          referencedFiles: (userId) => libraries.referencedFiles(userId),
          filesInUse: (userId) => libraries.filesInUse(userId),
        }).finally(() => (collecting = null)))
    : null
  app.route(
    '/',
    adminRoutes({
      auth,
      pool,
      registration,
      limits,
      providers,
      dataDir: config.dataDir,
      files,
      mcpSize: (userId) => mcpLibraries.sizeOf(userId),
      rowCounts: (userId) => libraries.rowCounts(userId),
      removal,
    }),
  )
  app.route('/', signInMethodRoutes(pool, auth))
  app.route('/', appSignInRoutes({ auth, tokens }))
  app.get('/account/storage', async (c) => {
    const session = await sessionOf(auth, c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    const usage = (await limits.usages([session.user.id])).get(session.user.id)!
    const { libraryBytes, fileBytes, usedBytes, limit } = usage
    return c.json({ libraryBytes, fileBytes, usedBytes, limit })
  })
  const { storage } = libraries
  const stopping = new AbortController()
  app.route('/', deviceRoutes(pool, auth))
  app.route('/', reminderRoutes(pool, auth, config.push?.publicKey ?? null))
  app.route(
    '/',
    mcpRoutes({
      auth,
      pool,
      libraries: mcpLibraries,
      stopping: stopping.signal,
      resource: `${apiUrl}/mcp`,
      issuer: `${apiUrl}/auth`,
      appUrl: config.appUrl,
      tokens,
      files,
      limits,
    }),
  )
  if (files) app.route('/', fileRoutes(auth, files, pool, limits))
  app.route(
    '/',
    syncRoutes({
      storage,
      live,
      pushed: afterPush,
      ...(config.syncPerMinute ? { syncPerMinute: config.syncPerMinute } : {}),
      async userOf(request) {
        const session = await sessionOf(auth, request)
        if (!session) return null
        await pool.query('UPDATE keiko_devices SET last_sync_at = now() WHERE session_id = $1', [
          session.session.id,
        ])
        return { userId: session.user.id, sessionId: session.session.id }
      },
    }),
  )
  const reminders = createReminders({
    pool,
    libraries: mcpLibraries,
    push: config.push ?? null,
    async liveSession(sessionId) {
      const context = await auth.$context
      const session = await context.adapter.findOne<{ expiresAt: Date }>({
        model: 'session',
        where: [{ field: 'id', value: sessionId }],
      })
      return session !== null && session.expiresAt > new Date()
    },
  })
  return {
    app,
    auth,
    files,
    libraries,
    limits,
    mcpLibraries,
    live,
    endStreams() {
      live.close()
      stopping.abort()
    },
    reminders,
    collectFiles: collect,
  }
}

/**
 * Marks a passkey ceremony that starts a new sign-in, sent to Better Auth without its session:
 * Better Auth ties ceremonies to the request's session, so another account signed in here would
 * get the new passkey or be the only one offered. Dropping a session only takes rights away.
 */
const NEW_SIGN_IN_HEADER = 'x-keiko-new-sign-in'

const newSignIn = (url: URL, request: Request) =>
  request.headers.has(NEW_SIGN_IN_HEADER) &&
  /\/passkey\/(generate-register-options|verify-registration|generate-authenticate-options|verify-authentication)$/.test(
    url.pathname,
  )

// The other accounts' multi-session cookies stay, so they remain signed in.
function withoutSession(request: Request): Request {
  const headers = new Headers(request.headers)
  headers.delete('authorization')
  const kept = (headers.get('cookie') ?? '').split(/;\s*/).filter((part) => {
    const name = part.split('=')[0] ?? ''
    return part !== '' && (name.includes('_multi-') || !/session_(token|data)$/.test(name))
  })
  if (kept.length > 0) headers.set('cookie', kept.join('; '))
  else headers.delete('cookie')
  return new Request(request, { headers })
}

export async function migrateAll(pool: Pool, auth: ReturnType<typeof createServer>['auth']) {
  await migrateServer(pool)
  const { runMigrations } = await getMigrations(auth.options)
  await runMigrations()
}
