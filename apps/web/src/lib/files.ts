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
  /** Every stored file's id, read at once (checking thousands one by one costs a phone seconds). */
  ids(): Promise<Set<string>>
  /** Stores files: the small ones in one transaction, one flush for them all. */
  putMany(files: readonly { hash: string; bytes: Uint8Array }[]): Promise<void>
  /** Lets go of every file but `keep`'s; how many went. */
  keepOnly(keep: ReadonlySet<string>): Promise<number>
  /** Lets go of `ids`' files; how many went. */
  forget(ids: readonly string[]): Promise<number>
}

type SyncAccessHandle = {
  truncate(size: number): void
  write(buffer: Uint8Array): number
  flush(): void
  close(): void
}

/** A file's id: its SHA-256 in lowercase hex. */
const fileId = /^[0-9a-f]{64}$/

/**
 * Files a clean-up lets go of, or database pages it gives back, at a time: between steps the
 * worker answers what's waiting (a query, a sync). Done at once, one after a deck's deletion for
 * good held the worker for minutes on a phone (160 MB of media rewritten by a VACUUM).
 */
const STEP_FILES = 200
const STEP_PAGES = 256

/** Lets the worker's other work (its messages) run before a long clean-up's next step. */
const giveWay = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/**
 * A library's files on this device (storage.md §2): a database of the library's own lists every
 * one (`files`: its id and size), and only what it lists is here. A small one (up to
 * `SMALL_FILE`: media, as a rule) has its bytes in its row, so storing many costs a row each, a
 * batch of them one flush, not a file each to open, flush and close. A larger file (a PDF) is a
 * file of the origin's private file system, in a directory of the library's own, written through
 * a synchronous access handle (a worker's) and listed once flushed: one an interruption left half
 * written has no row, and is written again. Files stored before the list are listed from the
 * directory once, the first time.
 */
