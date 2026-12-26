import {
  derivedId,
  isFileHash,
  MEDIA_NAME,
  MEDIA_NAME_MAX,
  type ReadTables,
  type Row,
} from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type CommandContext } from '../define.ts'

export const mediaName = z
  .string()
  .min(1)
  .max(MEDIA_NAME_MAX)
  .regex(MEDIA_NAME, 'A name without spaces, brackets, quotes or slashes')

const mediaId = (name: string) => derivedId(`media:${name}`)

function split(name: string): [stem: string, extension: string] {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
}

const nameWith = (stem: string, blobId: string, extension: string) => {
  const own = `-${blobId.slice(0, 8)}${extension}`
  const room = MEDIA_NAME_MAX - own.length
  return `${stem.length > room ? stem.slice(0, room).replace(/[\ud800-\udbff]$/, '') : stem}${own}`
}

const LONGEST_EXTENSION = 10

export function permanentName(name: string, blobId: string): string {
  const known = name.normalize('NFC')
  const [stem, extension] = split(known)
  if (stem.endsWith(`-${blobId.slice(0, 8)}`)) return known
  return extension.length > LONGEST_EXTENSION
    ? nameWith(known, blobId, '')
    : nameWith(stem, blobId, extension)
}

export async function mediaNamed(
  read: ReadTables,
  name: string,
): Promise<Row<'media'> | undefined> {
  for (const known of new Set([name, name.normalize('NFC')])) {
    const row = await read.get('media', mediaId(known))
    if (row && !row.deleted) return row
  }
  return undefined
}

export const hasMedia = async (read: ReadTables, name: string) =>
  (await mediaNamed(read, name)) !== undefined

// A name already holding other content gets a unique one, as Anki does.
async function mediaNameFor(
  read: ReadTables,
  name: string,
  blobId: string,
): Promise<{ name: string; held: boolean }> {
  const row = await read.get('media', mediaId(name))
  if (!row || row.deleted) return { name, held: false }
  if (row.blobId === blobId) return { name, held: true }
  const [stem, extension] = split(name)
  const own = nameWith(stem, blobId, extension)
  const ownRow = await read.get('media', mediaId(own))
  return { name: own, held: ownRow?.deleted === false && ownRow.blobId === blobId }
}

export async function addMedia(
  ctx: CommandContext,
  {
    name,
    blobId,
    size,
    sourceName,
    importId,
  }: {
    name: string
    blobId: string
    size: number
    sourceName?: string | undefined
    importId?: string | undefined
  },
) {
  await ctx.store.put('media', {
    id: mediaId(name),
    deleted: false,
    name,
    blobId,
    size,
    ...(sourceName === undefined || name === sourceName ? {} : { sourceName }),
    ...(importId ? { importId } : {}),
  })
}

export async function keepMedia(
  ctx: CommandContext,
  sourceName: string,
  { blobId, size }: { blobId: string; size: number },
  importId?: string,
): Promise<{ name: string; added: boolean }> {
  const { name, held } = await mediaNameFor(ctx.store, sourceName, blobId)
  if (held) return { name, added: false }
  await addMedia(ctx, { name, blobId, size, sourceName, importId })
  return { name, added: true }
}

const mediaAdd = defineCommand({
  id: 'media.add',
  title: 'Add media',
  schema: z.object({
    name: mediaName,
    blobId: z.string().refine(isFileHash, 'A file id (its SHA-256)'),
    size: z.number().int().min(0),
  }),
  // Hidden from AI and MCP: they have no files to add.
  writes: true,
  undo: false,
  ai: 'never',
  blobs: ({ blobId }) => [blobId],
  async execute({ name, blobId, size }, ctx) {
    return { name: (await keepMedia(ctx, name, { blobId, size })).name }
  },
})

export const commands = [mediaAdd] as const
