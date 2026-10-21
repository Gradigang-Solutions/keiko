import type { AnkiCard, AnkiExport, AnkiPreset, AnkiReview } from '@keiko/anki'
import {
  addDays,
  availability,
  daysBetween,
  flagColors,
  isWithinTopic,
  newPositions,
  ratings,
  replayReviews,
  mediaReferences,
  sinceCreation,
  studyDayStart,
  type CardRow,
  type EffectiveDeckSettings,
  type NoteRow,
  type NoteType,
  type ReadTables,
  type ReviewRow,
  type StudyView,
} from '@keiko/core'
import { fieldText, markdownToAnki } from '@keiko/markdown'
import { z } from 'zod'
import {
  defineCommand,
  statsRangeDays,
  statsRanges,
  type ExportService,
  type Services,
} from '../define.ts'
import { CommandError } from '../errors.ts'
import { deckPath, deckSubtree, entityId, liveTopics, noteTypeOf } from '../content/lookup.ts'
import { loadStudyView } from '../review/load.ts'
import { csvText } from './csv.ts'

const exportScope = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('all') }),
  z.object({ kind: z.literal('deck'), deckId: entityId }),
  z.object({ kind: z.literal('topic'), topicId: entityId }),
])
export type ExportScope = z.infer<typeof exportScope>

function exporter(services: Services): ExportService {
  if (!services.exports) throw new CommandError('failed', 'This device can’t export')
  return services.exports
}

/** The live cards in `scope`, with the scope's name for the file. */
async function scoped(store: ReadTables, view: StudyView, scope: ExportScope) {
  const cards = view.cards.filter((card) => !card.deleted)
  if (scope.kind === 'all') return { cards, label: 'Library' }
  if (scope.kind === 'deck') {
    const deck = view.decks.get(scope.deckId)
    if (!deck || deck.deleted) throw new CommandError('notFound', `No deck ${scope.deckId}`)
    const ids = new Set(deckSubtree([...view.decks.values()], scope.deckId).map((d) => d.id))
    return { cards: cards.filter((card) => ids.has(card.deckId)), label: deck.name }
  }
  const topic = (await liveTopics(store)).find((t) => t.id === scope.topicId)
  if (!topic) throw new CommandError('notFound', `No topic ${scope.topicId}`)
  return {
    cards: cards.filter((card) => card.tags.some((tag) => isWithinTopic(tag, topic.path))),
    label: topic.title ?? topic.path,
  }
}

/** Anki's ids are creation times (ms): each thing gets its own, unique within the export. */
function idMaker(start = 1) {
  const used = new Set<number>()
  return (at: number) => {
    let id = Math.max(start, Math.round(at))
    while (used.has(id)) id++
    used.add(id)
    return id
  }
}

/** A step (`10m`, `6h`, `2d`) in minutes, as Anki keeps them. */
const minutes = (step: string) => {
  const n = Number(step.slice(0, -1))
  return step.endsWith('d') ? n * 1440 : step.endsWith('h') ? n * 60 : n
}

function presetOf(id: number, name: string, settings: EffectiveDeckSettings): AnkiPreset {
  return {
    id,
    name,
    learnSteps: settings.learningSteps.map(minutes),
    relearnSteps: settings.relearningSteps.map(minutes),
    newPerDay: settings.newPerDay,
    reviewsPerDay: settings.maxReviewsPerDay,
    maxInterval: settings.maxInterval,
    desiredRetention: settings.desiredRetention,
    fsrsParams: [...(settings.fsrsWeights ?? [])],
    initialEase: settings.startingEase,
    easyMultiplier: settings.easyBonus,
    hardMultiplier: settings.hardMultiplier,
    lapseMultiplier: settings.lapseMultiplier,
    intervalMultiplier: settings.intervalModifier,
    minimumLapseInterval: settings.minimumLapseInterval,
    graduatingGood: settings.graduatingInterval,
    graduatingEasy: settings.easyInterval,
    buryNew: false,
    buryReviews: false,
    buryInterdayLearning: false,
    newCardOrder: 'due',
  }
}

/**
 * Everything the export needs, read once: the cards in scope, their notes and note types, and
 * the study view (decks, settings, schedules, reviews).
 */
