import type { BlobService } from '@keiko/commands'
import type { ReadTables } from '@keiko/core'
import { createHttpFiles, type HttpSyncServerOptions } from '@keiko/data'
import { Dexie, type Table } from 'dexie'

/** A file on this device, by its id (the SHA-256 of its bytes, server.md §5). */
interface StoredFile {
  hash: string
  bytes: Blob
}

class FilesDatabase extends Dexie {
  files!: Table<StoredFile, string>
  constructor(name: string) {
    super(name)
    this.version(1).stores({ files: 'hash' })
  }
}

/** The SHA-256 of `bytes`, in lowercase hex (a file's id). */
async function hashOf(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * The library's files on this device (documents, images): stored by their id in a database of
 * the library's own, put on the server before the events that use them are pushed, and fetched
 * from it when opened here first (or after a sync, while `sync.media` is on).
 */
export interface DeviceFiles {
  /** Stores a file the user added, and returns its id. */
  put(file: Blob): Promise<string>
  /** The file, from this device or else the server; null when neither has it (offline). */
  get(hash: string): Promise<Blob | null>
  /** The `blobs` service: whether this device holds the file. */
  blobs: BlobService
  /** For the sync engine: uploads the files of `hashes` this device holds. */
  upload(hashes: readonly string[]): Promise<void>
  /** Fetches the files the library refers to that this device doesn't hold yet. */
  download(reads: ReadTables): Promise<void>
}

export function openDeviceFiles(name: string, api: HttpSyncServerOptions): DeviceFiles {
  const db = new FilesDatabase(name)
  const server = createHttpFiles(api)
  /** Downloads under way, by id, so a file opened twice is fetched once. */
  const fetching = new Map<string, Promise<Blob | null>>()

  const has = async (hash: string) => (await db.files.get(hash)) !== undefined

  function fetchFile(hash: string): Promise<Blob | null> {
    const running = fetching.get(hash)
    if (running) return running
    const download = (async () => {
      const url = (await server.urls([hash]))[hash]
      if (!url) return null
      const response = await fetch(url)
      if (!response.ok) return null
      const bytes = await response.blob()
      // Content-addressed: bytes that aren't the file asked for aren't kept.
      if ((await hashOf(await bytes.arrayBuffer())) !== hash) return null
      await db.files.put({ hash, bytes })
      return bytes
    })()
      .catch(() => null)
      .finally(() => fetching.delete(hash))
    fetching.set(hash, download)
    return download
  }

  return {
    async put(file) {
      const hash = await hashOf(await file.arrayBuffer())
      if (!(await has(hash))) await db.files.put({ hash, bytes: file })
      return hash
    },
    async get(hash) {
      return (await db.files.get(hash))?.bytes ?? fetchFile(hash)
    },
    blobs: { has },
    async upload(hashes) {
      for (const hash of hashes) {
        const file = await db.files.get(hash)
        if (file) await server.upload(new Uint8Array(await file.bytes.arrayBuffer()))
      }
    },
    async download(reads) {
      const wanted = new Set<string>()
      for (const material of await reads.all('materials')) {
        if (!material.deleted && material.blobId) wanted.add(material.blobId)
      }
      for (const media of await reads.all('media')) {
        if (!media.deleted) wanted.add(media.blobId)
      }
      for (const hash of wanted) if (!(await has(hash))) await fetchFile(hash)
    },
  }
}
