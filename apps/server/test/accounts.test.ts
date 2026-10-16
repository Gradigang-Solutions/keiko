import { createTestApp } from '@keiko/commands/testing'
import { AccountError } from '@keiko/data'
import { existsSync } from 'node:fs'
import { expect, test } from 'vitest'
import { pool } from './syncBackend.ts'
import { testServer, URL } from './testServer.ts'

const server = testServer()
const { fetch, newUser, signIn } = server

test('a signed-in session syncs as its own user', async () => {
  const userId = await newUser()
  const { sync } = await signIn(userId)
  const mac = createTestApp({ server: { forUser: () => sync }, deviceId: 'mac' })
  await mac.bus.execute('deck.create', { name: 'Mine', color: 'blue' })

  expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
  const rows = await server.libraries.storage.read(userId, (stored) => stored.rows(0, 100))
  expect(rows.flatMap((row) => (row.table === 'decks' ? [row.row] : []))).toMatchObject([
    { name: 'Mine' },
  ])
})

test('a request naming another account than its session’s is refused', async () => {
  const userId = await newUser()
  const { authorization } = await signIn(userId)
  const answer = async (path: string, account?: string) => {
    const response = await fetch(`${URL}${path}`, {
      method: 'GET',
      headers: { authorization, ...(account ? { 'x-keiko-account': account } : {}) },
    })
    return {
      status: response.status,
      reason: ((await response.json()) as { reason?: string }).reason,
    }
  }
  for (const path of ['/sync/status', '/devices', '/backups']) {
    expect((await answer(path)).status).toBe(200)
    expect((await answer(path, userId)).status).toBe(200)
    expect(await answer(path, 'someone-else')).toEqual({ status: 403, reason: 'anotherAccount' })
  }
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

  // The user's library file goes, and their devices.
  expect(existsSync(server.libraries.pathOf(userId))).toBe(false)
  const devices = await pool.query('SELECT 1 FROM keiko_devices WHERE user_id = $1', [userId])
  expect(devices.rowCount).toBe(0)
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
