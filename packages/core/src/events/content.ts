import { z } from 'zod'
import { cardTypes, deckColors } from '../domain/cards.ts'
import { defineEvent } from './define.ts'

const cardType = z.enum(cardTypes)
const deckColor = z.enum(deckColors)
const nullableId = z.string().min(1).nullable()

/** Everything about a card except its scheduling (a projection of its reviews). */
export const cardSnapshot = z.object({
  /** Shared by sibling cards made from the same source (reverse, cloze). */
  noteId: z.string().min(1),
  deckId: z.string().min(1),
  type: cardType,
  /** Which card of the note: 0 front, 1 reverse, or the cloze number. */
  ord: z.number().int().min(0),
  front: z.string(),
  back: z.string(),
  tags: z.array(z.string()),
  flagged: z.boolean(),
  suspended: z.boolean(),
  buriedUntil: z.number().nullable(),
  createdAt: z.number(),
})
export type CardSnapshot = z.infer<typeof cardSnapshot>

/** A learning step: `1m`, `6h`, `2d`. */
export const learningStep = z.string().regex(/^[1-9]\d*[mhd]$/, 'Expected a step like 1m, 6h or 2d')
export const learningSteps = z.array(learningStep).min(1)

/** FSRS parameters: 21 numbers for FSRS-6; 17 (FSRS-4.5) and 19 (FSRS-5) are migrated. */
export const fsrsWeights = z
  .array(z.number().finite())
  .refine((w) => [17, 19, 21].includes(w.length), 'FSRS weights come as 17, 19 or 21 numbers')

/** Per-deck study overrides; `null` means "inherit" (from the parent deck or global settings). */
const deckSettingFields = {
  newPerDay: z.number().int().min(0).max(9999).nullable(),
  maxReviewsPerDay: z.number().int().min(0).max(99999).nullable(),
  scheduler: z.enum(['fsrs', 'sm2']).nullable(),
  desiredRetention: z.number().min(0.7).max(0.99).nullable(),
  order: z.enum(['reviewsFirst', 'newFirst', 'mixed']).nullable(),
  learningSteps: learningSteps.nullable(),
  /** Steps after a lapse; by default the last learning step. */
  relearningSteps: learningSteps.nullable(),
  /** Days. */
  maxInterval: z.number().int().min(1).max(36500).nullable(),
  fsrsWeights: fsrsWeights.nullable(),
  inheritFromParent: z.boolean(),
}

/** A change to some settings: absent fields are untouched, `null` goes back to inheriting. */
export const deckSettingsPatch = z.object(deckSettingFields).partial()

export const deckSettings = z.object(deckSettingFields)
export type DeckSettings = z.infer<typeof deckSettings>

export const deckSnapshot = z.object({
  name: z.string().min(1),
  color: deckColor,
  parentId: nullableId,
  settings: deckSettings,
  createdAt: z.number(),
})
export type DeckSnapshot = z.infer<typeof deckSnapshot>

export const topicSnapshot = z.object({
  path: z.string().min(1),
  title: z.string().nullable(),
  description: z.string().nullable(),
  /** Markdown summary note. */
  summary: z.string().nullable(),
  pinned: z.boolean(),
  createdAt: z.number(),
})
export type TopicSnapshot = z.infer<typeof topicSnapshot>

const cardFields = {
  front: z.string().optional(),
  back: z.string().optional(),
  type: cardType.optional(),
}
const topicFields = {
  title: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
}

