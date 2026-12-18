import { randomUUID } from 'node:crypto'
import {
  createHttpAccountService,
  createHttpFiles,
  createHttpSyncServer,
  type Fetch,
} from '@keiko/data'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll } from 'vitest'
import { deleteServerData } from '../src/schema.ts'
import { createServer, migrateAll, type ServerConfig } from '../src/server.ts'
import { pool } from './syncBackend.ts'

// On loopback: an MCP resource is HTTPS, or HTTP on loopback only (`@better-auth/mcp`).
export const URL = 'http://localhost:4100'

/** The local stack's Garage (`docker compose up`), or KEIKO_TEST_S3_ENDPOINT. */
const garage = {
  endpoint: process.env['KEIKO_TEST_S3_ENDPOINT'] ?? 'http://localhost:3900',
  publicEndpoint: process.env['KEIKO_TEST_S3_ENDPOINT'] ?? 'http://localhost:3900',
  region: 'garage',
  bucket: 'keiko',
  accessKeyId: 'GK000000000000000000000000',
  secretAccessKey: '0'.repeat(64),
}

export const METRICS_TOKEN = 'test-metrics-token'

const stubGoogle: NonNullable<ServerConfig['providers']['google']> = {
  clientId: 'test',
  clientSecret: 'test',
  verifyIdToken: async () => true,
  getUserInfo: async (tokens) => ({
    user: {
      email: `${tokens.idToken}@example.com`,
      emailVerified: true,
      name: 'Test',
    },
    data: { sub: tokens.idToken } as never,
  }),
}

/** Registers its set-up and clean-up hooks. */
export function testServer({
  files = false,
  google = false,
  push,
}: { files?: boolean; google?: boolean; push?: ServerConfig['push'] } = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'keiko-server-'))
  const server = createServer({
    pool,
    dataDir,
    // The local stack's own: MCP tokens' signing keys are kept in the shared database, encrypted with it.
    secret: 'local-development-secret-not-for-production',
    publicUrl: URL,
    appUrl: 'http://app.keiko.test',
    trustedOrigins: [],
    providers: google ? { google: stubGoogle } : {},
    metricsToken: METRICS_TOKEN,
    rateLimit: false,
    ...(files ? { files: garage } : {}),
    ...(push ? { push } : {}),
  })
  const { app, auth } = server
  const fetch: Fetch = async (input, init) =>
    input.startsWith(URL)
      ? app.fetch(new Request(input, init as RequestInit))
      : globalThis.fetch(input, init as RequestInit)
  const users: string[] = []

  beforeAll(() => migrateAll(pool, auth))
  afterAll(async () => {
    for (const userId of users) {
      await server.libraries.deleteUser(userId)
      await server.files?.deleteUser(userId)
      await deleteServerData(pool, userId)
      await pool.query('DELETE FROM "user" WHERE id = $1', [userId])
    }
    await pool.end()
    await server.libraries.close()
    await server.mcpLibraries.close()
    rmSync(dataDir, { recursive: true, force: true })
  })

  /** Verified email, with no provider involved. */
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
    }
  }

  async function signUp(subject: string, invite?: string) {
    const response = await app.fetch(
      new Request(`${URL}/auth/sign-in/social`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://app.keiko.test' },
        body: JSON.stringify({
          provider: 'google',
          idToken: { token: subject },
          ...(invite ? { additionalData: { invite } } : {}),
        }),
      }),
    )
    const body = (await response.json()) as { user?: { id: string }; code?: string }
    if (body.user && !users.includes(body.user.id)) users.push(body.user.id)
    return { status: response.status, userId: body.user?.id ?? null, code: body.code ?? null }
  }

  return { ...server, fetch, newUser, signIn, signUp }
}
