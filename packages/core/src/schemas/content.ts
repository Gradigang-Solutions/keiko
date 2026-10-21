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

// `anki:<guid>`; null when made in Keiko.
const noteSource = z.string().min(1).nullable()

export const noteSnapshot = z.object({
  noteTypeId: id,
  fields: z.record(z.string(), z.string()),
  tags: z.array(z.string()),
  source: noteSource,
  createdAt: z.number(),
  importId: z.string().min(1).optional(),
})
export type NoteSnapshot = z.infer<typeof noteSnapshot>

export const cardSnapshot = z.object({
  noteId: id,
  deckId: id,
  slot: z.string().min(1),
  flag: z.enum(flagColors).nullable(),
  suspended: z.boolean(),
  buriedUntil: z.number().nullable(),
  createdAt: z.number(),
})
export type CardSnapshot = z.infer<typeof cardSnapshot>

export const learningStep = z.string().regex(/^[1-9]\d*[mhd]$/, 'Expected a step like 1m, 6h or 2d')
export const learningSteps = z.array(learningStep).min(1)

export const fsrsWeights = z
  .array(z.number().finite())
  .refine((w) => [17, 19, 21].includes(w.length), 'FSRS weights come as 17, 19 or 21 numbers')

// Null falls back. Intervals in days.
const sm2SettingFields = {
  startingEase: z.number().min(1.3).max(5).nullable(),
  easyBonus: z.number().min(1).max(5).nullable(),
  hardMultiplier: z.number().min(0.5).max(3).nullable(),
  intervalModifier: z.number().min(0.1).max(5).nullable(),
  lapseMultiplier: z.number().min(0).max(1).nullable(),
  minimumLapseInterval: z.number().int().min(1).max(365).nullable(),
  graduatingInterval: z.number().int().min(1).max(365).nullable(),
  easyInterval: z.number().int().min(1).max(365).nullable(),
}

const studySettingFields = {
  newPerDay: z.number().int().min(0).max(9999).nullable(),
  maxReviewsPerDay: z.number().int().min(0).max(99999).nullable(),
  scheduler: z.enum(['fsrs', 'sm2']).nullable(),
  desiredRetention: z.number().min(0.7).max(0.99).nullable(),
  order: z.enum(['reviewsFirst', 'newFirst', 'mixed']).nullable(),
  learningSteps: learningSteps.nullable(),
  relearningSteps: learningSteps.nullable(),
  /** Days. */
  maxInterval: z.number().int().min(1).max(36500).nullable(),
  fsrsWeights: fsrsWeights.nullable(),
  ...sm2SettingFields,
}

const deckSettingFields = { ...studySettingFields, inheritFromParent: z.boolean() }

export const deckSettingsPatch = z.object(deckSettingFields).partial()

export const presetSettings = z.object(studySettingFields)
export type PresetSettings = z.infer<typeof presetSettings>
export const presetSettingsPatch = presetSettings.partial()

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
  presetId: nullableId,
  settings: deckSettings,
  createdAt: z.number(),
})
export type DeckSnapshot = z.infer<typeof deckSnapshot>

export const topicSnapshot = z.object({
  path: z.string().min(1),
  title: z.string().nullable(),
  description: z.string().nullable(),
  summary: z.string().nullable(),
  summaryDrafted: z.literal(true).optional(),
  pinned: z.boolean(),
  createdAt: z.number(),
})
export type TopicSnapshot = z.infer<typeof topicSnapshot>
