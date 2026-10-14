import { createTestApp } from '@keiko/commands/testing'
import { hex, sha256, utf8 } from '@keiko/core'
import { expect, test } from 'vitest'
import { createServer } from '../src/server.ts'
import { pool } from './syncBackend.ts'
import { testServer, URL } from './testServer.ts'

// Needs the local stack's Garage as well as Postgres (`docker compose up`).
// Each user may store a kilobyte: enough for these files, not for the one that fills it.
const server = testServer({ files: true, quota: 1024 })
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

  // A grant signs the hash: other bytes of the same size are refused by the store.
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
  expect(Object.keys(urls)).toEqual([hash])
  const download = (await fetch(urls[hash]!, { method: 'GET', headers: {} })) as Response
  expect(new Uint8Array(await download.arrayBuffer())).toEqual(bytes)
})

test('small files go up and come back in batches, only as the bytes of their hashes, within the quota', async () => {
  const { files } = await signIn(await newUser())
  const packed = (text: string) => ({ hash: hex(sha256(utf8(text))), bytes: utf8(text) })
  const [first, second] = [packed('a picture of a cell'), packed('the sound of a word')]
  await files.uploadBatch([first, second])

  const found = await files.fetchBatch([first.hash, second.hash, packed('never sent').hash])
  expect(found.toSorted((a, b) => (a.hash < b.hash ? -1 : 1))).toEqual(
    [first, second].toSorted((a, b) => (a.hash < b.hash ? -1 : 1)),
  )
  // Bytes that aren't their hash's file are refused, and so is a batch over the quota.
  await expect(
    files.uploadBatch([{ hash: packed('one picture').hash, bytes: utf8('another picture') }]),
  ).rejects.toMatchObject({ status: 400 })
  await expect(
    files.uploadBatch([packed('x'.repeat(600)), packed('y'.repeat(600))]),
  ).rejects.toMatchObject({ status: 413 })
  expect((await files.usage()).used).toBe(first.bytes.length + second.bytes.length)
})

test('a push referencing a file the server doesn’t have is refused, and goes through once uploaded', async () => {
  const mac = await signIn(await newUser())
  const device = createTestApp({ server: { forUser: () => mac.sync }, deviceId: 'mac' })
  const topicId = '0199e000-0000-7000-8000-000000000001'
  await device.bus.execute('topic.create', { path: 'biology', topicId })
  const bytes = utf8('a diagram')
  const blobId = hex(sha256(bytes))
  device.files.upload(blobId) // On the device, not yet on the server.
  await device.bus.execute('topic.material.add', { topicId, kind: 'image', blobId })

  expect(await device.bus.execute('sync.run')).toMatchObject({ status: 'conflicts' })
  expect(await device.bus.query('sync.conflict.list')).toMatchObject([
    { kind: 'invalid', reason: expect.stringContaining("hasn't been uploaded") },
  ])
  await device.bus.execute('sync.conflict.resolveAll', { keep: 'theirs' })

  await mac.files.upload(bytes)
  await device.bus.execute('topic.material.add', { topicId, kind: 'image', blobId })
  expect(await device.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
})

test('usage sums what a user stores, and an upload over the quota is refused', async () => {
  const { authorization, files } = await signIn(await newUser())
  const bytes = utf8('x'.repeat(600))
  const hash = await files.upload(bytes)

  // Counted once uploaded, before any push refers to it.
  expect(await files.usage()).toEqual({ used: 600, quota: 1024, maxSize: 200 * 1024 * 1024 })
  const more = utf8('y'.repeat(600))
  expect((await grant(authorization, hex(sha256(more)), more.length)).status).toBe(413)
  // A file stored already takes no more room.
  expect(await (await grant(authorization, hash, bytes.length)).json()).toEqual({ exists: true })

  // Grants count before their uploads land, even asked for at once.
  const otherId = await newUser()
  const other = await signIn(otherId)
  const sizes = await Promise.all(
    ['a', 'b', 'c'].map(
      async (x) => (await grant(other.authorization, hex(sha256(utf8(x))), 500)).status,
    ),
  )
  expect(sizes.toSorted()).toEqual([200, 200, 413])
  // Asked again larger, a grant counts at the larger size.
  expect((await grant(other.authorization, hex(sha256(utf8('a'))), 1000)).status).toBe(413)
  // Just expired, a grant still counts: its upload may have started in time and be landing.
  await pool.query(
    "UPDATE keiko_file_grants SET expires_at = now() - interval '1 minute' WHERE user_id = $1",
    [otherId],
  )
  expect((await grant(other.authorization, hex(sha256(utf8('d'))), 1000)).status).toBe(413)
  // Expired without landing (and past the grace for an upload under way), the grants stop
  // counting: the room is free again.
  await pool.query(
    "UPDATE keiko_file_grants SET expires_at = now() - interval '2 hours' WHERE user_id = $1",
    [otherId],
  )
  expect((await grant(other.authorization, hex(sha256(utf8('d'))), 1000)).status).toBe(200)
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

  await account.deleteAccount()

  expect(await server.files!.missing(userId, [hash])).toEqual([hash])
})

test('health is ok while the database and the store answer, and 503 when the store doesn’t', async () => {
  expect(await (await server.app.request('/health')).json()).toEqual({ ok: true })

  const unreachable = createServer({
    pool,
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
