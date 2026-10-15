import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { Pool } from 'pg'
import { projections } from '@keiko/core'
import { storeContract } from '@keiko/data/contract'
import {
  createPostgresSyncStorage,
  deleteUserData,
  migrate,
  openPostgresStore,
} from '../src/index.ts'

/**
 * The storage contract on Postgres. Needs the local stack's database (`docker compose up`), or
 * KEIKO_TEST_DATABASE_URL; `pnpm test:server` runs it.
 */
const pool = new Pool({
  connectionString:
    process.env['KEIKO_TEST_DATABASE_URL'] ?? 'postgres://keiko:keiko@localhost:5432/keiko',
})
const users: string[] = []

beforeAll(() => migrate(pool))
afterAll(() => pool.end())

storeContract('postgres', {
  async create(options) {
    // Each store is a user of its own, as on the server.
    const userId = `test-${randomUUID()}`
    users.push(userId)
    // A listener that throws is part of the contract: its error is expected, not logged.
    return openPostgresStore({ pool, userId, onListenerError: () => {}, ...options })
  },
  async cleanup() {
    for (const userId of users.splice(0)) await deleteUserData(pool, userId)
  },
})

test('a projection added since a user was last opened is reported as never built', async () => {
  const userId = `test-${randomUUID()}`
  const added = projections.at(-1)!
  try {
    await openPostgresStore({ pool, userId, projections: projections.slice(0, -1) })
    const store = await openPostgresStore({ pool, userId })
    const versions = await store.projectionVersions()
    expect(versions).not.toHaveProperty(added.name)
    expect(Object.keys(versions)).toHaveLength(projections.length - 1)
  } finally {
    await deleteUserData(pool, userId)
  }
})

test('the sync storage rebuilds the projections an update changed before checking pushes', async () => {
  const userId = `test-${randomUUID()}`
  try {
    // Last opened by a server whose schedules were an older version.
    await openPostgresStore({
      pool,
      userId,
      projections: projections.map((p) =>
        p.name === 'schedules' ? { ...p, version: p.version - 1 } : p,
      ),
    })
    const store = await createPostgresSyncStorage({ pool }).projection(userId)
    const versions = await store.projectionVersions()
    for (const projection of projections) expect(versions[projection.name]).toBe(projection.version)
  } finally {
    await deleteUserData(pool, userId)
  }
})
