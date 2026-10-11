/**
 * What an Anki package holds, as Anki has it: the reader's output. Ids are Anki's (milliseconds),
 * times are as Anki stores them. Mapping it to Keiko's model is the import's job.
 */

/** Package generations (`import.md` §1). */
export type Generation = 'legacy1' | 'legacy2' | 'latest'

export interface AnkiNoteType {
  id: number
  name: string
  kind: 'normal' | 'cloze'
  css: string
  /** Index of the field Anki sorts and searches by. */
  sortField: number
  /** Seconds. */
  modified: number
  fields: { ord: number; name: string; description: string; plainText: boolean }[]
  templates: { ord: number; name: string; front: string; back: string }[]
}

export interface AnkiDeck {
  id: number
  /** Names from the top: `A::B` is `['A', 'B']`. */
  path: string[]
  description: string
  /** Filtered decks borrow cards from others; they aren't imported as decks. */
  filtered: boolean
  /** A filtered deck's answers reschedule its cards (otherwise they're cramming). */
  reschedule: boolean
  /** A normal deck's preset. */
  presetId: number | null
  /** A normal deck's own limits, overriding its preset's. */
  newLimit: number | null
  reviewLimit: number | null
}

export interface AnkiPreset {
  id: number
  name: string
  /** Minutes. */
  learnSteps: number[]
  relearnSteps: number[]
  newPerDay: number
  reviewsPerDay: number
  /** Days. */
  maxInterval: number
  desiredRetention: number
  /** The newest FSRS parameters it has (FSRS-6, else 5, else 4.5); empty for the defaults. */
  fsrsParams: number[]
  /** SM-2: ease as a multiplier (2.5), multipliers, and intervals in days. */
  initialEase: number
  easyMultiplier: number
  hardMultiplier: number
  lapseMultiplier: number
  intervalMultiplier: number
  minimumLapseInterval: number
  graduatingGood: number
  graduatingEasy: number
  buryNew: boolean
  buryReviews: boolean
  buryInterdayLearning: boolean
  newCardOrder: 'due' | 'random'
}

export interface AnkiSettings {
  /** FSRS on (otherwise SM-2). */
  fsrs: boolean
  /** Hour the study day starts (0–23). */
  rolloverHour: number
  /** When the collection was created (seconds): review cards' `due` counts days from its day. */
  createdAt: number
  schedulerVersion: number
}

export interface AnkiNote {
  id: number
  guid: string
  noteTypeId: number
  /** Seconds. */
  modified: number
  fields: string[]
  tags: string[]
}

export interface AnkiCard {
  id: number
  noteId: number
  deckId: number
  ord: number
  /** 0 new, 1 learning, 2 review, 3 relearning. */
  type: number
  /** -3, -2 buried; -1 suspended; 0 new; 1 learning; 2 review; 3 day-learning; 4 preview. */
  queue: number
  /** New: position; review: day number; learning: seconds. */
  due: number
  interval: number
  /** SM-2 ease as a multiplier (2.5); 0 for a new card. */
  ease: number
  reps: number
  lapses: number
  /** In a filtered deck: its own due and deck. */
  originalDue: number
  originalDeckId: number
  /** 0 none, 1–7 red, orange, green, blue, pink, turquoise, purple. */
  flag: number
  /** Seconds. */
  modified: number
  /** FSRS memory state, when Anki computed one. */
  memory: { stability: number; difficulty: number } | null
  desiredRetention: number | null
  /** A new card's position before it was moved (reset, filtered). */
  originalPosition: number | null
}

export type AnkiReviewKind =
  'learning' | 'review' | 'relearning' | 'filtered' | 'manual' | 'rescheduled'

export interface AnkiReview {
  /** Milliseconds: when it happened. */
  id: number
  cardId: number
  /** 1–4 for an answer; 0 for a manual or rescheduled entry. */
  button: number
  /** After: days, or negative seconds while learning. */
  interval: number
  lastInterval: number
  /** SM-2 ease × 1000, or FSRS difficulty; 0 for a forget. */
  factor: number
  durationMs: number
  kind: AnkiReviewKind
}

export interface AnkiMediaFile {
  /** The name fields refer to it by. */
  name: string
  size: number
  read(): Promise<Uint8Array>
}

/** Notes (in id order) with their cards and review log. */
export interface AnkiBatch {
  notes: AnkiNote[]
  cards: AnkiCard[]
  reviews: AnkiReview[]
}
