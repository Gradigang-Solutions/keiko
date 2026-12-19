import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createTestApp } from '@keiko/commands/testing'
import { utf8 } from '@keiko/core'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { pool } from './syncBackend.ts'
import { testServer, URL } from './testServer.ts'

const server = testServer({ google: true, files: true })
const { fetch, newUser, signIn, signUp } = server

const kept = new Map<string, unknown>()
let admins: string[] | null = null
const SETTINGS = ['firstAdmin', 'registration', 'signUpMethods', 'storageQuota', 'sharedFiles']

beforeAll(async () => {
  const { rows } = await pool.query<{ key: string; value: unknown }>(
    'SELECT key, value FROM keiko_settings WHERE key = ANY($1)',
    [SETTINGS],
  )
  for (const row of rows) kept.set(row.key, row.value)
  admins = (await pool.query<{ user_id: string }>('SELECT user_id FROM keiko_admins')).rows.map(
    (row) => row.user_id,
  )
})

afterAll(async () => {
  if (admins === null) return
  await pool.query('DELETE FROM keiko_admins')
  for (const userId of admins) {
    await pool.query('INSERT INTO keiko_admins (user_id) VALUES ($1)', [userId])
  }
  for (const key of SETTINGS) {
    await pool.query('DELETE FROM keiko_settings WHERE key = $1', [key])
    if (kept.has(key)) {
      await pool.query('INSERT INTO keiko_settings (key, value) VALUES ($1, $2)', [
        key,
        JSON.stringify(kept.get(key)),
      ])
    }
  }
})

