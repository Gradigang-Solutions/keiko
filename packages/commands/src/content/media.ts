import { derivedId, isFileHash, MEDIA_NAME, MEDIA_NAME_MAX, type ReadTables } from '@keiko/core'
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

export function isNameMadeFor(name: string, sourceName: string): boolean {
  const [stem, extension] = split(sourceName)
  return (
    name.startsWith(`${stem}-`) &&
    name.endsWith(extension) &&
    /^[0-9a-f]{8}$/.test(name.slice(stem.length + 1, name.length - extension.length))
  )
}

export function sourceNameOf(name: string): string | null {
  const [stem, extension] = split(name)
  return /-[0-9a-f]{8}$/.test(stem) ? `${stem.slice(0, -9)}${extension}` : null
}

export async function hasMedia(read: ReadTables, name: string): Promise<boolean> {
  for (const known of new Set([name, name.normalize('NFC')])) {
    const row = await read.get('media', mediaId(known))
    if (row && !row.deleted) return true
  }
  return false
}

// A name already holding other content gets a unique one, as Anki does.
export async function mediaNameFor(
  read: ReadTables,
  name: string,
  blobId: string,
): Promise<{ name: string; held: boolean }> {
  const row = await read.get('media', mediaId(name))
  if (!row || row.deleted) return { name, held: false }
  if (row.blobId === blobId) return { name, held: true }
  const [stem, extension] = split(name)
  const own = `${stem}-${blobId.slice(0, 8)}${extension}`
  const ownRow = await read.get('media', mediaId(own))
  return { name: own, held: ownRow?.deleted === false && ownRow.blobId === blobId }
}

export async function keepMedia(
  ctx: CommandContext,
  sourceName: string,
  { blobId, size }: { blobId: string; size: number },
  importId?: string,
): Promise<{ name: string; added: boolean }> {
  const { name, held } = await mediaNameFor(ctx.store, sourceName, blobId)
  if (held) return { name, added: false }
  await ctx.store.put('media', {
    id: mediaId(name),
    deleted: false,
    name,
    blobId,
    size,
    ...(name === sourceName ? {} : { sourceName }),
    ...(importId ? { importId } : {}),
  })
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
