import { randomUUID } from 'node:crypto'
import { createTestApp } from '@keiko/commands/testing'
import {
  AccountError,
  createHttpAccountService,
  createHttpSyncServer,
  type Fetch,
} from '@keiko/data'
import { deleteUserData, openPostgresStore } from '@keiko/store-postgres'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { deleteServerData } from '../src/schema.ts'
import { createServer, migrateAll } from '../src/server.ts'
import { pool } from './backend.ts'

const URL = 'http://keiko.test'
const { app, auth } = createServer({
  pool,
  secret: 'a-test-secret-that-is-long-enough-for-better-auth',
  publicUrl: URL,
  appUrl: 'http://app.keiko.test',
  trustedOrigins: [],
  providers: {},
  rateLimit: false,
})
const fetch: Fetch = async (input, init) => app.fetch(new Request(input, init))
const users: string[] = []

beforeAll(() => migrateAll(pool, auth))
afterAll(async () => {
  for (const userId of users) {
    await deleteUserData(pool, userId)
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
  }
}

test('a signed-in session syncs as its own user', async () => {
  const userId = await newUser()
  const { sync } = await signIn(userId)
  const mac = createTestApp({ server: { forUser: () => sync }, deviceId: 'mac' })
  await mac.bus.execute('deck.create', { name: 'Mine', color: 'blue' })

  expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
  const store = await openPostgresStore({ pool, userId })
  expect((await store.all('decks')).map((deck) => deck.name)).toEqual(['Mine'])
})

test('a removed device’s session is refused; the other devices go on', async () => {
  const userId = await newUser()
  const mac = await signIn(userId)
  const phone = await signIn(userId)
  const register = await fetch(`${URL}/devices`, {
    method: 'POST',
    headers: {
      authorization: mac.authorization,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ deviceId: 'mac', name: 'Mac', platform: 'web' }),
  })
  expect(register.ok).toBe(true)

  await phone.account.removeDevice('mac')
  await phone.account.removeDevice('mac')

  await expect(mac.sync.pull(0, null)).rejects.toMatchObject({ status: 401 })
  expect(await phone.sync.pull(0, null)).toMatchObject({ head: 0 })
})

test('deleting the account needs a fresh sign-in, then removes its stream, devices and sessions', async () => {
  const userId = await newUser()
  const old = await signIn(userId, new Date(Date.now() - 60 * 60 * 1000))
  const fresh = await signIn(userId)
  const mac = createTestApp({ server: { forUser: () => fresh.sync }, deviceId: 'mac' })
  await mac.bus.execute('deck.create', { name: 'Mine', color: 'blue' })
  await mac.bus.execute('sync.run')

  await expect(old.account.deleteAccount()).rejects.toThrow(
    new AccountError(400, 'Sign in again to delete your account'),
  )
  await fresh.account.deleteAccount()

  for (const table of ['keiko_events', 'keiko_streams', 'keiko_devices', 't_decks']) {
    const rows = await pool.query(`SELECT 1 FROM ${table} WHERE user_id = $1`, [userId])
    expect({ table, rows: rows.rowCount }).toEqual({ table, rows: 0 })
  }
  expect((await pool.query('SELECT 1 FROM "user" WHERE id = $1', [userId])).rowCount).toBe(0)
  for (const session of [old, fresh]) {
    await expect(session.sync.pull(0, null)).rejects.toMatchObject({ status: 401 })
  }
})

const post = (path: string, headers: Record<string, string>, body?: unknown) =>
  fetch(`${URL}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

test('a recovery key comes only from a fresh sign-in, and exchanges for a grant', async () => {
  const userId = await newUser()
  const old = await signIn(userId, new Date(Date.now() - 60 * 60 * 1000))
  const fresh = await signIn(userId)

  expect((await post('/account/recovery-key', { authorization: old.authorization })).status).toBe(
    403,
  )
  const issued = await post('/account/recovery-key', { authorization: fresh.authorization })
  const { recoveryKey } = (await issued.json()) as { recoveryKey: string }

  // Typed back loosely: case and dashes don't matter.
  const typed = recoveryKey.toLowerCase().replaceAll('-', ' ')
  expect(await (await post('/account/recover', {}, { recoveryKey: typed })).json()).toMatchObject({
    context: expect.any(String),
  })
  expect((await post('/account/recover', {}, { recoveryKey: 'AAAA-BBBB' })).status).toBe(404)
})