async function gather(store: ReadTables, view: StudyView, scope: ExportScope) {
  const { cards, label } = await scoped(store, view, scope)
  const notes = new Map<string, NoteRow>()
  const types = new Map<string, NoteType>()
  for (const card of cards) {
    if (notes.has(card.noteId)) continue
    const note = await store.get('notes', card.noteId)
    if (!note || note.deleted) continue
    notes.set(note.id, note)
    if (!types.has(note.noteTypeId)) {
      const type = await noteTypeOf(store, note.noteTypeId)
      if (type) types.set(type.id, type)
    }
  }
  const live = cards.filter((card) => {
    const note = notes.get(card.noteId)
    return note !== undefined && types.has(note.noteTypeId)
  })
  return { cards: live, notes, types, label }
}

/** The library in `scope` as an Anki package's contents (export.md: the reader's model). */
async function ankiExport(
  store: ReadTables,
  view: StudyView,
  scope: ExportScope,
  history: boolean,
) {
  const { cards, notes, types, label } = await gather(store, view, scope)
  const now = view.now
  const nowSeconds = Math.floor(now / 1000)
  // Day numbers count from a day well before any due date, so they stay positive.
  const DAYS_BACK = 3650
  // The collection is made at the start of the study day DAYS_BACK before today, as Anki makes
  // one at its day's start.
  const createdAt = Math.floor(
    studyDayStart(addDays(view.today, -DAYS_BACK), view.defaults.timeZone, view.defaults.dayStart) /
      1000,
  )
  const dayNumber = (ms: number) => DAYS_BACK + daysBetween(view.today, view.dayOf(ms))
  const ids = idMaker(2)
  const typeIds = new Map([...types.values()].map((t) => [t.id, ids(t.createdAt)]))
  const deckIds = new Map<string, number>()
  const presetIds = new Map<string, number>()
  const presets: AnkiPreset[] = []
  for (const card of cards) {
    if (deckIds.has(card.deckId)) continue
    const deck = view.decks.get(card.deckId)
    deckIds.set(card.deckId, ids(deck?.createdAt ?? now))
    // One preset per set of settings the decks study with.
    const settings = view.settingsOf(card.deckId)
    const key = JSON.stringify(settings)
    if (!presetIds.has(key)) {
      const preset = view.presetOf(card.deckId)
      const id = ids(preset?.createdAt ?? now)
      presetIds.set(key, id)
      presets.push(presetOf(id, preset?.name ?? deck?.name ?? 'Default', settings))
    }
  }
  const noteIds = new Map([...notes.values()].map((note) => [note.id, ids(note.createdAt)]))
  const cardIds = new Map(cards.map((card) => [card.id, ids(card.createdAt)]))
  // Positions as Browse shows them (over the whole library, suspended cards included): a new
  // card's is its Anki due, a studied card's its original position.
  const position = newPositions(view.cards)

  const ankiCards: AnkiCard[] = cards.map((card) => {
    const note = notes.get(card.noteId)!
    const type = types.get(note.noteTypeId)!
    const state = view.states.get(card.id) ?? null
    const ord =
      type.kind === 'cloze'
        ? Math.max(0, Number(card.slot.slice(1)) - 1)
        : Math.max(
            0,
            type.templates.findIndex((t) => t.id === card.slot),
          )
    let kind = 0
    let queue = 0
    let due = position.get(card.id) ?? 0
    const { buried, interday } = availability(view, card)
    if (state && state.state !== 'new') {
      kind = { learning: 1, review: 2, relearning: 3 }[state.state]
      if (state.state === 'review') {
        queue = 2
        due = dayNumber(state.due)
      } else if (interday) {
        // A step ending on a later study day than it was answered: Anki's day learning queue.
        queue = 3
        due = dayNumber(state.due)
      } else {
        queue = 1
        due = Math.floor(state.due / 1000)
      }
    }
    if (card.suspended) queue = -1
    else if (buried) queue = -3
    return {
      id: cardIds.get(card.id)!,
      noteId: noteIds.get(card.noteId)!,
      deckId: deckIds.get(card.deckId)!,
      ord,
      type: kind,
      queue,
      due,
      interval: state?.state === 'review' ? state.interval : 0,
      ease: state && state.state !== 'new' ? (state.ease ?? 2.5) : 0,
      reps: state?.reps ?? 0,
      lapses: state?.lapses ?? 0,
      originalDue: 0,
      originalDeckId: 0,
      flag: card.flag ? flagColors.indexOf(card.flag) + 1 : 0,
      modified: nowSeconds,
      memory:
        state?.stability != null && state.difficulty != null
          ? { stability: state.stability, difficulty: state.difficulty }
          : null,
      desiredRetention: null,
      originalPosition: state && state.state !== 'new' ? (position.get(card.id) ?? null) : null,
    }
  })

  const reviews: AnkiReview[] = []
  if (history) {
    const reviewIds = idMaker(1)
    for (const card of cards) {
      const own = (view.reviewsByCard.get(card.id) ?? []).filter((r) => sinceCreation(card, r))
      const changes = (await store.where('scheduleChanges', 'cardId', card.id)).filter((c) =>
        sinceCreation(card, c),
      )
      const after = new Map<ReviewRow, number>()
      replayReviews(view.schedulerOf(card.deckId), own, changes, (review, state) =>
        after.set(
          review,
          state.state === 'review' ? state.interval : -Math.round((state.due - review.at) / 1000),
        ),
      )
      let last = 0
      for (const review of own.toSorted((a, b) =>
        a.hlc === b.hlc ? a.index - b.index : a.hlc < b.hlc ? -1 : 1,
      )) {
        const interval = after.get(review) ?? last
        const kind = view.kindOf(review)
        reviews.push({
          id: reviewIds(review.at),
          cardId: cardIds.get(card.id)!,
          button: ratings.indexOf(review.rating) + 1,
          interval,
          lastInterval: last,
          factor: 0,
          durationMs: review.durationMs,
          kind: kind === 'cram' ? 'filtered' : kind === 'new' ? 'learning' : kind,
        })
        last = interval
      }
    }
  }

  const data: Omit<AnkiExport, 'media'> = {
    settings: {
      fsrs: view.defaults.scheduler === 'fsrs',
      rolloverHour: Number(view.defaults.dayStart.slice(0, 2)),
      createdAt,
      schedulerVersion: 2,
    },
    noteTypes: [...types.values()].map((type) => ({
      id: typeIds.get(type.id)!,
      name: type.name,
      kind: type.kind,
      css: type.css,
      sortField: 0,
      modified: nowSeconds,
      fields: type.fields.map((field, ord) => ({
        ord,
        name: field.name,
        description: '',
        plainText: false,
      })),
      templates: type.templates.map((template, ord) => ({
        ord,
        name: template.name,
        front: template.front,
        back: template.back,
      })),
    })),
    decks: [...deckIds].map(([deckId, id]) => {
      const settings = view.settingsOf(deckId)
      return {
        id,
        path: deckPath(view.decks, deckId).split('::'),
        description: '',
        filtered: false,
        reschedule: false,
        presetId: presetIds.get(JSON.stringify(settings)) ?? null,
        newLimit: null,
        reviewLimit: null,
      }
    }),
    presets,
    notes: [...notes.values()].map((note) => {
      const type = types.get(note.noteTypeId)!
      return {
        id: noteIds.get(note.id)!,
        guid: note.source?.startsWith('anki:') ? note.source.slice(5) : note.id,
        noteTypeId: typeIds.get(type.id)!,
        modified: nowSeconds,
        fields: type.fields.map((field) => {
          const value = note.fields[field.id] ?? ''
          return field.format === 'markdown' ? markdownToAnki(value) : value
        }),
        tags: note.tags,
      }
    }),
    cards: ankiCards,
    reviews,
  }
  // The media the exported notes and their note types name (a template's script, a font).
  const named = new Set<string>()
  for (const type of types.values()) for (const name of mediaReferences(type, {})) named.add(name)
  for (const note of notes.values())
    for (const name of mediaReferences(null, note.fields)) named.add(name)
  const media = (await store.all('media'))
    .filter((file) => !file.deleted && named.has(file.name))
    .map((file) => ({ name: file.name, blobId: file.blobId }))
  return { data, media, label, counts: { notes: data.notes.length, cards: ankiCards.length } }
}

