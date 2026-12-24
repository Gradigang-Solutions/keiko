import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTestApp } from '@keiko/commands/testing'
import { hex, sha256, utf8 } from '@keiko/core'
import { expect, test } from 'vitest'
import { collectFiles, FILE_GRACE_MS } from '../src/files/collect.ts'
import { createServer } from '../src/server.ts'
import { pool } from './syncBackend.ts'
import { testServer, URL } from './testServer.ts'

// Needs the local stack's Garage as well as Postgres (`docker compose up`).
const server = testServer({ files: true })
const { fetch, newUser, signIn } = server

const grant = async (authorization: string, hash: string, size: number) =>
  (await fetch(`${URL}/files`, {
    method: 'POST',
    headers: { authorization, 'content-type': 'application/json' },
    body: JSON.stringify({ hash, size }),
  })) as Response

test('a file uploads through a signed URL, once, only as the bytes of its hash, and downloads', async () => {
  const { authorization, files } = await signIn(await newUser())
  const bytes = utf8('a picture of the Krebs cycle')
  const hash = await files.upload(bytes)
  expect(hash).toBe(hex(sha256(bytes)))
  expect(await (await grant(authorization, hash, bytes.length)).json()).toEqual({ exists: true })

  const next = utf8('a picture of the Calvin cycle')
  const { url, headers } = (await (
    await grant(authorization, hex(sha256(next)), next.length)
  ).json()) as { url: string; headers: Record<string, string> }
  const forged = await fetch(url, {
    method: 'PUT',
    headers,
    body: utf8('a picture of the citric cycle'),
  })
  expect(forged.ok).toBe(false)

  const urls = await files.urls([hash, hex(sha256(next))])
  const download = (await fetch(urls[hash]!, { method: 'GET', headers: {} })) as Response
  expect(new Uint8Array(await download.arrayBuffer())).toEqual(bytes)
  const absent = (await fetch(urls[hex(sha256(next))]!, { method: 'GET', headers: {} })) as Response
  expect(absent.status).toBe(404)
})

const packed = (text: string) => ({ hash: hex(sha256(utf8(text))), bytes: utf8(text) })

const asked = (file: { hash: string; bytes: Uint8Array }) => ({
  hash: file.hash,
  size: file.bytes.length,
})

test('small files go up and come back in batches, only as the bytes of their hashes', async () => {
  const { files } = await signIn(await newUser())
  const [first, second] = [packed('a picture of a cell'), packed('the sound of a word')]
  await files.uploadBatch([first, second])

  const found = await files.fetchBatch([first, second, packed('never sent')].map(asked))
  expect(found.toSorted((a, b) => (a.hash < b.hash ? -1 : 1))).toEqual(
    [first, second].toSorted((a, b) => (a.hash < b.hash ? -1 : 1)),
  )
  await expect(
    files.uploadBatch([{ hash: packed('one picture').hash, bytes: utf8('another picture') }]),
  ).rejects.toMatchObject({ status: 400 })
})

