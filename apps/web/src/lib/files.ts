import type { BlobService } from '@keiko/commands'
import { BATCH_BYTES, BATCH_FILES, SMALL_FILE, type PackedFile, type ReadTables } from '@keiko/core'
import { createHttpFiles, type HttpSyncServerOptions } from '@keiko/data'
import type { SqliteDriver } from '@keiko/store-sqlite'

/** Files on this device by their id (the SHA-256 of their bytes, server.md §5). */
interface FileStore {
  get(hash: string): Promise<Blob | undefined>
  /** A file's bytes, as stored (to send it): a small one's without a blob made of them. */
  bytes(hash: string): Promise<Uint8Array | undefined>
  has(hash: string): Promise<boolean>
  /** Stores files: the small ones in one transaction, one flush for them all. */
  putMany(files: readonly { hash: string; bytes: Uint8Array }[]): Promise<void>
}

type SyncAccessHandle = {
  truncate(size: number): void
  write(buffer: Uint8Array): number
  flush(): void
  close(): void
}

/**
 * A library's files on this device (storage.md §6): a database of the library's own lists every
 * one (`files`: its id and size) and holds a small one's bytes (up to `SMALL_FILE`: media, as a
 * rule), so storing many costs a row each, a batch of them one flush, not a file each to open,
 * flush and close. A larger file (a PDF) is a file of the origin's private file system, in a
 * directory of the library's own, written through a synchronous access handle (a worker's) under
 * a name of its own, renamed once flushed (so only a whole file has its name), then listed.
 * Files a device stored before the list existed are found in the directory as well.
 */
