import { randomUUID } from 'node:crypto'
import type { SyncSuiteBackend } from '@keiko/commands/sync-suite'
import {
  createHttpSyncServer,
  createTestSyncServer,
  type SyncServiceOptions,
  type TestSyncServer,
} from '@keiko/data'
import { createPostgresSyncStorage, deleteUserData, migrate } from '@keiko/store-postgres'
import { Pool } from 'pg'
import { createApp } from '../src/app.ts'

/**
 * The test database: the local stack's (`docker compose up`), or KEIKO_TEST_DATABASE_URL.
 * `pnpm test:server` runs these tests.
 */
export const pool = new Pool({
  connectionString:
    process.env['KEIKO_TEST_DATABASE_URL'] ?? 'postgres://keiko:keiko@localhost:5432/keiko',
})

/** Tests sign in with a bearer token that is the user id (sessions come with accounts, S3). */
const bearerUser = (request: Request) =>
  request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? null

/** Every user a test made, to delete afterwards. */
const users = new Set<string>()

/**
 * A server the way devices reach it: the API app, called in process (no port), on Postgres.
 * Its users are its own: each server's ids are prefixed, so tests share the database safely.
 * Servers given the same `users` prefix serve the same users, as two server processes would.
 */
export async function createHttpTestServer({
  users: shared,
  ...options
}: SyncServiceOptions & { users?: string } = {}) {
  await migrate(pool)
  const storage = createPostgresSyncStorage({ pool })
  const app = createApp({ storage, userOf: bearerUser, ...options })
  const inner = createTestSyncServer(storage, options)
  const prefix = shared ?? `test-${randomUUID()}`
  const user = (userId: string) => {
    const id = `${prefix}-${userId}`
    users.add(id)
    return id
  }
  const fetch = async (
    input: string,
    init: { method: string; headers: Record<string, string>; body?: string },
  ) => app.fetch(new Request(input, init))
  const server: TestSyncServer = {
    forUser: (userId) =>
      createHttpSyncServer({
        url: 'http://keiko.test',
        fetch,
        headers: () => ({ authorization: `Bearer ${user(userId)}` }),
      }),
    appendUnchecked: (userId, events) => inner.appendUnchecked(user(userId), events),
    projection: (userId) => inner.projection(user(userId)),
    head: (userId) => inner.head(user(userId)),
    run: (userId, runId) => inner.run(user(userId), runId),
  }
  return { server, app, users: prefix }
}

export const httpBackend: SyncSuiteBackend = {
  create: async (options) => (await createHttpTestServer(options)).server,
  async cleanup() {
    for (const userId of users) await deleteUserData(pool, userId)
    users.clear()
  },
  // Each sync goes through HTTP and Postgres here: fewer runs keep the suite within a minute.
  convergenceRuns: 100,
}
