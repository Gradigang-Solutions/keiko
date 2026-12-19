import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { createTestApp } from '@keiko/commands/testing'
import { formatHlc, hex, sha256, utf8, type ProposalRow } from '@keiko/core'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { pool } from './syncBackend.ts'
import { testServer, URL } from './testServer.ts'

const server = testServer({ google: true, files: true })
const { fetch, newUser, signIn, signUp } = server

const kept = new Map<string, unknown>()
let read = false
const SETTINGS = ['firstAdmin', 'registration', 'signUpMethods', 'storageQuota']

beforeAll(async () => {
  const { rows } = await pool.query<{ key: string; value: unknown }>(
    'SELECT key, value FROM keiko_settings WHERE key = ANY($1)',
    [SETTINGS],
  )
  for (const row of rows) kept.set(row.key, row.value)
  await pool.query(`DELETE FROM keiko_settings WHERE key = 'storageQuota'`)
  read = true
})

afterAll(async () => {
  if (!read) return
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
  await pool.query(
    `INSERT INTO keiko_settings (key, value) VALUES ('firstAdmin', to_jsonb($1::text))
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [userId],
  )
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
    ['DELETE', `/admin/accounts/${userId}`],
    ['GET', '/admin/registration'],
    ['PUT', '/admin/registration', { mode: 'open' }],
    ['POST', '/admin/invites', { id: randomUUID(), label: 'x', maxUses: 1, expiresAt: null }],
    ['DELETE', `/admin/invites/${randomUUID()}`],
    ['DELETE', '/admin/invites/spent'],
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

test('the admin’s account can’t be deleted, by the admin or from Settings', async () => {
  const admin = await newAdmin()
  const adminId = (
    await pool.query<{ value: string }>(
      `SELECT value #>> '{}' AS value FROM keiko_settings WHERE key = 'firstAdmin'`,
    )
  ).rows[0]!.value

  expect((await call(admin, 'DELETE', `/admin/accounts/${adminId}`)).status).toBe(400)
  await expect((await signIn(adminId)).account.deleteAccount()).rejects.toMatchObject({
    status: 403,
  })
  expect((await pool.query('SELECT 1 FROM "user" WHERE id = $1', [adminId])).rowCount).toBe(1)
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

test('an account keeps syncing over its storage limit; its files wait on the device until they fit', async () => {
  const admin = await newAdmin()
  const userId = await newUser()
  const session = await signIn(userId)
  const map = utf8('a map of the Nile')
  const blobId = hex(sha256(map))
  const files = {
    async upload(blobIds: readonly string[]) {
      for (const id of blobIds) if (id === blobId) await session.files.upload(map)
    },
  }
  const mac = createTestApp({
    server: { forUser: () => session.sync },
    deviceId: 'mac',
    sync: { files },
  })
  mac.files.upload(blobId)
  const { deckId } = await mac.bus.execute('deck.create', { name: 'Geography', color: 'blue' })
  await mac.bus.execute('media.add', { name: 'nile.png', blobId, size: map.length })
  await mac.bus.execute('note.create', {
    deckId,
    noteTypeId: 'basic',
    fields: { Front: 'Which river? <img src="nile.png">', Back: 'The Nile' },
    tags: [],
  })
  const stored = async () =>
    (await session.files.fetchBatch([{ hash: blobId, size: map.length }])).length === 1

  await call(admin, 'PUT', `/admin/accounts/${userId}/quota`, { quota: 1 })
  expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'synced', filesWaiting: 1 })
  expect((await session.sync.pull(0, null)).rows.some((row) => row.table === 'notes')).toBe(true)
  expect(await stored()).toBe(false)

  await call(admin, 'PUT', `/admin/accounts/${userId}/quota`, { quota: 'default' })
  expect((await mac.bus.execute('sync.run')).filesWaiting).toBeUndefined()
  expect(await stored()).toBe(true)
})

test('a push that frees much of a library compacts its file', async () => {
  const userId = await newUser()
  const session = await signIn(userId)
  const mac = createTestApp({ server: { forUser: () => session.sync }, deviceId: 'mac' })
  const proposal = (text: string): ProposalRow => ({
    id: randomUUID(),
    status: 'discarded',
    source: { actor: 'ai', chatId: null },
    items: [
      {
        itemId: randomUUID(),
        commandId: 'note.update',
        params: {},
        status: 'accepted',
        preview: [{ table: 'notes', id: randomUUID(), before: null, after: { text } }],
      },
    ],
    createdAt: 1,
    closedAt: 1,
  })
  const write = async (row: ProposalRow) => {
    mac.clock.advance(1000)
    await mac.store.transaction((tx) => tx.put('proposals', row), {
      hlc: formatHlc({ ms: mac.clock.now(), counter: 0, node: 'mac' }),
    })
    await mac.bus.execute('sync.run')
  }
  const big = proposal('x'.repeat(12 * 1024 * 1024))
  await write(big)
  const grown = server.libraries.sizeOf(userId)
  expect(grown).toBeGreaterThan(12 * 1024 * 1024)

  await write({ ...big, items: proposal('').items })
  expect(server.libraries.sizeOf(userId)).toBeLessThan(grown / 4)
})

async function syncADeck(userId: string) {
  const session = await signIn(userId)
  const mac = createTestApp({ server: { forUser: () => session.sync }, deviceId: 'mac' })
  await mac.bus.execute('deck.create', { name: 'Mine', color: 'blue' })
  await mac.bus.execute('sync.run')
}

test('a library file uses 16 KB pages, an older one from its next push', async () => {
  const pageSize = (userId: string) => {
    const db = new DatabaseSync(server.libraries.pathOf(userId), { readOnly: true })
    try {
      return db.prepare('PRAGMA page_size').get()!['page_size']
    } finally {
      db.close()
    }
  }
  const fresh = await newUser()
  await syncADeck(fresh)
  expect(pageSize(fresh)).toBe(16 * 1024)

  const older = await newUser()
  const made = new DatabaseSync(server.libraries.pathOf(older))
  made.exec('PRAGMA page_size = 4096')
  made.exec('PRAGMA journal_mode = WAL')
  made.exec(
    'CREATE TABLE upload_parts (upload_id TEXT NOT NULL, part INTEGER NOT NULL, rows TEXT NOT NULL, PRIMARY KEY (upload_id, part))',
  )
  made.close()
  expect(pageSize(older)).toBe(4096)
  await syncADeck(older)
  expect(pageSize(older)).toBe(16 * 1024)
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

test('an account’s files count as soon as its library uses them', async () => {
  const admin = await newAdmin()
  const user = await newUser()
  const photo = utf8('a photo taken just now')
  await holdInDeck(user, { 'photo.png': photo })
  expect((await call(admin, 'GET', `/admin/accounts/${user}`)).body['fileBytes']).toBe(photo.length)
})

test('a file several accounts hold counts whole for each while they use it', async () => {
  const admin = await newAdmin()
  const shared = utf8('the periodic table, in colour')
  const own = utf8('a photo of the lab bench')
  const first = await newUser()
  const second = await newUser()
  const deleteFirst = await holdInDeck(first, { 'table.png': shared, 'bench.png': own })
  await holdInDeck(second, { 'table.png': shared })
  const charged = async () =>
    Promise.all(
      [first, second].map(
        async (userId) => (await call(admin, 'GET', `/admin/accounts/${userId}`)).body['fileBytes'],
      ),
    )

  expect(await charged()).toEqual([shared.length + own.length, shared.length])
  await deleteFirst()
  expect(await charged()).toEqual([0, shared.length])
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
