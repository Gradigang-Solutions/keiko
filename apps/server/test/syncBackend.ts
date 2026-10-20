import { randomUUID } from 'node:crypto'
import type { SyncSuiteBackend } from '@keiko/commands/sync-suite'
import {
  createHttpSyncServer,
  createTestSyncServer,
  type Fetch,
  type SyncServiceOptions,
  type TestSyncServer,
} from '@keiko/data'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSqliteLibraries, type SqliteLibraries } from '@keiko/store-sqlite/server'
import { Pool } from 'pg'
import { syncRoutes } from '../src/sync/routes.ts'

/**
 * The test database: the local stack's (`docker compose up`), or KEIKO_TEST_DATABASE_URL.
 * `pnpm test:server` runs these tests.
 */
export const pool = new Pool({
  connectionString:
    process.env['KEIKO_TEST_DATABASE_URL'] ?? 'postgres://keiko:keiko@localhost:5432/keiko',
})

/**
 * Tests sign in with a bearer token that is the user id, as its own session (sessions come with
 * accounts, S3).
 */
function bearerUser(request: Request) {
  const userId = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
  return userId ? { userId, sessionId: userId } : null
}

/** Every user a test made, to delete afterwards. */
const users = new Set<string>()

/**
 * Users' library files, per `users` prefix: servers given the same prefix serve the same users
 * from the same open files, as one server process does (storage.md §3).
 */
const libraries = new Map<string, { dir: string; libraries: SqliteLibraries }>()
function librariesFor(prefix: string): SqliteLibraries {
  const key = prefix
  let found = libraries.get(key)
  if (!found) {
    const dir = mkdtempSync(join(tmpdir(), 'keiko-server-'))
    found = { dir, libraries: createSqliteLibraries({ dir }) }
    libraries.set(key, found)
  }
  return found.libraries
}

/**
 * A server the way devices reach it: the API app, called in process (no port), on Postgres.
 * Its users are its own: each server's ids are prefixed, so tests share the database safely.
 * Servers given the same `users` prefix serve the same users, from the same open files.
 */
export async function createHttpTestServer({
  users: shared,
  ...options
}: SyncServiceOptions & { users?: string } = {}) {
  const prefix = shared ?? `test-${randomUUID()}`
  const { storage } = librariesFor(prefix)
  const app = syncRoutes({ storage, userOf: bearerUser, ...options })
  const inner = createTestSyncServer(storage, options)
  const user = (userId: string) => {
    const id = `${prefix}-${userId}`
    users.add(id)
    return id
  }
  const fetch: Fetch = async (input, init) => app.fetch(new Request(input, init as RequestInit))
  const server: TestSyncServer = {
    forUser: (userId) =>
      createHttpSyncServer({
        url: 'http://keiko.test',
        fetch,
        headers: () => ({ authorization: `Bearer ${user(userId)}` }),
      }),
    rows: (userId) => inner.rows(user(userId)),
    head: (userId) => inner.head(user(userId)),
    inject: (userId, rows) => inner.inject(user(userId), rows),
  }
  return { server, app, users: prefix }
}

export const httpBackend: SyncSuiteBackend = {
  create: async (options) => (await createHttpTestServer(options)).server,
  async cleanup() {
    users.clear()
    for (const { dir, libraries: open } of libraries.values()) {
      await open.close()
      rmSync(dir, { recursive: true, force: true })
    }
    libraries.clear()
  },
  // Each sync goes through HTTP and users' files here: fewer runs keep the suite within a minute.
  convergenceRuns: 100,
}
