import { z } from 'zod'

const id = z.string().min(1)
const count = z.number().int().min(0)

/**
 * Imports (import.md §6). An import runs as steps, each its own command run: a setup step, then
 * media and notes in batches, then the finish. Until it finishes it can be aborted, which removes
 * what it brought; a finished import is ordinary data.
 */

/** What an import created that wasn't there before: an abort removes it if nothing else uses it. */
export const importCreated = z.object({
  noteTypes: z.array(id),
  decks: z.array(id),
  presets: z.array(id),
  topics: z.array(id),
})
export type ImportCreated = z.infer<typeof importCreated>

export const importTotals = z.object({ notes: count, cards: count, reviews: count, media: count })
export type ImportTotals = z.infer<typeof importTotals>

/** How far replayed due dates are from the source's: cards compared, within a day, furthest off. */
export const importDrift = z.object({
  compared: count,
  withinDay: count,
  furthest: z.array(z.object({ cardId: id, days: z.number() })),
})
export type ImportDrift = z.infer<typeof importDrift>

/**
 * A media file fields refer to by name, as in Anki's media folder. Entity id is derived from the
 * name. An import renames a file whose name is taken by other content (`sourceName` keeps the
 * name its fields use, rewritten as they're imported).
 */
export const mediaFile = z.object({
  name: z.string().min(1),
  blobId: id,
  /** In bytes: small files come down in batches, chosen by it (server.md §5). */
  size: z.number().int().min(0),
  sourceName: z.string().min(1).optional(),
  importId: id.optional(),
})
export type MediaFile = z.infer<typeof mediaFile>