async function deviceFileStore(directory: string, db: SqliteDriver): Promise<FileStore> {
  const root = await navigator.storage.getDirectory()
  const dir = await root.getDirectoryHandle(directory, { create: true })
  // Each commit flushed: a file's bytes are on disk before the event naming it commits (it was
  // a flush per file before the list). Its rows are rarely read twice: a small cache.
  db.exec('PRAGMA synchronous = FULL')
  db.exec('PRAGMA cache_size = -2048')
  db.exec(
    'CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, size INTEGER NOT NULL, bytes BLOB) WITHOUT ROWID',
  )
  const listed = (hash: string) =>
    db.prepare('SELECT 1 AS found FROM files WHERE id = ?').get(hash) !== undefined
  const smallBytes = (hash: string) => {
    const bytes = db.prepare('SELECT bytes FROM files WHERE id = ?').get(hash)?.['bytes']
    return bytes instanceof Uint8Array ? bytes : undefined
  }
  const list = (hash: string, size: number, bytes: Uint8Array | null) =>
    db
      .prepare('INSERT OR IGNORE INTO files (id, size, bytes) VALUES (?, ?, ?)')
      .run(hash, size, bytes)
  const inDirectory = async (hash: string) => {
    try {
      return await (await dir.getFileHandle(hash)).getFile()
    } catch {
      return undefined
    }
  }
  async function putLarge(hash: string, bytes: Uint8Array) {
    // One stored before the list: listed as it is, never written again.
    if (!(await inDirectory(hash))) {
      const part = `${hash}.part`
      const handle = await dir.getFileHandle(part, { create: true })
      const access = await (
        handle as FileSystemFileHandle & { createSyncAccessHandle(): Promise<SyncAccessHandle> }
      ).createSyncAccessHandle()
      try {
        access.truncate(0)
        access.write(bytes)
        access.flush()
      } finally {
        access.close()
      }
      await (handle as FileSystemFileHandle & { move(name: string): Promise<void> }).move(hash)
    }
    // Listed once whole: a row always means the file is there.
    list(hash, bytes.length, null)
  }
  return {
    async get(hash) {
      const bytes = smallBytes(hash)
      return bytes ? new Blob([bytes as BlobPart]) : inDirectory(hash)
    },
    async bytes(hash) {
      const bytes = smallBytes(hash)
      if (bytes) return bytes
      const file = await inDirectory(hash)
      return file && new Uint8Array(await file.arrayBuffer())
    },
    async has(hash) {
      return listed(hash) || (await inDirectory(hash)) !== undefined
    },
    async putMany(files) {
      // What's listed already isn't copied again (an import run twice).
      const fresh = files.filter(({ hash }) => !listed(hash))
      const small = fresh.filter(({ bytes }) => bytes.length <= SMALL_FILE)
      if (small.length > 0) {
        db.exec('BEGIN IMMEDIATE')
        try {
          for (const { hash, bytes } of small) list(hash, bytes.length, bytes)
          db.exec('COMMIT')
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
      }
      for (const { hash, bytes } of fresh)
        if (bytes.length > SMALL_FILE) await putLarge(hash, bytes)
    },
  }
}

/** The SHA-256 of `bytes`, in lowercase hex (a file's id). */
async function hashOf(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * The library's files on this device (documents, images): stored by their id in a database of
 * the library's own, put on the server before the events that use them are pushed, and fetched
 * from it when opened here first (or after a sync, while `sync.media` is on). Small files go both
 * ways in batches (server.md §5), larger ones one at a time.
 */
export interface DeviceFiles {
  /** Stores a file the user added, and returns its id. */
  put(file: Blob): Promise<string>
  /** `put` for bytes in hand (an import's media): not copied into a blob and out again. */
  putBytes(bytes: Uint8Array<ArrayBuffer>): Promise<string>
  /** `putBytes` for many, the small ones written together (an import's batch of media). */
  putMany(files: readonly Uint8Array<ArrayBuffer>[]): Promise<string[]>
  /** The file, from this device or else the server; null when neither has it (offline). */
  get(hash: string): Promise<Blob | null>
  /** The `blobs` service: whether this device holds the file. */
  blobs: BlobService
  /** For the sync engine: uploads the files of `hashes` this device holds. */
  upload(hashes: readonly string[]): Promise<void>
  /**
   * Fetches the files the library refers to that this device doesn't hold yet, reporting how
   * many of them have come (`onProgress`).
   */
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
  const db = { files: await deviceFileStore(directory, database) }
  const server = createHttpFiles(api)
  /** Downloads under way, by id, so a file opened twice is fetched once. */
  const fetching = new Map<string, Promise<Blob | null>>()

  const has = (hash: string) => db.files.has(hash)

  /** Stores files in hand; their ids, in order. Stored again, one changes nothing. */
  async function putMany(files: readonly Uint8Array<ArrayBuffer>[]) {
    const hashed = await Promise.all(
      files.map(async (bytes) => ({ hash: await hashOf(bytes), bytes })),
    )
    await db.files.putMany(hashed)
    return hashed.map(({ hash }) => hash)
  }
  const putBytes = async (bytes: Uint8Array<ArrayBuffer>) => (await putMany([bytes]))[0]!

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
      await db.files.putMany([{ hash, bytes }])
      return blob
    })()
      .catch(() => null)
      .finally(() => fetching.delete(hash))
    fetching.set(hash, download)
    return download
  }

  return {
    put: async (file) => putBytes(new Uint8Array(await file.arrayBuffer())),
    putBytes,
    putMany,
    async get(hash) {
      return (await db.files.get(hash)) ?? fetchFile(hash)
    },
    blobs: { has },
    async upload(hashes) {
      let batch: PackedFile[] = []
      let size = 0
      const send = async () => {
        if (batch.length > 0) await server.uploadBatch(batch)
        batch = []
        size = 0
      }
      for (const hash of hashes) {
        const bytes = await db.files.bytes(hash)
        if (!bytes) continue
        if (bytes.length > SMALL_FILE) {
          await server.upload(bytes)
          continue
        }
        if (batch.length === BATCH_FILES || size + bytes.length > BATCH_BYTES) await send()
        batch.push({ hash, bytes })
        size += bytes.length
      }
      await send()
    },
    async download(reads, onProgress) {
      // Media by their sizes, for batches; documents (large as a rule) by signed URL.
      const wanted = new Map<string, number>()
      for (const material of await reads.all('materials')) {
        if (!material.deleted && material.blobId) wanted.set(material.blobId, Infinity)
      }
      for (const media of await reads.all('media')) {
        if (!media.deleted) wanted.set(media.blobId, media.size)
      }
      let rest: { hash: string; size: number }[] = []
      for (const [hash, size] of wanted) if (!(await has(hash))) rest.push({ hash, size })
      const total = rest.length
      let done = 0
      if (total > 0) onProgress?.({ done, total })
      for (const { hash } of rest.filter((file) => file.size > SMALL_FILE)) {
        await fetchFile(hash)
        onProgress?.({ done: ++done, total })
      }
      rest = rest.filter((file) => file.size <= SMALL_FILE)
      // A batch at a time; what one leaves out (past its size, not uploaded yet) is asked again,
      // and once a batch brings nothing, fetched one at a time.
      while (rest.length > 0) {
        const asked = rest.slice(0, BATCH_FILES)
        const askedHashes = new Set(asked.map((file) => file.hash))
        const received = new Set<string>()
        for (const file of await server.fetchBatch(asked).catch(() => [])) {
          if (!askedHashes.has(file.hash) || received.has(file.hash)) continue
          const bytes = new Uint8Array(file.bytes)
          // Content-addressed: bytes that aren't the file asked for aren't kept.
          if ((await hashOf(bytes)) !== file.hash) continue
          await db.files.putMany([{ hash: file.hash, bytes }])
          received.add(file.hash)
        }
        if (received.size === 0) {
          for (const { hash } of asked) await fetchFile(hash)
          rest = rest.slice(asked.length)
          done += asked.length
        } else {
          rest = rest.filter((file) => !received.has(file.hash))
          done += received.size
        }
        onProgress?.({ done, total })
      }
    },
  }
}

