import { strFromU8 } from 'fflate'
import { decompress } from 'fzstd'
import { readCollection, type AnkiCollection } from './collection.ts'
import type { AnkiMediaFile, Generation } from './model.ts'
import { ProtoMessage } from './protobuf.ts'
import type { ByteSource, OpenSqlite } from './source.ts'
import { parseJson } from './text.ts'
import { readZipDirectory, readZipEntry, type ZipEntry } from './zip.ts'

export interface AnkiPackage extends AnkiCollection {
  generation: Generation
  media: AnkiMediaFile[]
  close(): Promise<void>
}

const collectionFile: Record<Generation, string> = {
  legacy1: 'collection.anki2',
  legacy2: 'collection.anki21',
  latest: 'collection.anki21b',
}

export class AnkiPackageError extends Error {
  override name = 'AnkiPackageError'
}

/**
 * Opens an `.apkg` or `.colpkg` of any generation. `meta` names the generation; without it, the
 * collection file present does. Every package from Anki 2.1.50 on also holds a placeholder
 * `collection.anki2` asking to update Anki: it's never read when a newer file is there.
 */
export async function openAnkiPackage(
  source: ByteSource,
  openSqlite: OpenSqlite,
): Promise<AnkiPackage> {
  const entries = await readZipDirectory(source)
  const entry = (name: string) => entries.get(name)
  const read = async (name: string) => {
    const found = entry(name)
    if (!found) throw new AnkiPackageError(`The package has no ${name}`)
    return readZipEntry(source, found)
  }

  const generation = await generationOf(entries, read)
  const compressed = generation === 'latest'
  const bytes = await read(collectionFile[generation])
  const db = await openSqlite(compressed ? decompress(bytes) : bytes)
  try {
    const collection = await readCollection(db)
    const media = entry('media')
      ? await mediaOf(source, entries, await read('media'), compressed)
      : []
    return { ...collection, generation, media, close: () => db.close() }
  } catch (error) {
    await db.close()
    throw error
  }
}

async function generationOf(
  entries: ReadonlyMap<string, ZipEntry>,
  read: (name: string) => Promise<Uint8Array>,
): Promise<Generation> {
  if (entries.has('meta')) {
    // PackageMetadata: version 1 (1 legacy 1, 2 legacy 2, 3 latest).
    const version = new ProtoMessage(await read('meta')).int(1)
    if (version === 3) return 'latest'
    if (version === 2) return 'legacy2'
    if (version === 1) return 'legacy1'
  }
  if (entries.has('collection.anki21b')) return 'latest'
  if (entries.has('collection.anki21')) return 'legacy2'
  if (entries.has('collection.anki2')) return 'legacy1'
  throw new AnkiPackageError('Not an Anki package: no collection file')
}

/**
 * A media file's bytes, its size as the media list gives it. Anki's frames don't say how large
 * a file is: told nothing, the decoder takes a window of 2 MB for each file and moves all of it
 * after each block, which costs a phone a few milliseconds a file. Into a buffer of the listed
 * size, it decodes straight away. The decoder fills the buffer it's given whatever the frame
 * holds, so the listed size is trusted (Anki's own, the file's length).
 */
function decompressMedia(bytes: Uint8Array, size: number): Uint8Array {
  return size > 0 ? decompress(bytes, new Uint8Array(size)) : decompress(bytes)
}

/**
 * The media list: a JSON map of zip entry to name (legacy), or a zstd-compressed `MediaEntries`
 * protobuf whose n-th entry is zip entry `n` (latest), its file zstd-compressed too.
 */
async function mediaOf(
  source: ByteSource,
  entries: ReadonlyMap<string, ZipEntry>,
  list: Uint8Array,
  compressed: boolean,
): Promise<AnkiMediaFile[]> {
  const files: { entry: string; name: string; size: number | null }[] = []
  if (compressed) {
    // MediaEntries: entries 1 (name 1, size 2, legacy_zip_filename 255).
    new ProtoMessage(decompress(list)).messages(1).forEach((file, index) => {
      files.push({
        entry: String(file.has(255) ? file.int(255) : index),
        name: file.string(1),
        size: file.int(2),
      })
    })
  } else {
    const map: unknown = parseJson(strFromU8(list) || '{}')
    for (const [entry, name] of Object.entries(map && typeof map === 'object' ? map : {})) {
      if (typeof name === 'string') files.push({ entry, name, size: null })
    }
  }
  return files.flatMap(({ entry, name, size }) => {
    const found = entries.get(entry)
    if (!found) return []
    return [
      {
        name,
        size: size ?? found.size,
        read: async () => {
          const bytes = await readZipEntry(source, found)
          return compressed ? decompressMedia(bytes, size ?? 0) : bytes
        },
      },
    ]
  })
}
