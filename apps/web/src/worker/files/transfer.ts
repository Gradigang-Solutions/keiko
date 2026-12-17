import { BATCH_BYTES, BATCH_FILES, SMALL_FILE, type PackedFile, type ReadTables } from '@keiko/core'
import type { createHttpFiles } from '@keiko/data'
import { hashOf, type FileStore } from './fileStore'

const PARALLEL_UPLOADS = 4

type Progress = (progress: { done: number; total: number }) => void

export function fileTransfer(store: FileStore, server: ReturnType<typeof createHttpFiles>) {
  const fetching = new Map<string, Promise<Blob | null>>()

  function fetchFile(hash: string): Promise<Blob | null> {
    const running = fetching.get(hash)
    if (running) return running
    const download = (async () => {
      const url = (await server.urls([hash]))[hash]
      if (!url) return null
      const response = await fetch(url)
      if (!response.ok) return null
      const blob = await response.blob()
      const bytes = new Uint8Array(await blob.arrayBuffer())
      // Content-addressed: bytes that aren't the file asked for aren't kept.
      if ((await hashOf(bytes)) !== hash) return null
      await store.putMany([{ hash, bytes }])
      return blob
    })()
      .catch(() => null)
      .finally(() => fetching.delete(hash))
    fetching.set(hash, download)
    return download
  }

  return {
    fetchFile,
    async upload(hashes: readonly string[], onProgress?: Progress) {
      let done = 0
      const finished = (count: number) => {
        done += count
        onProgress?.({ done, total: hashes.length })
      }
      // The first failure stops new requests from starting and is what the upload throws.
      const sending: Promise<void>[] = []
      const running = new Set<Promise<void>>()
      let failure: unknown = null
      const start = async (request: () => Promise<void>) => {
        while (running.size >= PARALLEL_UPLOADS) await Promise.race(running)
        if (failure) throw failure
        const sent = request()
        sending.push(sent)
        const settled: Promise<void> = sent
          .catch((error: unknown) => {
            failure ??= error
          })
          .finally(() => running.delete(settled))
        running.add(settled)
      }
      let batch: PackedFile[] = []
      let size = 0
      const send = async () => {
        if (batch.length === 0) return
        const files = batch
        batch = []
        size = 0
        await start(async () => {
          await server.uploadBatch(files)
          finished(files.length)
        })
      }
      for (const hash of hashes) {
        const bytes = await store.bytes(hash)
        if (!bytes) {
          finished(1)
          continue
        }
        if (bytes.length > SMALL_FILE) {
          await start(async () => {
            await server.upload(bytes)
            finished(1)
          })
          continue
        }
        if (batch.length === BATCH_FILES || size + bytes.length > BATCH_BYTES) await send()
        batch.push({ hash, bytes })
        size += bytes.length
      }
      await send()
      await Promise.all(sending)
    },
    async download(reads: ReadTables, onProgress?: Progress) {
      const wanted = new Map<string, number>()
      for (const material of await reads.all('materials')) {
        if (!material.deleted && material.blobId) wanted.set(material.blobId, Infinity)
      }
      for (const media of await reads.all('media')) {
        if (!media.deleted) wanted.set(media.blobId, media.size)
      }
      const here = await store.ids()
      let rest: { hash: string; size: number }[] = []
      for (const [hash, size] of wanted) if (!here.has(hash)) rest.push({ hash, size })
      const total = rest.length
      let done = 0
      if (total > 0) onProgress?.({ done, total })
      for (const { hash } of rest.filter((file) => file.size > SMALL_FILE)) {
        await fetchFile(hash)
        onProgress?.({ done: ++done, total })
      }
      rest = rest.filter((file) => file.size <= SMALL_FILE)
      // A batch answers the files that fit, in order; one it had room for and left out isn't stored
      // (yet) and waits for a later sync. A failed batch leaves the rest to the next one.
      while (rest.length > 0) {
        const asked = rest.slice(0, BATCH_FILES)
        const found = await server.fetchBatch(asked).catch(() => null)
        if (!found) return
        const askedHashes = new Set(asked.map((file) => file.hash))
        const received = new Set<string>()
        const keep: { hash: string; bytes: Uint8Array }[] = []
        for (const file of found) {
          if (!askedHashes.has(file.hash) || received.has(file.hash)) continue
          const bytes = new Uint8Array(file.bytes)
          // Content-addressed: bytes that aren't the file asked for aren't kept.
          if ((await hashOf(bytes)) !== file.hash) continue
          keep.push({ hash: file.hash, bytes })
          received.add(file.hash)
        }
        await store.putMany(keep)
        const answered = answeredCount(asked)
        rest = [
          ...asked.slice(answered).filter((file) => !received.has(file.hash)),
          ...rest.slice(asked.length),
        ]
        done += answered
        onProgress?.({ done, total })
      }
    },
  }
}

function answeredCount(asked: readonly { size: number }[]): number {
  let total = 0
  let count = 0
  for (const { size } of asked) {
    if (total + size > BATCH_BYTES) break
    total += size
    count++
  }
  return Math.max(count, 1)
}
