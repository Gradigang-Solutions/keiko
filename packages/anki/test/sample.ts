import type { AnkiCard, AnkiNote, AnkiPreset, AnkiReview } from '../src/index.ts'
import type { Collection } from './build.ts'

/**
 * A small collection with what real exports rarely show at once: both note-type kinds, nested
 * decks with their own limits, a filtered deck that doesn't reschedule, two presets (one with
 * FSRS parameters), every card state, flags, FSRS memory and every kind of review log entry.
 */
const preset = (fields: Partial<AnkiPreset> & Pick<AnkiPreset, 'id' | 'name'>): AnkiPreset => ({
  learnSteps: [1, 10],
  relearnSteps: [10],
  newPerDay: 20,
  reviewsPerDay: 200,
  maxInterval: 36500,
  desiredRetention: 0.9,
  fsrsParams: [],
  initialEase: 2.5,
  easyMultiplier: 1.3,
  hardMultiplier: 1.2,
  lapseMultiplier: 0,
  intervalMultiplier: 1,
  minimumLapseInterval: 1,
  graduatingGood: 1,
  graduatingEasy: 4,
  buryNew: false,
  buryReviews: false,
  buryInterdayLearning: false,
  newCardOrder: 'due',
  ...fields,
})

const notes: AnkiNote[] = Array.from({ length: 12 }, (_, i) => {
  const cloze = i % 2 === 1
  return {
    id: 1_700_000_001_000 + i * 1000,
    guid: `guid-${i}`,
    noteTypeId: cloze ? 1002 : 1001,
    modified: 1_700_000_200 + i,
    fields: cloze ? [`{{c1::x${i}}} and {{c2::y}}`, ''] : [`Q${i}`, `A${i} <img src="a.png">`],
    tags: i % 3 === 0 ? ['lang::verbs', 'hard'] : [],
  }
})

const newCard = (note: AnkiNote, ord: number, position: number): AnkiCard => ({
  id: note.id + ord + 1,
  noteId: note.id,
  deckId: position % 2 ? 11 : 1,
  ord,
  type: 0,
  queue: 0,
  due: position,
  interval: 0,
  ease: 0,
  reps: 0,
  lapses: 0,
  originalDue: 0,
  originalDeckId: 0,
  flag: 0,
  modified: 1_700_000_300 + position,
  memory: null,
  desiredRetention: null,
  originalPosition: null,
})

const cards = notes.flatMap((note, i) =>
  (note.noteTypeId === 1002 ? [0, 1] : [0]).map((ord) => newCard(note, ord, i * 2 + ord)),
)
const studied = { type: 2, queue: 2, interval: 12, ease: 2.5, reps: 5, lapses: 1, due: 19_700 }
Object.assign(cards[0]!, studied, {
  flag: 1,
  memory: { stability: 12.5, difficulty: 5.25 },
  desiredRetention: 0.9,
})
Object.assign(cards[1]!, studied, { queue: -1 })
Object.assign(cards[2]!, studied, { queue: -2 })
Object.assign(cards[3]!, { type: 1, queue: 1, due: 1_700_050_000, reps: 1 })
Object.assign(cards[4]!, studied, {
  deckId: 20,
  originalDeckId: 11,
  originalDue: 19_650,
  due: -100_000,
  flag: 7,
})
Object.assign(cards[5]!, { flag: 4, originalPosition: 3 })

const reviewOf = (
  cardId: number,
  at: number,
  kind: AnkiReview['kind'],
  button: number,
  interval: number,
  factor = 2500,
): AnkiReview => ({
  id: at,
  cardId,
  button,
  interval,
  lastInterval: 0,
  factor,
  durationMs: 8000,
  kind,
})
const first = cards[0]!.id
const reviews: AnkiReview[] = [
  reviewOf(first, 1_700_100_000_000, 'learning', 3, -600),
  reviewOf(first, 1_700_200_000_000, 'review', 3, 12),
  reviewOf(first, 1_700_300_000_000, 'relearning', 1, -600),
  reviewOf(first, 1_700_400_000_000, 'filtered', 2, 12),
  reviewOf(first, 1_700_500_000_000, 'manual', 0, 0, 0),
  reviewOf(first, 1_700_600_000_000, 'rescheduled', 0, 14),
  reviewOf(cards[3]!.id, 1_700_700_000_000, 'learning', 1, -60),
]

