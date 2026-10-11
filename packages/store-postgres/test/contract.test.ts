import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll } from 'vitest'
import pg from 'pg'
import { storeContract } from '@keiko/data/contract'
import { deleteUserData, migrate, openPostgresStore } from '../src/index.ts'

/**
 * The storage contract on Postgres. Needs the local stack's database (`docker compose up`), or
 * KEIKO_TEST_DATABASE_URL; `pnpm test:server` runs it.
 */
const pool = new pg.Pool({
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
    return openPostgresStore({ pool, userId, ...options })
  },
  async cleanup() {
    for (const userId of users.splice(0)) await deleteUserData(pool, userId)
  },
})
