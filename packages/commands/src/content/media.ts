import { derivedId, isFileHash, MEDIA_NAME, MEDIA_NAME_MAX } from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type CommandContext } from '../define.ts'

export const mediaId = (name: string) => derivedId(`media:${name}`)

// A name already holding other content gets a unique one, as Anki does.
export async function keepMedia(
  ctx: CommandContext,
  name: string,
  file: { blobId: string; size: number },
  importId?: string,
): Promise<{ name: string; added: boolean }> {
  const { blobId, size } = file
  const from = importId ? { importId } : {}
  const row = await ctx.store.get('media', mediaId(name))
  if (row && !row.deleted && row.blobId === blobId) return { name, added: false }
  if (!row || row.deleted) {
    await ctx.store.put('media', { id: mediaId(name), deleted: false, name, blobId, size, ...from })
    return { name, added: true }
  }
  const dot = name.lastIndexOf('.')
  const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
  const own = `${stem}-${blobId.slice(0, 8)}${extension}`
  const ownRow = await ctx.store.get('media', mediaId(own))
  if (ownRow && !ownRow.deleted && ownRow.blobId === blobId) return { name: own, added: false }
  await ctx.store.put('media', {
    id: mediaId(own),
    deleted: false,
    name: own,
    blobId,
    size,
    sourceName: name,
    ...from,
  })
  return { name: own, added: true }
}

const mediaAdd = defineCommand({
  id: 'media.add',
  title: 'Add media',
  schema: z.object({
    name: z
      .string()
      .min(1)
      .max(MEDIA_NAME_MAX)
      .regex(MEDIA_NAME, 'A name without spaces, brackets, quotes or slashes'),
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
