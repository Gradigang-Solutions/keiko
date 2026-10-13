import { z } from 'zod'
import { defineEvent } from './define.ts'

export const materialKinds = ['document', 'note', 'link', 'image'] as const
export type MaterialKind = (typeof materialKinds)[number]

/** Reference material attached to a topic: shared by every card that uses the tag. */
export const materialSnapshot = z.object({
  topicId: z.string().min(1),
  kind: z.enum(materialKinds),
  title: z.string(),
  /** Content-addressed blob (documents, images), uploaded before this event. */
  blobId: z.string().min(1).nullable(),
  url: z.string().nullable(),
  /** Note body. */
  markdown: z.string().nullable(),
  /** Last page read (documents). */
  lastPage: z.number().int().min(1).nullable(),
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

export const MaterialAdded = defineEvent({
  type: 'MaterialAdded',
  entity: 'material',
  schema: z.object({ material: materialSnapshot }),
})
export const MaterialRemoved = defineEvent({
  type: 'MaterialRemoved',
  entity: 'material',
  schema: z.object({ material: materialSnapshot }),
})
export const MaterialRestored = defineEvent({
  type: 'MaterialRestored',
  entity: 'material',
  schema: z.object({ material: materialSnapshot }),
})
const materialFields = {
  title: z.string().optional(),
  markdown: z.string().nullable().optional(),
  topicId: z.string().min(1).optional(),
}
export const MaterialUpdated = defineEvent({
  type: 'MaterialUpdated',
  entity: 'material',
  schema: z.object({ ...materialFields, previous: z.object(materialFields) }),
})
export const ReadingPositionSet = defineEvent({
  type: 'ReadingPositionSet',
  entity: 'material',
  schema: z.object({ page: z.number().int().min(1), previous: z.number().int().min(1).nullable() }),
})

export const HighlightCreated = defineEvent({
  type: 'HighlightCreated',
  entity: 'highlight',
  schema: z.object({ highlight: highlightSnapshot }),
})
export const HighlightDeleted = defineEvent({
  type: 'HighlightDeleted',
  entity: 'highlight',
  schema: z.object({ highlight: highlightSnapshot }),
})
export const HighlightRestored = defineEvent({
  type: 'HighlightRestored',
  entity: 'highlight',
  schema: z.object({ highlight: highlightSnapshot }),
})
export const HighlightNoteUpdated = defineEvent({
  type: 'HighlightNoteUpdated',
  entity: 'highlight',
  schema: z.object({ note: z.string().nullable(), previous: z.string().nullable() }),
})
/** A card was made from a highlight ("card made" marker). Entity is the highlight. */
export const HighlightCardLinked = defineEvent({
  type: 'HighlightCardLinked',
  entity: 'highlight',
  schema: z.object({ cardId: z.string().min(1), linked: z.boolean() }),
})
