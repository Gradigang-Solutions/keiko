import type { BlobService } from '@keiko/commands'
import { BATCH_BYTES, BATCH_FILES, SMALL_FILE, type PackedFile, type ReadTables } from '@keiko/core'
import { createHttpFiles, type HttpSyncServerOptions } from '@keiko/data'

/** Files on this device by their id (the SHA-256 of their bytes, server.md §5). */
interface FileStore {
  get(hash: string): Promise<Blob | undefined>
  put(hash: string, bytes: Blob): Promise<void>
}

/**
 * A library's files as files of the origin's private file system (storage.md §6), one per id in
 * a directory of the library's own, as Anki keeps a media folder. Written through a synchronous
 * access handle (a worker's): a file is whole once its handle is flushed and closed.
 */
async function opfsFiles(directory: string): Promise<FileStore> {
  const root = await navigator.storage.getDirectory()
  const dir = await root.getDirectoryHandle(directory, { create: true })
  return {
    async get(hash) {
      try {
        return await (await dir.getFileHandle(hash)).getFile()
      } catch {
        return undefined
      }
    },
    async put(hash, bytes) {
      const handle = await dir.getFileHandle(hash, { create: true })
      const access = await (
        handle as FileSystemFileHandle & {
          createSyncAccessHandle(): Promise<{
            truncate(size: number): void
            write(buffer: Uint8Array): number
            flush(): void
            close(): void
          }>
        }
      ).createSyncAccessHandle()
      try {
        access.truncate(0)
        access.write(new Uint8Array(await bytes.arrayBuffer()))
        access.flush()
      } finally {
        access.close()
      }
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
  api: HttpSyncServerOptions,
): Promise<DeviceFiles> {
  const db = { files: await opfsFiles(directory) }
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
      await db.files.put(hash, bytes)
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
      if (!(await has(hash))) await db.files.put(hash, file)
      return hash
    },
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
        const file = await db.files.get(hash)
        if (!file) continue
        const bytes = new Uint8Array(await file.arrayBuffer())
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
          await db.files.put(file.hash, new Blob([bytes]))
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