test('a push referencing a file the server doesn’t have yet goes through', async () => {
  const mac = await signIn(await newUser())
  const device = createTestApp({ server: { forUser: () => mac.sync }, deviceId: 'mac' })
  const topicId = '0199e000-0000-7000-8000-000000000001'
  await device.bus.execute('topic.create', { path: 'biology', topicId })
  const blobId = hex(sha256(utf8('a diagram')))
  device.files.upload(blobId) // On the device, not on the server.
  await device.bus.execute('topic.material.add', { topicId, kind: 'image', blobId })

  expect(await device.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
})

test('an account’s picture is served to anyone, and no other file of theirs', async () => {
  const userId = await newUser()
  const { files } = await signIn(userId)
  const picture = await files.upload(utf8('a square picture'))
  const other = await files.upload(utf8('a private note'))
  await pool.query('UPDATE "user" SET image = $2 WHERE id = $1', [
    userId,
    `${URL}/pictures/${userId}/${picture}`,
  ])
  const get = (hash: string) =>
    fetch(`${URL}/pictures/${userId}/${hash}`, { method: 'GET', headers: {} }) as Promise<Response>

  expect((await get(picture)).status).toBe(302)
  expect((await get(other)).status).toBe(404)
})

test('deleting the account deletes its files', async () => {
  const userId = await newUser()
  const { files, account } = await signIn(userId)
  const hash = await files.upload(utf8('a recording'))

  const [url] = Object.values(await server.files!.downloads(userId, [hash]))
  await account.deleteAccount()

  expect(((await fetch(url!, { method: 'GET', headers: {} })) as Response).status).toBe(404)
})

test('health is ok while the database and the store answer, and 503 when the store doesn’t', async () => {
  expect(await (await server.app.request('/health')).json()).toEqual({ ok: true })

  const unreachable = createServer({
    pool,
    dataDir: mkdtempSync(join(tmpdir(), 'keiko-server-')),
    secret: 'a-test-secret-that-is-long-enough-for-better-auth',
    publicUrl: URL,
    appUrl: 'http://app.keiko.test',
    trustedOrigins: [],
    providers: {},
    rateLimit: false,
    files: {
      endpoint: 'http://127.0.0.1:1',
      publicEndpoint: 'http://127.0.0.1:1',
      region: 'garage',
      bucket: 'keiko',
      accessKeyId: 'GK000000000000000000000000',
      secretAccessKey: '0'.repeat(64),
    },
  })
  expect((await unreachable.app.request('/health')).status).toBe(503)
})

test('a proposal’s images stay while it waits and for 30 days once closed, and count as used', async () => {
  const userId = await newUser()
  const session = await signIn(userId)
  const image = packed(`a map ${userId}`)
  await session.files.uploadBatch([image])
  const device = createTestApp({ server: { forUser: () => session.sync }, deviceId: 'mac' })
  const { deckId } = await device.bus.execute('deck.create', { name: 'Europe', color: 'green' })
  const proposed = await device.bus.call(
    'mcp',
    'note.batch.write',
    { deckId, noteTypeId: 'basic', notes: [{ fields: { Front: '![](map.png)', Back: 'A' } }] },
    { files: [{ name: 'map.png', hash: image.hash, size: image.bytes.length }] },
  )
  if (proposed.status !== 'proposed') throw new Error('expected a proposal')
  await device.bus.execute('sync.run')
  const day = 24 * 60 * 60 * 1000
  const kept = async (now: number) =>
    (await server.libraries.referencedFiles(userId, now))!.has(image.hash)
  const closedAt = device.clock.now()

  expect(await kept(closedAt + 400 * day)).toBe(true)
  expect(await server.libraries.filesInUse(userId)).toContain(image.hash)
  await device.bus.execute('proposal.discard', { proposalId: proposed.proposalId })
  await device.bus.execute('sync.run')
  expect(await kept(closedAt + 29 * day)).toBe(true)
  expect(await kept(closedAt + 31 * day)).toBe(false)
})

test('stored files nothing refers to go after a day; a library’s, a picture and recent ones stay', async () => {
  const userId = await newUser()
  const session = await signIn(userId)
  const [used, unused, picture] = [
    packed('a picture a note shows'),
    packed('a sound nothing plays any more'),
    packed('the account’s face'),
  ]
  await session.files.uploadBatch([used, unused, picture])
  await pool.query('UPDATE "user" SET image = $1 WHERE id = $2', [
    `${URL}/pictures/${userId}/${picture.hash}`,
    userId,
  ])
  const device = createTestApp({ server: { forUser: () => session.sync }, deviceId: 'mac' })
  device.files.upload(used.hash)
  await device.bus.execute('media.add', {
    name: 'used.png',
    blobId: used.hash,
    size: used.bytes.length,
  })
  await device.bus.execute('sync.run')
  const collect = (now: number) =>
    collectFiles({
      pool,
      files: server.files!,
      limits: server.limits,
      referencedFiles: (id) => server.libraries.referencedFiles(id),
      filesInUse: (id) => server.libraries.filesInUse(id),
      now: () => now,
      userIds: [userId],
    })
  const stored = async () =>
    (await session.files.fetchBatch([used, unused, picture].map(asked)))
      .map((file) => file.hash)
      .toSorted()

  // Stored just now: it may be about to be used (a device uploads files before their rows).
  expect(await collect(Date.now())).toBe(0)
  expect(await collect(Date.now() + FILE_GRACE_MS + 60_000)).toBe(1)

  expect(await stored()).toEqual([used.hash, picture.hash].toSorted())
})