export const sample: Collection = {
  settings: { fsrs: true, rolloverHour: 3, createdAt: 1_700_000_000, schedulerVersion: 2 },
  noteTypes: [
    {
      id: 1001,
      name: 'Basic',
      kind: 'normal',
      css: '.card { font-family: arial; }',
      sortField: 0,
      modified: 1_700_000_100,
      fields: [
        { ord: 0, name: 'Front', description: 'The question', plainText: false },
        { ord: 1, name: 'Back', description: '', plainText: true },
      ],
      templates: [
        { ord: 0, name: 'Card 1', front: '{{Front}}', back: '{{FrontSide}}<hr id=answer>{{Back}}' },
      ],
    },
    {
      id: 1002,
      name: 'Cloze',
      kind: 'cloze',
      css: '.cloze { font-weight: bold; }',
      sortField: 0,
      modified: 1_700_000_101,
      fields: [
        { ord: 0, name: 'Text', description: '', plainText: false },
        { ord: 1, name: 'Back Extra', description: '', plainText: false },
      ],
      templates: [
        {
          ord: 0,
          name: 'Cloze',
          front: '{{cloze:Text}}',
          back: '{{cloze:Text}}<br>{{Back Extra}}',
        },
      ],
    },
  ],
  decks: [
    {
      id: 1,
      path: ['Default'],
      description: '',
      filtered: false,
      reschedule: true,
      presetId: 1,
      newLimit: null,
      reviewLimit: null,
    },
    {
      id: 10,
      path: ['Languages'],
      description: '',
      filtered: false,
      reschedule: true,
      presetId: 2,
      newLimit: null,
      reviewLimit: null,
    },
    {
      id: 11,
      path: ['Languages', 'Verbs'],
      description: 'Irregular verbs',
      filtered: false,
      reschedule: true,
      presetId: 2,
      newLimit: 5,
      reviewLimit: 50,
    },
    {
      id: 20,
      path: ['Cram'],
      description: '',
      filtered: true,
      reschedule: false,
      presetId: null,
      newLimit: null,
      reviewLimit: null,
    },
  ],
  presets: [
    preset({ id: 1, name: 'Default' }),
    preset({
      id: 2,
      name: 'Exam',
      learnSteps: [5, 60, 1440],
      relearnSteps: [15],
      newPerDay: 10,
      reviewsPerDay: 100,
      maxInterval: 3650,
      desiredRetention: 0.85,
      fsrsParams: [
        0.2172, 1.1771, 3.2602, 16.1507, 7.0114, 0.57, 2.0966, 0.0069, 1.5261, 0.112, 1.0178, 1.849,
        0.1133, 0.3127, 2.2934, 0.2191, 3.0004, 0.7536, 0.3332, 0.1437, 0.2,
      ],
      initialEase: 2.3,
      easyMultiplier: 1.5,
      hardMultiplier: 1.1,
      lapseMultiplier: 0.5,
      intervalMultiplier: 1.2,
      minimumLapseInterval: 2,
      graduatingGood: 2,
      graduatingEasy: 5,
      buryNew: true,
      buryReviews: true,
      buryInterdayLearning: true,
      newCardOrder: 'random',
    }),
  ],
  content: { notes, cards, reviews },
  unreachable: {
    // A card whose note is gone, its id between two notes', so inside a batch's range.
    cards: [{ ...newCard(notes[2]!, 0, 99), id: 1_700_000_003_500, noteId: 1_700_000_003_400 }],
    reviews: [
      reviewOf(1_699_999_999_999, 1_700_800_000_000, 'review', 3, 30),
      reviewOf(1_700_000_003_500, 1_700_900_000_000, 'review', 3, 30),
    ],
  },
  media: [
    { name: 'a.png', data: Uint8Array.from({ length: 300 }, (_, i) => i % 251) },
    { name: 'b c.mp3', data: Uint8Array.from({ length: 50 }, (_, i) => 255 - i) },
  ],
}
