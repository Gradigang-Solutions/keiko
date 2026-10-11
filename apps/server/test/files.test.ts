import { createTestApp } from '@keiko/commands/testing'
import { hex, sha256, utf8 } from '@keiko/core'
import { expect, test } from 'vitest'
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
