import { createTestApp } from '@keiko/commands/testing'
import { hex, sha256, utf8, type PackedFile } from '@keiko/core'
import { expect, test } from 'vitest'
import type { FileStore } from './fileStore'
import { fileTransfer } from './transfer'

function memoryStore() {
  const kept = new Map<string, Uint8Array>()
  const store: FileStore = {
    get: async (hash) => {
      const bytes = kept.get(hash)
      return bytes && new Blob([new Uint8Array(bytes)])
    },
    bytes: async (hash) => kept.get(hash),
    has: async (hash) => kept.has(hash),
    ids: async () => new Set(kept.keys()),
    putMany: async (files) => {
      for (const { hash, bytes } of files) kept.set(hash, bytes)
    },
    keepOnly: async () => 0,
    forget: async () => 0,
  }
  return { kept, store }
}

async function setup() {
  const app = createTestApp()
  const { kept, store } = memoryStore()
  const stored = new Map<string, PackedFile>()
  const server = { online: true, answering: async () => {} }
  const transfer = fileTransfer(store, {
    upload: async () => '',
    uploadBatch: async () => {},
    urls: async () => ({}),
    async fetchBatch(files) {
      await server.answering()
      if (!server.online) throw new Error('Offline')
      return files.flatMap(({ hash }) => stored.get(hash) ?? [])
    },
  })
  const progress: { done: number; total: number }[] = []
  return {
    kept,
    server,
    progress,
    download: () => transfer.download(app.store, (at) => progress.push(at)),
    async add(name: string, count: number, uploaded = true) {
      for (let i = 0; i < count; i++) {
        const bytes = utf8(`${name} ${i}`)
        const blobId = hex(sha256(bytes))
        if (uploaded) stored.set(blobId, { hash: blobId, bytes })
        app.files.upload(blobId)
        await app.bus.execute('media.add', {
          name: `${name}-${i}.png`,
          blobId,
          size: bytes.length,
        })
      }
    },
  }
}

test('syncs during a media download join it: the progress never goes back, and new files come too', async () => {
  const { add, download, kept, progress, server } = await setup()
  await add('first', 450)
  const joined: Promise<void>[] = []
  let batches = 0
  server.answering = async () => {
    batches++
    if (batches === 2) await add('second', 30)
    if (batches >= 2 && batches <= 4) joined.push(download())
  }

  await download()
  await Promise.all(joined)

  expect(kept.size).toBe(480)
  const done = progress.map((at) => at.done)
  expect(done).toEqual(done.toSorted((a, b) => a - b))
  expect(progress.at(-1)).toEqual({ done: 480, total: 480 })
})

test('a media download cut off goes on at the next sync, and a file not uploaded yet waits', async () => {
  const { add, download, kept, progress, server } = await setup()
  await add('here', 250)
  await add('late', 3, false)
  server.online = false
  await download()
  expect(kept.size).toBe(0)

  server.online = true
  await download()

  expect(kept.size).toBe(250)
  expect(progress.at(-1)).toEqual({ done: 253, total: 253 })
})
