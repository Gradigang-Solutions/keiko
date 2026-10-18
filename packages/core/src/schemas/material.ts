import { z } from 'zod'

export const materialKinds = ['document', 'note', 'link', 'image'] as const
export type MaterialKind = (typeof materialKinds)[number]

/** Reference material attached to a topic: shared by every card that uses the tag. */
export const materialSnapshot = z.object({
  topicId: z.string().min(1),
  kind: z.enum(materialKinds),
  title: z.string(),
  /** Content-addressed blob (documents, images), uploaded before the row that refers to it is pushed. */
  blobId: z.string().min(1).nullable(),
  url: z.string().nullable(),
  /** Note body. */
  markdown: z.string().nullable(),
  /** A note the AI wrote (a proposal of its, applied), until the user edits it. */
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