/** Media types by file extension, for files stored without one (imported media). */
const typesByExtension: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  webm: 'video/webm',
  pdf: 'application/pdf',
}

/** A type that says nothing about the content: the bytes or the name decide. */
const untyped = (type: string) => type === '' || type === 'application/octet-stream'

/**
 * The file with a media type a page can show it by. Files are stored by their bytes alone:
 * imported media have no type, and downloads carry whatever the store sends. Browsers guess a
 * PNG or a JPEG from its bytes, but draw an SVG only when it's typed `image/svg+xml`. The type
 * comes from the name's extension, else an SVG is recognised by its start.
 */
export async function typedBlob(blob: Blob, name?: string): Promise<Blob> {
  if (!untyped(blob.type)) return blob
  const extension = name?.split('.').at(-1)?.toLowerCase()
  const byName = extension ? typesByExtension[extension] : undefined
  if (byName) return new Blob([blob], { type: byName })
  const start = (await blob.slice(0, 1024).text()).trimStart().toLowerCase()
  if (start.startsWith('<svg') || (start.startsWith('<?xml') && start.includes('<svg'))) {
    return new Blob([blob], { type: 'image/svg+xml' })
  }
  return blob
}

/**
 * A picture cropped to a square from its centre and scaled down to `size` pixels (a profile
 * picture): a WebP, or a PNG where the browser can't encode WebP.
 */
export async function squarePicture(file: Blob, size = 256): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.min(size, side)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser can’t draw pictures')
  context.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    canvas.width,
    canvas.height,
  )
  bitmap.close()
  const encode = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85))
  const blob = (await encode('image/webp')) ?? (await encode('image/png'))
  if (!blob) throw new Error('This picture couldn’t be read')
  return blob
}

/** Hands a file an export made to the user as a download, under `name`. */
export async function saveFile(
  exports: { take(blobId: string): Promise<Blob | undefined> },
  file: { blobId: string; name: string; type: string },
) {
  const blob = await exports.take(file.blobId)
  if (!blob) throw new Error('The export isn’t on this device anymore')
  const url = URL.createObjectURL(new Blob([blob], { type: file.type }))
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.append(link)
  link.click()
  link.remove()
  // The download has started from the URL by now; a moment later it can go.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
