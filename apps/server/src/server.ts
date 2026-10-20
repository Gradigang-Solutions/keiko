import { join } from 'node:path'
import { createSyncService } from '@keiko/data'
import { createMcpLibraries } from '@keiko/mcp'
import { createSqliteLibraries } from '@keiko/store-sqlite/server'
import { getMigrations } from 'better-auth/db/migration'
import { Hono } from 'hono'
import type { Pool } from 'pg'
import { accountRoutes } from './auth/routes.ts'
import { chatRoutes } from './chats/routes.ts'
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

export interface ServerConfig extends Omit<
  AuthConfig,
  'tokens' | 'deleteFiles' | 'deleteLibrary' | 'mcpResource'
> {
  /** Where each user's library file is (`<dataDir>/users/<userId>.sqlite`: storage.md §3). */
  dataDir: string
  /** Where the files' copies for the host's backups go (`SNAPSHOT_DIR`), if anywhere. */
  snapshotDir?: string
  /** The object store; without it, file routes are off and pushes aren't checked for files. */
  files?: FilesConfig
  /** Sync requests per user and minute (see `syncRoutes`). */
  syncPerMinute?: number
  /** Sign-ups and recoveries per client address and minute. Defaults to 10. */
  publicPerMinute?: number
}

/**
 * The client's address, as the proxy in front (Coolify's Traefik) sets it, overwriting whatever
 * the client sent. Without a proxy (local runs), every client shares one limit.
 */
const clientOf = (request: Request) => request.headers.get('x-real-ip') ?? 'direct'

/** The whole server: auth (`/auth`), accounts and devices, and sync (server.md §2). */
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
  // Who hears of each user's library changes, the devices' and MCP clients' (server.md §4.1).
  const live = createLiveChannel()
  // Each user's library MCP clients read and propose in: a device of theirs, held here, syncing
  // with their library in process (server.md §3.3). Its pushes come from no session: every
  // device hears of them.
  const mcpLibraries = createMcpLibraries({
    dir: join(config.dataDir, 'mcp'),
    server: createSyncService(libraries.storage, { onChanged: live.changed }),
  })
  const apiUrl = config.publicUrl.replace(/\/$/, '')
  const auth = createAuth({
    ...config,
    tokens,
    mcpResource: `${apiUrl}/mcp`,
    deleteLibrary: async (userId) => {
      await libraries.deleteUser(userId)
      await mcpLibraries.deleteUser(userId)
    },
    ...(files ? { deleteFiles: (userId: string) => files.deleteUser(userId) } : {}),
  })
  const app = new Hono()
  app.use('*', sameAccount(auth))

  // Up when the database and the object store answer (Coolify restarts what isn't: §13).
  app.get('/health', async (c) => {
    try {
      await pool.query('SELECT 1')
      await files?.check()
      return c.json({ ok: true })
    } catch {
      return c.json({ ok: false }, 503)
    }
  })
  // Better Auth matches requests on its public path (`<PUBLIC_URL>/auth`). A proxy serving the
  // API under a path (`https://keiko.sn.ls/api`) strips it: it's put back for Better Auth.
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
      providers: (['google', 'github', 'discord'] as const).filter(
        (name) => config.providers[name],
      ),
    }),
  )
  const { storage } = libraries
  app.route('/', deviceRoutes(pool, auth))
  app.route(
    '/',
    mcpRoutes({
      auth,
      pool,
      libraries: mcpLibraries,
      resource: `${apiUrl}/mcp`,
      issuer: `${apiUrl}/auth`,
    }),
  )
  app.route('/', chatRoutes(auth, { storage: libraries.chats }))
  if (files) app.route('/', fileRoutes(auth, files, pool))
  app.route(
    '/',
    syncRoutes({
      storage,
      live,
      ...(config.syncPerMinute ? { syncPerMinute: config.syncPerMinute } : {}),
      // The session's user (cookie, or a bearer token); its device's last sync moves on.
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
  /** Deletes the stored files nothing refers to any more (server.md §5); null without a store. */
  const collect = files
    ? () =>
        collectFiles({
          pool,
          files,
          referencedFiles: (userId) => libraries.referencedFiles(userId),
        })
    : null
  return { app, auth, files, libraries, mcpLibraries, live, collectFiles: collect }
}

/**
 * A passkey ceremony that starts a new sign-in (signing in, signing up, recovering: server.md
 * §3.1) uses no session. Better Auth ties passkey ceremonies to the request's session when there
 * is one: it offers only that user's passkeys for signing in, and registers a new passkey for
 * that user, so with another account signed in in the browser, signing in as someone else would
 * fail and a sign-up's passkey would go to the account already there. The client marks those
 * requests (`NEW_SIGN_IN_HEADER`); they reach Better Auth without their session. Dropping a
 * session only takes rights away, so the mark can't be abused. Adding a passkey to the signed-in
 * account isn't marked, and keeps its session.
 */
export const NEW_SIGN_IN_HEADER = 'x-keiko-new-sign-in'

const newSignIn = (url: URL, request: Request) =>
  request.headers.has(NEW_SIGN_IN_HEADER) &&
  /\/passkey\/(generate-register-options|verify-registration|generate-authenticate-options|verify-authentication)$/.test(
    url.pathname,
  )

/**
 * The request without its session: the session cookie, its cached copy and a bearer token go;
 * the other accounts' multi-session cookies stay, so they remain signed in.
 */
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

/**
 * Brings Postgres's tables up to date: the server's and Better Auth's (users' libraries are files
 * of their own, brought up to date as they open).
 */
export async function migrateAll(pool: Pool, auth: ReturnType<typeof createServer>['auth']) {
  await migrateServer(pool)
  const { runMigrations } = await getMigrations(auth.options)
  await runMigrations()
}
