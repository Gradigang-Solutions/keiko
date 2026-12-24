import type { BlobService } from '@keiko/commands'
import { proposalFiles, type ReadTables } from '@keiko/core'
import { createHttpFiles, type HttpSyncServerOptions } from '@keiko/data'
import type { SqliteDriver } from '@keiko/store-sqlite'
import { hashOf, openFileStore } from './fileStore'
import { fileTransfer } from './transfer'

async function referenced(reads: ReadTables) {
  const keep = new Set<string>()
  for (const material of await reads.all('materials')) {
    if (!material.deleted && material.blobId) keep.add(material.blobId)
  }
  for (const media of await reads.all('media')) if (!media.deleted) keep.add(media.blobId)
  for (const row of await reads.all('imports')) {
    if (row.status === 'running') keep.add(row.blobId)
  }
  for (const proposal of await reads.all('proposals'))
    for (const { hash } of proposalFiles(proposal, Date.now())) keep.add(hash)
  return keep
}

export interface DeviceFiles {
  put(file: Blob): Promise<string>
  putBytes(bytes: Uint8Array<ArrayBuffer>): Promise<string>
  putMany(files: readonly Uint8Array<ArrayBuffer>[]): Promise<string[]>
  get(hash: string): Promise<Blob | null>
  blobs: BlobService
  prune(reads: ReadTables, also?: readonly string[]): Promise<number>
  dropPackages(reads: ReadTables): Promise<number>
  upload(
    hashes: readonly string[],
    onProgress?: (progress: { done: number; total: number }) => void,
  ): Promise<void>
  download(
    reads: ReadTables,
    onProgress?: (progress: { done: number; total: number }) => void,
  ): Promise<void>
}

export async function openDeviceFiles(
  directory: string,
  database: SqliteDriver,
  api: HttpSyncServerOptions,
): Promise<DeviceFiles> {
  const store = await openFileStore(directory, database)
  const { fetchFile, upload, download } = fileTransfer(store, createHttpFiles(api))

  const has = (hash: string) => store.has(hash)

  async function putMany(files: readonly Uint8Array<ArrayBuffer>[]) {
    const hashed = await Promise.all(
      files.map(async (bytes) => ({ hash: await hashOf(bytes), bytes })),
    )
    await store.putMany(hashed)
    return hashed.map(({ hash }) => hash)
  }
  const putBytes = async (bytes: Uint8Array<ArrayBuffer>) => (await putMany([bytes]))[0]!

  return {
    put: async (file) => putBytes(new Uint8Array(await file.arrayBuffer())),
    putBytes,
    putMany,
    async get(hash) {
      return (await store.get(hash)) ?? fetchFile(hash)
    },
    blobs: { has },
    async prune(reads, also = []) {
      return store.keepOnly(new Set([...also, ...(await referenced(reads))]))
    },
    async dropPackages(reads) {
      const keep = await referenced(reads)
      const ended = (await reads.all('imports')).filter((row) => !keep.has(row.blobId))
      return store.forget(ended.map((row) => row.blobId))
    },
    upload,
    download,
  }
}