/** A CSV value: quoted when it holds a comma, a quote or a line break (RFC 4180). */
export const csvValue = (value: string | number) => {
  const text = String(value)
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}
export const csvRow = (values: readonly (string | number)[]) => values.map(csvValue).join(',')

/** The notes in `scope` as CSV: note type, deck, tags, then the fields as written. */
async function csvExport(store: ReadTables, view: StudyView, scope: ExportScope) {
  const { cards, notes, types, label } = await gather(store, view, scope)
  const deckOf = new Map<string, string>()
  for (const card of cards) {
    if (!deckOf.has(card.noteId)) deckOf.set(card.noteId, deckPath(view.decks, card.deckId))
  }
  const width = Math.max(1, ...[...types.values()].map((type) => type.fields.length))
  const lines = [
    csvRow([
      'Note type',
      'Deck',
      'Tags',
      ...Array.from({ length: width }, (_, i) => `Field ${i + 1}`),
    ]),
  ]
  for (const note of notes.values()) {
    const type = types.get(note.noteTypeId)!
    lines.push(
      csvRow([
        type.name,
        deckOf.get(note.id) ?? '',
        note.tags.join(' '),
        ...type.fields.map((field) => note.fields[field.id] ?? ''),
      ]),
    )
  }
  return {
    content: `${lines.join('\r\n')}\r\n`,
    label,
    counts: { notes: notes.size, cards: cards.length },
  }
}

