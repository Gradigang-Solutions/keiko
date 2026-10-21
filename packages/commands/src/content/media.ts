import { derivedId, isFileHash, MEDIA_NAME, MEDIA_NAME_MAX } from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type CommandContext } from '../define.ts'

/** A media file's id, from its name: one file per name. */
export const mediaId = (name: string) => derivedId(`media:${name}`)

/**
 * Keeps a media file under its name, or under a name of its own when the name holds other content
 * (Anki does the same: an import's fields are rewritten to it). Returns the name it's kept under,
 * and whether it was added (it may be stored already).
 */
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

export const mediaAdd = defineCommand({
  id: 'media.add',
  title: 'Add media',
  schema: z.object({
    /**
     * The file's name, as a field names it: no spaces or characters that end a reference
     * (`![](…)`, `[sound:…]`, `src="…"`), no folders.
     */
    name: z
      .string()
      .min(1)
      .max(MEDIA_NAME_MAX)
      .regex(MEDIA_NAME, 'A name without spaces, brackets, quotes or slashes'),
    /** The file, stored on this device first (its SHA-256). */
    blobId: z.string().refine(isFileHash, 'A file id (its SHA-256)'),
    /** The file's size, in bytes. */
    size: z.number().int().min(0),
  }),
  // Hidden from AI and MCP: they have no files to add.
  writes: true,
  undo: false,
  ai: 'never',
  blobs: ({ blobId }) => [blobId],
  /** The name the file is kept under: its own, or one made unique when taken by other content. */
  async execute({ name, blobId, size }, ctx) {
    return { name: (await keepMedia(ctx, name, { blobId, size })).name }
  },
})