// Cards. Deletion events carry the snapshot so undo can restore it.
export const CardCreated = defineEvent({
  type: 'CardCreated',
  version: 2,
  entity: 'card',
  schema: z.object({
    card: cardSnapshot,
    /** Its place among the cards its command run created (a run shares one HLC time). */
    position: z.number().int().min(0),
  }),
  upcasters: { 1: (data) => ({ ...(data as object), position: 0 }) },
})
export const CardDeleted = defineEvent({
  type: 'CardDeleted',
  entity: 'card',
  schema: z.object({ card: cardSnapshot }),
})
export const CardRestored = defineEvent({
  type: 'CardRestored',
  entity: 'card',
  schema: z.object({ card: cardSnapshot }),
})
export const CardFieldsUpdated = defineEvent({
  type: 'CardFieldsUpdated',
  entity: 'card',
  schema: z.object({ ...cardFields, previous: z.object(cardFields) }),
})
/** Set operations, so concurrent tag edits never conflict (sync.md §4). */
export const CardTagsChanged = defineEvent({
  type: 'CardTagsChanged',
  entity: 'card',
  schema: z.object({ add: z.array(z.string()), remove: z.array(z.string()) }),
})
export const CardMoved = defineEvent({
  type: 'CardMoved',
  entity: 'card',
  schema: z.object({ deckId: z.string().min(1), previous: z.string().min(1) }),
})
export const CardSuspended = defineEvent({
  type: 'CardSuspended',
  entity: 'card',
  schema: z.object({ suspended: z.boolean() }),
})
export const CardBuried = defineEvent({
  type: 'CardBuried',
  entity: 'card',
  schema: z.object({ buriedUntil: z.number().nullable(), previous: z.number().nullable() }),
})
export const CardFlagged = defineEvent({
  type: 'CardFlagged',
  entity: 'card',
  schema: z.object({ flagged: z.boolean() }),
})

// Decks. Version 2 added the per-deck scheduling settings (steps, maximum interval, FSRS
// weights); version 1 snapshots read them as "inherit".
const deckSettingsV2 = {
  learningSteps: null,
  relearningSteps: null,
  maxInterval: null,
  fsrsWeights: null,
}
const deckSnapshotEvent = (type: 'DeckCreated' | 'DeckDeleted' | 'DeckRestored') =>
  defineEvent({
    type,
    version: 2,
    entity: 'deck',
    schema: z.object({ deck: deckSnapshot }),
    upcasters: {
      1: (data) => {
        const { deck } = data as { deck: { settings: object } }
        return {
          ...(data as object),
          deck: { ...deck, settings: { ...deckSettingsV2, ...deck.settings } },
        }
      },
    },
  })
export const DeckCreated = deckSnapshotEvent('DeckCreated')
export const DeckDeleted = deckSnapshotEvent('DeckDeleted')
export const DeckRestored = deckSnapshotEvent('DeckRestored')
export const DeckRenamed = defineEvent({
  type: 'DeckRenamed',
  entity: 'deck',
  schema: z.object({ name: z.string().min(1), previous: z.string().min(1) }),
})
export const DeckColorChanged = defineEvent({
  type: 'DeckColorChanged',
  entity: 'deck',
  schema: z.object({ color: deckColor, previous: deckColor }),
})
export const DeckMoved = defineEvent({
  type: 'DeckMoved',
  entity: 'deck',
  schema: z.object({ parentId: nullableId, previous: nullableId }),
})
export const DeckSettingsUpdated = defineEvent({
  type: 'DeckSettingsUpdated',
  entity: 'deck',
  schema: z.object({ settings: deckSettingsPatch, previous: deckSettingsPatch }),
})

// Topics
export const TopicCreated = defineEvent({
  type: 'TopicCreated',
  entity: 'topic',
  schema: z.object({ topic: topicSnapshot }),
})
export const TopicDeleted = defineEvent({
  type: 'TopicDeleted',
  entity: 'topic',
  schema: z.object({ topic: topicSnapshot }),
})
export const TopicRestored = defineEvent({
  type: 'TopicRestored',
  entity: 'topic',
  schema: z.object({ topic: topicSnapshot }),
})
export const TopicUpdated = defineEvent({
  type: 'TopicUpdated',
  entity: 'topic',
  schema: z.object({ ...topicFields, previous: z.object(topicFields) }),
})
/** Also used to re-parent: the parent is part of the path. */
export const TopicRenamed = defineEvent({
  type: 'TopicRenamed',
  entity: 'topic',
  schema: z.object({ path: z.string().min(1), previous: z.string().min(1) }),
})
export const TopicPinned = defineEvent({
  type: 'TopicPinned',
  entity: 'topic',
  schema: z.object({ pinned: z.boolean() }),
})
