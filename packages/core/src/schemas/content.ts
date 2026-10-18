import { z } from 'zod'
import { deckColors } from '../domain/decks.ts'
import { fieldFormats, flagColors } from '../domain/notes.ts'

const deckColor = z.enum(deckColors)
const nullableId = z.string().min(1).nullable()
const id = z.string().min(1)

export const noteTypeField = z.object({ id, name: z.string().min(1), format: z.enum(fieldFormats) })
export const noteTypeTemplate = z.object({
  id,
  name: z.string().min(1),
  front: z.string(),
  back: z.string(),
})

/** A note type: fields, card templates, styling (import.md §2). */
export const noteTypeSnapshot = z.object({
  name: z.string().min(1),
  kind: z.enum(['normal', 'cloze']),
  fields: z.array(noteTypeField).min(1),
  templates: z.array(noteTypeTemplate).min(1),
  css: z.string(),
  colors: z
    .object({
      paper: z.boolean().optional(),
      text: z.boolean().optional(),
      drawings: z.boolean().optional(),
    })
    .optional(),
  autoplay: z.boolean().optional(),
  createdAt: z.number(),
})

/** Where a note came from, for re-import and export (`anki:<guid>`); null when made in Keiko. */
const noteSource = z.string().min(1).nullable()

/** A note: field values by field id, and its tags (topics), which its cards share. */
export const noteSnapshot = z.object({
  noteTypeId: id,
  fields: z.record(z.string(), z.string()),
  tags: z.array(z.string()),
  source: noteSource,
  createdAt: z.number(),
  /** The import that brought it; absent for notes made in Keiko. */
  importId: z.string().min(1).optional(),
})
export type NoteSnapshot = z.infer<typeof noteSnapshot>

/** Everything about a card except its content (its note's) and scheduling (its reviews'). */
export const cardSnapshot = z.object({
  noteId: id,
  deckId: id,
  /** Which card of its note: a template id, or `c1`, `c2`… for a cloze deletion. */
  slot: z.string().min(1),
  flag: z.enum(flagColors).nullable(),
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

/**
 * Anki's SM-2 settings (import.md §2); `null` falls back. Multipliers, and intervals in days.
 */
const sm2SettingFields = {
  /** Ease a card graduates with. */
  startingEase: z.number().min(1.3).max(5).nullable(),
  /** Extra multiplier for Easy. */
  easyBonus: z.number().min(1).max(5).nullable(),
  /** Interval multiplier for Hard. */
  hardMultiplier: z.number().min(0.5).max(3).nullable(),
  /** Scales every review interval. */
  intervalModifier: z.number().min(0.1).max(5).nullable(),
  /** The interval after a lapse, as a share of the old one. */
  lapseMultiplier: z.number().min(0).max(1).nullable(),
  minimumLapseInterval: z.number().int().min(1).max(365).nullable(),
  /** Days after graduating with Good. */
  graduatingInterval: z.number().int().min(1).max(365).nullable(),
  /** Days after graduating with Easy. */
  easyInterval: z.number().int().min(1).max(365).nullable(),
}

/** Study settings, shared by presets and deck overrides; `null` falls back (see `data.md` §2). */
const studySettingFields = {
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
  ...sm2SettingFields,
}

/** Per-deck study overrides; `null` means "inherit" (preset, parent deck or global settings). */
const deckSettingFields = { ...studySettingFields, inheritFromParent: z.boolean() }

/** A change to some settings: absent fields are untouched, `null` goes back to inheriting. */
export const deckSettingsPatch = z.object(deckSettingFields).partial()

export const presetSettings = z.object(studySettingFields)
export type PresetSettings = z.infer<typeof presetSettings>
/** A change to a preset's settings: absent fields are untouched, `null` falls back. */
export const presetSettingsPatch = presetSettings.partial()

/** Study settings several decks share (Anki's options groups). */
export const presetSnapshot = z.object({
  name: z.string().min(1),
  settings: presetSettings,
  createdAt: z.number(),
})
export type PresetSnapshot = z.infer<typeof presetSnapshot>

export const deckSettings = z.object(deckSettingFields)
export type DeckSettings = z.infer<typeof deckSettings>

export const deckSnapshot = z.object({
  name: z.string().min(1),
  color: deckColor,
  parentId: nullableId,
  /** The preset it uses; null: its parent's settings (when inheriting), else the global ones. */
  presetId: nullableId,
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
  /** The summary was written by the AI (a proposal of its, applied), until the user edits it. */
  summaryDrafted: z.literal(true).optional(),
  pinned: z.boolean(),
  createdAt: z.number(),
})
export type TopicSnapshot = z.infer<typeof topicSnapshot>
