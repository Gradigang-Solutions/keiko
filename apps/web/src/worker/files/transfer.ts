import {
  BATCH_BYTES,
  BATCH_FILES,
  proposalFiles,
  SMALL_FILE,
  type PackedFile,
  type ReadTables,
} from '@keiko/core'
import type { createHttpFiles } from '@keiko/data'
import { inParallel } from '@/shared/lib/inParallel'
import { hashOf, type FileStore } from './fileStore'

const PARALLEL_UPLOADS = 4
const PARALLEL_DOWNLOADS = 4
const PARALLEL_LARGE_DOWNLOADS = 2

type Progress = (progress: { done: number; total: number }) => void
type Wanted = { hash: string; size: number }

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

  let downloading: Promise<void> | null = null
  let askedAgain = false

  async function missing(reads: ReadTables): Promise<Wanted[]> {
    const wanted = new Map<string, number>()
    for (const material of await reads.all('materials')) {
      if (!material.deleted && material.blobId) wanted.set(material.blobId, Infinity)
    }
    for (const media of await reads.all('media')) {
      if (!media.deleted) wanted.set(media.blobId, media.size)
    }
    for (const proposal of await reads.all('proposals')) {
      for (const { hash, size } of proposalFiles(proposal, Date.now())) wanted.set(hash, size)
    }
    const here = await store.ids()
    return [...wanted].flatMap(([hash, size]) => (here.has(hash) ? [] : [{ hash, size }]))
  }

  async function fetchSmall(batch: readonly Wanted[]): Promise<boolean> {
    const found = await server.fetchBatch(batch).catch(() => null)
    if (!found) return false
    const asked = new Set(batch.map((file) => file.hash))
    const checked = await Promise.all(
      found.map(async (file) => {
        const bytes = new Uint8Array(file.bytes)
        // Content-addressed: bytes that aren't the file asked for aren't kept.
        const kept = asked.has(file.hash) && (await hashOf(bytes)) === file.hash
        return kept ? [{ hash: file.hash, bytes }] : []
      }),
    )
    await store.putMany(checked.flat())
    return true
  }

  async function downloadMissing(reads: ReadTables, onProgress?: Progress) {
    const tried = new Set<string>()
    do {
      askedAgain = false
      const rest = (await missing(reads)).filter((file) => !tried.has(file.hash))
      const total = tried.size + rest.length
      const finished = (files: readonly Wanted[]) => {
        for (const { hash } of files) tried.add(hash)
        onProgress?.({ done: tried.size, total })
      }
      if (rest.length > 0) finished([])
      const batches = inBatches(rest.filter((file) => file.size <= SMALL_FILE))
      let stopped = false
      const lane = async () => {
        for (let batch = batches.shift(); batch && !stopped; batch = batches.shift()) {
          try {
            if (await fetchSmall(batch)) finished(batch)
            else stopped = true
          } catch (error) {
            stopped = true
            throw error
          }
        }
      }
      const lanes = await Promise.allSettled(Array.from({ length: PARALLEL_DOWNLOADS }, lane))
      for (const result of lanes) if (result.status === 'rejected') throw result.reason
      const large = stopped ? [] : rest.filter(({ size }) => size > SMALL_FILE)
      await inParallel(large, PARALLEL_LARGE_DOWNLOADS, async (file) => {
        await fetchFile(file.hash)
        finished([file])
      })
    } while (askedAgain)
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
        // react-doctor-disable-next-line react-doctor/async-await-in-loop -- the uploads run in parallel, the reads wait for them
        const bytes = await store.bytes(hash)
        if (!bytes) {
          finished(1)
          continue
        }
        if (bytes.length > SMALL_FILE) {
          await start(async () => {
            await server.upload(bytes, hash)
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
    download(reads: ReadTables, onProgress?: Progress): Promise<void> {
      askedAgain = downloading !== null
      downloading ??= downloadMissing(reads, onProgress).finally(() => {
        downloading = null
      })
      return downloading
    },
  }
}

function inBatches(files: readonly Wanted[]): Wanted[][] {
  const batches: Wanted[][] = []
  let bytes = 0
  for (const file of files) {
    const last = batches.at(-1)
    if (last && last.length < BATCH_FILES && bytes + file.size <= BATCH_BYTES) {
      last.push(file)
      bytes += file.size
    } else {
      batches.push([file])
      bytes = file.size
    }
  }
  return batches
}