async function deviceFileStore(directory: string, db: SqliteDriver): Promise<FileStore> {
  const root = await navigator.storage.getDirectory()
  const dir = await root.getDirectoryHandle(directory, { create: true })
  // Each commit flushed: a file's bytes are on disk before the event naming it commits (it was
  // a flush per file before the list). Its rows are rarely read twice: a small cache.
  db.exec('PRAGMA synchronous = FULL')
  db.exec('PRAGMA cache_size = -2048')
  // Space a clean-up frees is given back a few pages at a time (`reclaim`), never in one VACUUM.
  // A new database takes it here; one made before, at its first clean-up.
  db.exec('PRAGMA auto_vacuum = INCREMENTAL')
  db.exec(
    'CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, size INTEGER NOT NULL, bytes BLOB) WITHOUT ROWID',
  )
  // The ids alone, for reading them all (`ids`): the table's own tree holds the small files'
  // bytes, a few to a page, and reading every id from it reads most of the database.
  db.exec('CREATE INDEX IF NOT EXISTS files_ids ON files (id)')
  const list = (hash: string, size: number, bytes: Uint8Array | null) =>
    db
      .prepare('INSERT OR IGNORE INTO files (id, size, bytes) VALUES (?, ?, ?)')
      .run(hash, size, bytes)
  // The directory's files from before the list (`user_version` 0), listed as they are, once.
  if (Number(db.prepare('PRAGMA user_version').get()?.['user_version'] ?? 0) === 0) {
    const found: { hash: string; size: number }[] = []
    for await (const [name, handle] of (
      dir as FileSystemDirectoryHandle & {
        entries(): AsyncIterable<[string, FileSystemHandle]>
      }
    ).entries()) {
      if (handle.kind === 'file' && fileId.test(name)) {
        found.push({ hash: name, size: (await (handle as FileSystemFileHandle).getFile()).size })
      }
    }
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const { hash, size } of found) list(hash, size, null)
      db.exec('PRAGMA user_version = 1')
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  const row = (hash: string) => db.prepare('SELECT bytes FROM files WHERE id = ?').get(hash)
  /** A numeric pragma's value (`auto_vacuum`: 2 is incremental). */
  const pragma = (name: string) => Number(db.prepare(`PRAGMA ${name}`).get()?.[name] ?? 0)
  const allIds = () =>
    new Set(
      db
        .prepare('SELECT id FROM files INDEXED BY files_ids')
        .all()
        .map((file) => file['id'] as string),
    )
  const listed = (hash: string) =>
    db.prepare('SELECT 1 AS found FROM files WHERE id = ?').get(hash) !== undefined
  /** A listed file's bytes: in its row, or (a larger one, or one from before) in the directory. */
  async function read(hash: string): Promise<Uint8Array | Blob | undefined> {
    const found = row(hash)
    if (!found) return undefined
    const bytes = found['bytes']
    if (bytes instanceof Uint8Array) return bytes
    try {
      return await (await dir.getFileHandle(hash)).getFile()
    } catch {
      return undefined
    }
  }
  async function putLarge(hash: string, bytes: Uint8Array) {
    const handle = await dir.getFileHandle(hash, { create: true })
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
    // Listed once whole: a row always means the file is there.
    list(hash, bytes.length, null)
  }
  /** Lets go of `ids`' files, `STEP_FILES` at a time, giving way between. */
  async function forget(ids: readonly string[]) {
    let count = 0
    for (let at = 0; at < ids.length; at += STEP_FILES) {
      if (at > 0) await giveWay()
      const gone = ids.slice(at, at + STEP_FILES).flatMap((id) => {
        const found = db.prepare('SELECT bytes IS NULL AS large FROM files WHERE id = ?').get(id)
        return found ? [{ id, large: Boolean(found['large']) }] : []
      })
      if (gone.length === 0) continue
      db.exec('BEGIN IMMEDIATE')
      try {
        const unlist = db.prepare('DELETE FROM files WHERE id = ?')
        for (const file of gone) unlist.run(file.id)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
      // Unlisted first: a file whose removal fails is only space, never a row without its file.
      for (const file of gone) if (file.large) await dir.removeEntry(file.id).catch(() => {})
      count += gone.length
    }
    return count
  }
  /**
   * Gives the space small files' bytes took back, `STEP_PAGES` pages at a time. A database made
   * before incremental vacuuming takes it on with one VACUUM, the once.
   */
  async function reclaim() {
    if (pragma('auto_vacuum') !== 2) {
      db.exec('VACUUM')
      return
    }
    while (pragma('freelist_count') > 0) {
      db.exec(`PRAGMA incremental_vacuum(${STEP_PAGES})`)
      await giveWay()
    }
  }
  /**
   * The writes take turns (a clean-up gives way between its steps, and an import mustn't store
   * files in the middle of one).
   */
  let writing: Promise<unknown> = Promise.resolve()
  function inTurn<T>(write: () => Promise<T>): Promise<T> {
    const next = writing.then(write)
    writing = next.catch(() => undefined)
    return next
  }
  return {
    async get(hash) {
      const found = await read(hash)
      return found instanceof Uint8Array ? new Blob([found as BlobPart]) : found
    },
    async bytes(hash) {
      const found = await read(hash)
      return found instanceof Blob ? new Uint8Array(await found.arrayBuffer()) : found
    },
    async has(hash) {
      return listed(hash)
    },
    async ids() {
      return allIds()
    },
    putMany: (files) =>
      inTurn(async () => {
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
      }),
    keepOnly: (keep) =>
      inTurn(async () => {
        const gone = await forget([...allIds()].filter((id) => !keep.has(id)))
        // The small ones' bytes were in the database: it gives their space back.
        if (gone > 0) await reclaim()
        return gone
      }),
    forget: (ids) => inTurn(() => forget(ids)),
  }
}

/** The files the library still needs here: live media and material, running imports' packages. */
async function referenced(reads: ReadTables) {
  const keep = new Set<string>()
  for (const material of await reads.all('materials')) {
    if (!material.deleted && material.blobId) keep.add(material.blobId)
  }
  for (const media of await reads.all('media')) if (!media.deleted) keep.add(media.blobId)
  for (const row of await reads.all('imports')) {
    if (row.status === 'running') keep.add(row.blobId)
  }
  return keep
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
  /**
   * Lets go of the files on this device that nothing in `reads` refers to any more (after a
   * deletion for good): those of live media and material, a running import's package and
   * `also` (the account's picture) stay. Returns how many went.
   */
  prune(reads: ReadTables, also?: readonly string[]): Promise<number>
  /**
   * Lets go of the packages of the imports that ended (finished or aborted): everything came out
   * of them, and only a running import reads its package again. One that live media or material
   * is also made of stays. Returns how many went.
   */
  dropPackages(reads: ReadTables): Promise<number>
  /**
   * For the sync engine: uploads the files of `hashes` this device holds, several requests at
   * once; `onProgress` counts the files done (uploaded, or not held here) as their requests end.
   */
  upload(
    hashes: readonly string[],
    onProgress?: (progress: { done: number; total: number }) => void,
  ): Promise<void>
  /**
   * Fetches the files the library refers to that this device doesn't hold yet, reporting how
   * many of them have come (`onProgress`).
   */
  download(
    reads: ReadTables,
    onProgress?: (progress: { done: number; total: number }) => void,
  ): Promise<void>
}

/** Upload requests under way at once: a sync's batches of small files, or large files. */
const PARALLEL_UPLOADS = 4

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
    async prune(reads, also = []) {
      return db.files.keepOnly(new Set([...also, ...(await referenced(reads))]))
    },
    async dropPackages(reads) {
      const keep = await referenced(reads)
      const ended = (await reads.all('imports')).filter((row) => !keep.has(row.blobId))
      return db.files.forget(ended.map((row) => row.blobId))
    },
    async upload(hashes, onProgress) {
      let done = 0
      const finished = (count: number) => {
        done += count
        onProgress?.({ done, total: hashes.length })
      }
      // Several requests at once, the next one starting as one ends; the first failure stops
      // new ones from starting and is what the upload throws.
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
        const bytes = await db.files.bytes(hash)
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
    async download(reads, onProgress) {
      // Media by their sizes, for batches; documents (large as a rule) by signed URL.
      const wanted = new Map<string, number>()
      for (const material of await reads.all('materials')) {
        if (!material.deleted && material.blobId) wanted.set(material.blobId, Infinity)
      }
      for (const media of await reads.all('media')) {
        if (!media.deleted) wanted.set(media.blobId, media.size)
      }
      const here = await db.files.ids()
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
      // A batch at a time; what one leaves out (past its size, not uploaded yet) is asked again,
      // and once a batch brings nothing, fetched one at a time.
      while (rest.length > 0) {
        const asked = rest.slice(0, BATCH_FILES)
        const askedHashes = new Set(asked.map((file) => file.hash))
        const received = new Set<string>()
        const keep: { hash: string; bytes: Uint8Array }[] = []
        for (const file of await server.fetchBatch(asked).catch(() => [])) {
          if (!askedHashes.has(file.hash) || received.has(file.hash)) continue
          const bytes = new Uint8Array(file.bytes)
          // Content-addressed: bytes that aren't the file asked for aren't kept.
          if ((await hashOf(bytes)) !== file.hash) continue
          keep.push({ hash: file.hash, bytes })
          received.add(file.hash)
        }
        // A batch's files kept together: one write, one flush.
        await db.files.putMany(keep)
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