/** A file name's date, as `2026-10-14`. */
const fileName = (label: string, today: string, extension: string) =>
  `Keiko - ${label.replaceAll(/[\\/:*?"<>|]/g, '-')} - ${today}.${extension}`

export const exportRun = defineCommand({
  id: 'export.run',
  title: 'Export',
  // Reads the synced library and writes a file on this device: nothing changes.
  schema: z.object({
    scope: exportScope,
    format: z.enum(['apkg', 'csv']),
    /** Review history in the package (Anki's revlog). */
    history: z.boolean().default(true),
  }),
  writes: false,
  ai: 'never',
  long: true,
  async execute({ scope, format, history }, ctx) {
    const view = await loadStudyView(
      ctx.store,
      ctx.settings,
      ctx.clock.now(),
      ctx.clock.timeZone,
      'all',
    )
    const service = exporter(ctx.services)
    if (format === 'csv') {
      const { content, label, counts } = await csvExport(ctx.store, view, scope)
      const file = await service.text(
        csvText(content),
        fileName(label, view.today, 'csv'),
        'text/csv',
      )
      return { ...file, ...counts }
    }
    const { data, media, label, counts } = await ankiExport(ctx.store, view, scope, history)
    const file = await service.ankiPackage(data, media, fileName(label, view.today, 'apkg'))
    return { ...file, ...counts }
  },
})

export const statsExport = defineCommand({
  id: 'stats.export',
  title: 'Export stats',
  // The review log behind Stats, one row per answer, for the range and scope Stats shows.
  schema: z.object({
    range: z.enum(statsRanges),
    scope: z.object({ deckId: entityId.optional(), topicId: entityId.optional() }).optional(),
  }),
  writes: false,
  ai: 'never',
  long: true,
  async execute({ range, scope }, ctx) {
    const view = await loadStudyView(
      ctx.store,
      ctx.settings,
      ctx.clock.now(),
      ctx.clock.timeZone,
      'all',
    )
    const days = statsRangeDays(range, view.today)
    const first = days === null ? null : addDays(view.today, -(days - 1))
    let cards: readonly CardRow[] = await ctx.store.all('cards')
    if (scope?.deckId) {
      const ids = new Set(deckSubtree([...view.decks.values()], scope.deckId).map((d) => d.id))
      cards = cards.filter((card) => ids.has(card.deckId))
    }
    if (scope?.topicId) {
      const topic = (await liveTopics(ctx.store)).find((t) => t.id === scope.topicId)
      if (!topic) throw new CommandError('notFound', `No topic ${scope.topicId}`)
      cards = cards.filter((card) => card.tags.some((tag) => isWithinTopic(tag, topic.path)))
    }
    const byId = new Map(cards.map((card) => [card.id, card]))
    const questions = new Map<string, string>()
    const questionOf = async (card: CardRow) => {
      if (!questions.has(card.noteId)) {
        const note = await ctx.store.get('notes', card.noteId)
        const type = note ? await noteTypeOf(ctx.store, note.noteTypeId) : undefined
        const field = type?.fields[0]
        const value = note && field ? fieldText(note.fields[field.id] ?? '', field.format) : ''
        questions.set(card.noteId, value.replaceAll(/\s+/g, ' ').slice(0, 200))
      }
      return questions.get(card.noteId)!
    }
    const lines = [
      csvRow(['Answered at', 'Study day', 'Deck', 'Card', 'Rating', 'Kind', 'Seconds']),
    ]
    const rows = view.reviews
      .filter((review) => byId.has(review.cardId))
      .filter((review) => first === null || view.dayOf(review.at) >= first)
      .toSorted((a, b) => a.at - b.at)
    for (const review of rows) {
      const card = byId.get(review.cardId)!
      lines.push(
        csvRow([
          new Date(review.at).toISOString(),
          view.dayOf(review.at),
          deckPath(view.decks, card.deckId),
          await questionOf(card),
          review.rating,
          view.kindOf(review),
          Math.round(review.durationMs / 1000),
        ]),
      )
    }
    const name = `Keiko - Review log - ${view.today}.csv`
    const file = await exporter(ctx.services).text(
      csvText(`${lines.join('\r\n')}\r\n`),
      name,
      'text/csv',
    )
    return { ...file, reviews: rows.length }
  },
})
