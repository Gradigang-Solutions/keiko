import { z } from 'zod'

const id = z.string().min(1)
const count = z.number().int().min(0)

export const importCreated = z.object({
  noteTypes: z.array(id),
  decks: z.array(id),
  presets: z.array(id),
  topics: z.array(id),
})
export type ImportCreated = z.infer<typeof importCreated>

export const importTotals = z.object({ notes: count, cards: count, reviews: count, media: count })
export type ImportTotals = z.infer<typeof importTotals>

export const mediaFile = z.object({
  name: z.string().min(1),
  blobId: id,
  /** Bytes. */
  size: z.number().int().min(0),
  sourceName: z.string().min(1).optional(),
  importId: id.optional(),
})
export type MediaFile = z.infer<typeof mediaFile>
