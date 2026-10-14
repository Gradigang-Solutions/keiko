import { randomUUID } from 'node:crypto'
import {
  createHttpAccountService,
  createHttpBackups,
  createHttpFiles,
  createHttpSyncServer,
  type Fetch,
} from '@keiko/data'
import { deleteUserData } from '@keiko/store-postgres'
import { afterAll, beforeAll } from 'vitest'
import { deleteServerData } from '../src/schema.ts'
import { createServer, migrateAll } from '../src/server.ts'
import { pool } from './syncBackend.ts'

export const URL = 'http://keiko.test'

/**
 * The local stack's Garage (`docker compose up`), or KEIKO_TEST_S3_ENDPOINT: the same
 * development key and bucket as docker-compose.yml.
 */
const garage = {
  endpoint: process.env['KEIKO_TEST_S3_ENDPOINT'] ?? 'http://localhost:3900',
  publicEndpoint: process.env['KEIKO_TEST_S3_ENDPOINT'] ?? 'http://localhost:3900',
  region: 'garage',
  bucket: 'keiko',
  accessKeyId: 'GK000000000000000000000000',
  secretAccessKey: '0'.repeat(64),
}

/**
 * The whole server for a test file, called in process (no port), on the test database; with
 * files on the local Garage when `files` is set (each user may store `quota` bytes). Registers
 * its set-up and clean-up hooks.
 */
export function testServer({ files = false, quota }: { files?: boolean; quota?: number } = {}) {
  const server = createServer({
    pool,
    secret: 'a-test-secret-that-is-long-enough-for-better-auth',
    publicUrl: URL,
    appUrl: 'http://app.keiko.test',
    trustedOrigins: [],
    providers: {},
    rateLimit: false,
    ...(files ? { files: { ...garage, ...(quota ? { quota } : {}) } } : {}),
  })
  const { app, auth } = server
  // Requests to the API go to the app; to the store, over the network.
  const fetch: Fetch = async (input, init) =>
    input.startsWith(URL)
      ? app.fetch(new Request(input, init as RequestInit))
      : globalThis.fetch(input, init as RequestInit)
  const users: string[] = []

  beforeAll(() => migrateAll(pool, auth))
  afterAll(async () => {
    for (const userId of users) {
      await deleteUserData(pool, userId)
      await server.files?.deleteUser(userId)
      await deleteServerData(pool, userId)
      await pool.query('DELETE FROM "user" WHERE id = $1', [userId])
    }
    await pool.end()
  })

  /** A user as a provider sign-in would make it (verified email), with no provider involved. */
  async function newUser() {
    const context = await auth.$context
    const userId = randomUUID()
    users.push(userId)
    await context.adapter.create({
      model: 'user',
      forceAllowId: true,
      data: {
        id: userId,
        name: 'Test',
        email: `${userId}@example.com`,
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    })
    return userId
  }

  /** A signed-in session of `userId`, as a device holds its bearer token. */
  async function signIn(userId: string, signedInAt = new Date()) {
    const context = await auth.$context
    const session = await context.internalAdapter.createSession(
      userId,
      false,
      { createdAt: signedInAt },
      true,
    )
    const authorization = `Bearer ${session.token}`
    const options = { url: URL, fetch, headers: () => ({ authorization }) }
    return {
      authorization,
      sync: createHttpSyncServer(options),
      account: createHttpAccountService(options),
      files: createHttpFiles(options),
      backups: createHttpBackups(options),
    }
  }

  return { ...server, fetch, newUser, signIn }
}
