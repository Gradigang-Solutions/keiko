import { z } from 'zod'

export const materialKinds = ['document', 'note', 'link', 'image'] as const
export type MaterialKind = (typeof materialKinds)[number]

export const materialSnapshot = z.object({
  topicId: z.string().min(1),
  kind: z.enum(materialKinds),
  title: z.string(),
  blobId: z.string().min(1).nullable(),
  url: z.string().nullable(),
  markdown: z.string().nullable(),
  drafted: z.literal(true).optional(),
  createdAt: z.number(),
})
export type MaterialSnapshot = z.infer<typeof materialSnapshot>

export const highlightSnapshot = z.object({
  materialId: z.string().min(1),
  page: z.number().int().min(1),
  range: z.object({ start: z.number().int().min(0), end: z.number().int().min(0) }),
  text: z.string(),
  note: z.string().nullable(),
  createdAt: z.number(),
})
export type HighlightSnapshot = z.infer<typeof highlightSnapshot>