async function call(authorization: string, method: string, path: string, body?: unknown) {
  const response = await fetch(`${URL}${path}`, {
    method,
    headers: { authorization, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
  }
}

async function newAdmin() {
  const userId = await newUser()
  await pool.query('INSERT INTO keiko_admins (user_id) VALUES ($1)', [userId])
  return (await signIn(userId)).authorization
}

const passkeySignUp = async (invite?: string) =>
  (
    await fetch(`${URL}/account/passkey-signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(invite ? { invite } : {}),
    })
  ).status

test('the first account to sign up is the server’s admin; the next isn’t', async () => {
  await pool.query(`DELETE FROM keiko_settings WHERE key IN ('firstAdmin', 'registration')`)
  await pool.query('DELETE FROM keiko_admins')
  const first = await signUp(randomUUID())
  const second = await signUp(randomUUID())

  for (const [account, admin] of [
    [first, true],
    [second, false],
  ] as const) {
    expect(account.status).toBe(200)
    const { authorization } = await signIn(account.userId!)
    expect((await call(authorization, 'GET', '/admin/access')).body).toEqual({ admin })
  }
})

test('an account that isn’t an admin is refused every admin route', async () => {
  const userId = await newUser()
  const { authorization } = await signIn(userId)
  const routes = [
    ['GET', '/admin/overview'],
    ['GET', '/admin/accounts'],
    ['GET', `/admin/accounts/${userId}`],
    ['POST', `/admin/accounts/${userId}/sign-out`],
    ['PUT', `/admin/accounts/${userId}/role`, { admin: true }],
    ['DELETE', `/admin/accounts/${userId}`],
    ['GET', '/admin/registration'],
    ['PUT', '/admin/registration', { mode: 'open' }],
    ['POST', '/admin/invites', { id: randomUUID(), label: 'x', maxUses: 1, expiresAt: null }],
    ['DELETE', `/admin/invites/${randomUUID()}`],
    ['DELETE', '/admin/invites/spent'],
    ['POST', '/admin/files/collect'],
  ] as const

  for (const [method, path, body] of routes) {
    expect(await call(authorization, method, path, body)).toMatchObject({
      status: 403,
      body: { reason: 'notAdmin' },
    })
  }
  expect(await pool.query('SELECT 1 FROM "user" WHERE id = $1', [userId])).toMatchObject({
    rowCount: 1,
  })
})

test('a server with an admin but no first-admin record still follows its mode', async () => {
  const admin = await newAdmin()
  await call(admin, 'PUT', '/admin/registration', { mode: 'invite' })
  await pool.query(`DELETE FROM keiko_settings WHERE key = 'firstAdmin'`)

  expect(await signUp(randomUUID())).toMatchObject({ status: 403, code: 'invite_invalid' })
  expect(await passkeySignUp()).toBe(403)
  const { rows } = await pool.query(`SELECT 1 FROM keiko_settings WHERE key = 'firstAdmin'`)
  expect(rows).toHaveLength(0)
})

test('a closed server refuses new accounts; existing ones still sign in', async () => {
  const admin = await newAdmin()
  const existing = randomUUID()
  await call(admin, 'PUT', '/admin/registration', { mode: 'open' })
  expect((await signUp(existing)).status).toBe(200)

  expect((await call(admin, 'PUT', '/admin/registration', { mode: 'closed' })).status).toBe(200)

  expect((await signUp(existing)).status).toBe(200)
  expect(await signUp(randomUUID())).toMatchObject({ status: 403, code: 'registration_closed' })
  expect(await passkeySignUp()).toBe(403)
})

test('an invite-only server takes an account with a usable invite, and only then', async () => {
  const admin = await newAdmin()
  await call(admin, 'PUT', '/admin/registration', { mode: 'invite' })
  const invite = async (expiresAt: number | null) =>
    (
      await call(admin, 'POST', '/admin/invites', {
        id: randomUUID(),
        label: 'Study group',
        maxUses: 1,
        expiresAt,
      })
    ).body['code'] as string
  const once = await invite(null)
  const expired = await invite(Date.now() - 1000)

  expect(await signUp(randomUUID())).toMatchObject({ status: 403, code: 'invite_invalid' })
  expect(await passkeySignUp(once)).toBe(200)
  expect((await signUp(randomUUID(), once)).status).toBe(200)
  expect(await signUp(randomUUID(), once)).toMatchObject({ status: 403, code: 'invite_invalid' })
  expect(await passkeySignUp(once)).toBe(403)
  expect(await signUp(randomUUID(), expired)).toMatchObject({ status: 403, code: 'invite_invalid' })
  expect(await passkeySignUp(expired)).toBe(403)

  const open = await invite(null)
  await call(admin, 'DELETE', '/admin/invites/spent')
  const { invites } = (await call(admin, 'GET', '/admin/registration')).body as {
    invites: { code: string }[]
  }
  const left = invites.map((link) => link.code)
  expect(left).toContain(open)
  expect(left).not.toContain(once)
  expect(left).not.toContain(expired)
})

test('an admin deletes an account with its library, files and devices', async () => {
  const admin = await newAdmin()
  const userId = await newUser()
  const session = await signIn(userId)
  const mac = createTestApp({ server: { forUser: () => session.sync }, deviceId: 'mac' })
  await mac.bus.execute('deck.create', { name: 'Mine', color: 'blue' })
  await mac.bus.execute('sync.run')
  await session.account.registerDevice({ deviceId: 'mac', name: 'Mac', platform: 'web' })
  await session.files.upload(utf8('a diagram of the nephron'))
  const stored = async () =>
    (await server.files!.deleteUnreferenced(userId, new Set(), 0)).stored.count
  expect(await stored()).toBe(1)

  expect((await call(admin, 'GET', `/admin/accounts/${userId}`)).body).toMatchObject({
    userId,
    deviceCount: 1,
  })
  expect((await call(admin, 'GET', `/admin/accounts?search=${userId}`)).body).toMatchObject({
    accounts: [{ userId }],
  })
  expect((await call(admin, 'GET', '/admin/overview')).status).toBe(200)

  expect((await call(admin, 'DELETE', `/admin/accounts/${userId}`)).status).toBe(200)

  expect(existsSync(server.libraries.pathOf(userId))).toBe(false)
  expect(await stored()).toBe(0)
  for (const table of ['"user" WHERE id', 'keiko_devices WHERE user_id']) {
    expect((await pool.query(`SELECT 1 FROM ${table} = $1`, [userId])).rowCount).toBe(0)
  }
  await expect(session.sync.pull(0, null)).rejects.toMatchObject({ status: 401 })
})

test('an account over its storage limit can’t sync or upload until an admin raises it', async () => {
  const admin = await newAdmin()
  const userId = await newUser()
  const { authorization, files } = await signIn(userId)
  const pull = async () =>
    fetch(`${URL}/sync/pull?after=0`, { method: 'GET', headers: { authorization } })
  expect((await pull()).status).toBe(200)

  await call(admin, 'PUT', '/admin/storage', { quota: 0 })
  await files.upload(utf8('a page of notes')).catch(() => {})
  try {
    const refused = await pull()
    expect(refused.status).toBe(403)
    expect(await refused.json()).toMatchObject({ reason: 'storageFull' })
    await expect(files.upload(utf8('a map of the Nile'))).rejects.toMatchObject({ status: 403 })

    await call(admin, 'PUT', `/admin/accounts/${userId}/quota`, { quota: 'unlimited' })
    expect((await pull()).status).toBe(200)
    await files.upload(utf8('a map of the Nile'))
  } finally {
    await call(admin, 'PUT', '/admin/storage', { quota: null })
  }
})

test('an account reads its own storage and limit', async () => {
  const admin = await newAdmin()
  const userId = await newUser()
  const { authorization } = await signIn(userId)
  await call(admin, 'PUT', `/admin/accounts/${userId}/quota`, { quota: 1_000_000 })
  expect((await call(authorization, 'GET', '/account/storage')).body).toMatchObject({
    limit: 1_000_000,
    usedBytes: expect.any(Number),
  })
})

async function holdInDeck(userId: string, files: Record<string, Uint8Array>) {
  const session = await signIn(userId)
  const device = createTestApp({ server: { forUser: () => session.sync }, deviceId: randomUUID() })
  const { deckId } = await device.bus.execute('deck.create', { name: 'Chemistry', color: 'blue' })
  for (const [name, bytes] of Object.entries(files)) {
    const blobId = await session.files.upload(bytes)
    device.files.upload(blobId)
    await device.bus.execute('media.add', { name, blobId, size: bytes.length })
    await device.bus.execute('note.create', {
      deckId,
      noteTypeId: 'basic',
      fields: { Front: `<img src="${name}">`, Back: name },
      tags: [],
    })
  }
  await device.bus.execute('sync.run')
  return async () => {
    await device.bus.execute('deck.delete', { deckId, cards: 'delete' }, { confirmed: true })
    await device.bus.execute('sync.run')
  }
}

test('running the file job measures an account’s files at once', async () => {
  const admin = await newAdmin()
  const user = await newUser()
  const photo = utf8('a photo taken just now')
  await holdInDeck(user, { 'photo.png': photo })
  expect((await call(admin, 'POST', '/admin/files/collect')).status).toBe(200)
  expect((await call(admin, 'GET', `/admin/accounts/${user}`)).body['fileBytes']).toBe(photo.length)
})

test('a file several accounts hold counts whole for each, or split between them while they use it', async () => {
  const admin = await newAdmin()
  const shared = utf8('the periodic table, in colour')
  const own = utf8('a photo of the lab bench')
  const first = await newUser()
  const second = await newUser()
  const deleteFirst = await holdInDeck(first, { 'table.png': shared, 'bench.png': own })
  await holdInDeck(second, { 'table.png': shared })
  const collect = () => call(admin, 'POST', '/admin/files/collect')
  const charged = async () =>
    Promise.all(
      [first, second].map(
        async (userId) => (await call(admin, 'GET', `/admin/accounts/${userId}`)).body['fileBytes'],
      ),
    )

  try {
    await collect()
    expect(await charged()).toEqual([shared.length + own.length, shared.length])
    await call(admin, 'PUT', '/admin/storage', { sharedFiles: 'split' })
    expect(await charged()).toEqual([
      Math.round(shared.length / 2 + own.length),
      Math.round(shared.length / 2),
    ])
    await deleteFirst()
    await collect()
    expect(await charged()).toEqual([0, shared.length])
  } finally {
    await call(admin, 'PUT', '/admin/storage', { sharedFiles: 'full' })
  }
})

test('sign-ups follow the allowed methods', async () => {
  const admin = await newAdmin()
  await call(admin, 'PUT', '/admin/registration', { mode: 'open' })
  const rules = (body: unknown) => call(admin, 'PUT', '/admin/registration/rules', body)
  try {
    await rules({ methods: ['google'] })
    expect(await passkeySignUp()).toBe(403)
  } finally {
    await rules({ methods: ['google', 'github', 'discord', 'passkey'] })
  }
})
