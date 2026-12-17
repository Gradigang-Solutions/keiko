import { createTestApp } from '@keiko/commands/testing'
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
  for (const path of ['/sync/status', '/devices']) {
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

  await expect(old.account.deleteAccount()).rejects.toMatchObject({
    status: 400,
    reason: 'freshSignIn',
  })
  await fresh.account.deleteAccount()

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

  const typed = recoveryKey.toLowerCase().replaceAll('-', ' ')
  expect(await (await post('/account/recover', {}, { recoveryKey: typed })).json()).toMatchObject({
    context: expect.any(String),
  })
  expect((await post('/account/recover', {}, { recoveryKey: 'AAAA-BBBB' })).status).toBe(404)
})

async function addPasskey(userId: string, name: string) {
  const context = await server.auth.$context
  return context.adapter.create<Record<string, unknown>, { id: string }>({
    model: 'passkey',
    data: {
      userId,
      name,
      publicKey: 'key',
      credentialID: `credential-${userId}`,
      counter: 0,
      deviceType: 'multiDevice',
      backedUp: true,
      createdAt: new Date(),
    },
  })
}

test('a sign-in method is removed from a fresh sign-in only, and never the last', async () => {
  const userId = await newUser()
  const context = await server.auth.$context
  const passkey = await addPasskey(userId, 'Mac')
  const github = await context.internalAdapter.createAccount({
    userId,
    providerId: 'github',
    accountId: `github-${userId}`,
  })
  const old = await signIn(userId, new Date(Date.now() - 60 * 60 * 1000))
  const fresh = await signIn(userId)
  expect(await old.account.listSignInMethods()).toMatchObject([
    { id: passkey.id, kind: 'passkey', name: 'Mac' },
    { id: github.id, kind: 'github' },
  ])

  await expect(old.account.removeSignInMethod(github.id)).rejects.toMatchObject({
    status: 403,
    reason: 'freshSignIn',
  })
  await fresh.account.removeSignInMethod(github.id)
  await fresh.account.removeSignInMethod(github.id)
  await expect(fresh.account.removeSignInMethod(passkey.id)).rejects.toMatchObject({
    status: 409,
  })
  expect(await fresh.account.listSignInMethods()).toMatchObject([{ id: passkey.id }])
})

test('a passkey is renamed by its own account only', async () => {
  const userId = await newUser()
  const passkey = await addPasskey(userId, 'Keiko')
  const owner = await signIn(userId)
  const other = await signIn(await newUser())

  await owner.account.renamePasskey(passkey.id, 'Work laptop')
  await expect(other.account.renamePasskey(passkey.id, 'Mine')).rejects.toMatchObject({
    status: 401,
  })
  expect(await owner.account.listSignInMethods()).toMatchObject([
    { id: passkey.id, name: 'Work laptop' },
  ])
})

test('linking a provider needs a fresh sign-in', async () => {
  const userId = await newUser()
  const old = await signIn(userId, new Date(Date.now() - 60 * 60 * 1000))
  const answer = await post(
    '/auth/link-social',
    { authorization: old.authorization },
    { provider: 'github' },
  )
  expect(answer.status).toBe(403)
  expect(await answer.json()).toMatchObject({ code: 'SESSION_EXPIRED' })
})
