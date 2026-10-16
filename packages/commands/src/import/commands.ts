import type { AnkiCard, AnkiNoteType, AnkiPackage, AnkiReview, AnkiSettings } from '@keiko/anki'
import {
  addDays,
  DAY_MS,
  deckColors,
  nextStudyDayStart,
  studyDay,
  studyDayStart,
  utcOffsetAt,
  type CardRow,
  type CardState,
  type ImportCreated,
  type ImportDrift,
  type ImportRow,
  type ImportTotals,
  type NoteRow,
  type ReviewData,
  type Row,
  type ScheduleChange,
} from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type AnkiService, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import {
  allNoteTypes,
  cardsOfNote,
  entityId,
  liveDecks,
  newId,
  topicAt,
} from '../content/lookup.ts'
import { settingsChanges } from '../content/decks.ts'
import { keepMedia } from '../content/media.ts'
import { deleteTopic, ensureTopics } from '../content/topics.ts'
import { markDeleted } from '../content/writes.ts'
import {
  ankiDueOf,
  decksToCreate,
  fieldsOf,
  flagOf,
  homeDeckOf,
  ids,
  noteTypeOf,
  presetSettingsOf,
  ratingOf,
  slotOf,
  topicOf,
} from './mapping.ts'

/** Notes an abort removes per call: the driver calls again until none are left. */
export const ABORT_BATCH = 200

const noTotals: ImportTotals = { notes: 0, cards: 0, reviews: 0, media: 0 }
const noneCreated = (): ImportCreated => ({ noteTypes: [], decks: [], presets: [], topics: [] })
const noDrift = (): ImportDrift => ({ compared: 0, withinDay: 0, close: 0, furthest: [] })

/** How many cards furthest off an import keeps for its drift report. */
const DRIFT_FURTHEST = 10

const addTotals = (a: ImportTotals, b: ImportTotals): ImportTotals => ({
  notes: a.notes + b.notes,
  cards: a.cards + b.cards,
  reviews: a.reviews + b.reviews,
  media: a.media + b.media,
})

const addCreated = (a: ImportCreated, b: ImportCreated): ImportCreated => ({
  noteTypes: [...new Set([...a.noteTypes, ...b.noteTypes])],
  decks: [...new Set([...a.decks, ...b.decks])],
  presets: [...new Set([...a.presets, ...b.presets])],
  topics: [...new Set([...a.topics, ...b.topics])],
})

/** How far off a card is for the report: a share of its interval (days, for one without). */
const offBy = ({ days, interval }: ImportDrift['furthest'][number]) =>
  interval ? days / interval : days

/** The furthest off first, relative to their interval. */
const furthestFirst = (cards: ImportDrift['furthest']) =>
  cards
    .toSorted((x, y) => offBy(y) - offBy(x) || (x.cardId < y.cardId ? -1 : 1))
    .slice(0, DRIFT_FURTHEST)

function addDrift(a: ImportDrift, b: ImportDrift): ImportDrift {
  return {
    compared: a.compared + b.compared,
    withinDay: a.withinDay + b.withinDay,
    close: (a.close ?? 0) + (b.close ?? 0),
    furthest: furthestFirst([...a.furthest, ...b.furthest]),
  }
}

/**
 * Records a media or notes step done: what it covered, what it brought and created, and its
 * cards' drift. Media steps go by file index; notes steps by source note id (`from` null: the
 * first). A step already counted (repeated) changes nothing.
 */
async function stepDone(
  ctx: CommandContext,
  importId: string,
  step: {
    kind: 'media' | 'notes'
    from: number | null
    /** Where the next step starts; null when this kind is done. */
    next: number | null
    done: ImportTotals
    created: ImportCreated
    drift: ImportDrift
    /** Media steps: files kept under a name of their own (source name → name). */
    renamed: Record<string, string>
  },
) {
  const row = await requireImport(ctx, importId)
  const key = `${step.kind}:${step.from ?? 'first'}`
  if (row.steps.includes(key)) return
  await ctx.store.put('imports', {
    ...row,
    steps: [...row.steps, key],
    next:
      step.kind === 'media'
        ? { ...row.next, media: step.next }
        : step.next === null
          ? { ...row.next, notesDone: true }
          : { ...row.next, notes: step.next },
    done: addTotals(row.done, step.done),
    created: addCreated(row.created, step.created),
    drift: addDrift(row.drift, step.drift),
    renamed: { ...row.renamed, ...step.renamed },
  })
}

function ankiOf(ctx: CommandContext): AnkiService {
  const anki = ctx.services.anki
  if (!anki)
    throw new CommandError('unavailable', 'Importing Anki packages needs the import service')
  return anki
}

async function requireImport(ctx: CommandContext, importId: string): Promise<ImportRow> {
  const row = await ctx.store.get('imports', importId)
  if (!row) throw new CommandError('notFound', `No import ${importId}`)
  return row
}

/** What a step's caller needs to go on: how far the import is, where it resumes. */
function progressOf(row: ImportRow) {
  const { id: importId, status, totals, done, next, drift } = row
  return { importId, status, totals, done, next, drift }
}

/** `name`, or `name (Anki)`, `name (Anki 2)`… when another has it. */
function freeName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map((t) => t.toLowerCase()))
  if (!used.has(name.toLowerCase())) return name
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? `${name} (Anki)` : `${name} (Anki ${n})`
    if (!used.has(candidate.toLowerCase())) return candidate
  }
}

const importStep = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('setup'),
    /** The uploaded package. */
    blobId: entityId,
    /** Its file name, to show. */
    name: z.string().max(500).optional(),
    /** Source decks to import (Anki deck ids); every deck with cards when absent. */
    sourceDecks: z.array(z.number().int()).optional(),
  }),
  /** Media files `from` on (by their place in the package), `count` of them. */
  z.object({
    kind: z.literal('media'),
    from: z.number().int().min(0),
    count: z.number().int().min(1).max(1000),
  }),
  /** Up to `limit` notes after source note `after` (null: from the first). */
  z.object({
    kind: z.literal('notes'),
    after: z.number().int().nullable(),
    limit: z.number().int().min(1).max(1000),
  }),
  z.object({ kind: z.literal('finish') }),
])

export const importRun = defineCommand({
  id: 'import.run',
  title: 'Import',
  schema: z.object({
    /** Chosen by the caller: every step of one import names it. */
    importId: newId,
    step: importStep,
  }),
  // One step per run: an import is many runs, each self-contained. A finished import isn't
  // undone; an unfinished one is aborted.
  writes: true,
  undo: false,
  ai: 'never',
  long: true,
  async execute({ importId, step }, ctx) {
    if (step.kind === 'setup') return setUp(ctx, importId, step)
    const row = await requireImport(ctx, importId)
    if (row.status === 'aborted') throw new CommandError('failed', 'This import was aborted')
    // A step repeated after the import finished (a retry, another device) changes nothing.
    if (row.status === 'finished') return progressOf(row)
    const anki = ankiOf(ctx)
    const pkg = await anki.open(row.blobId)
    if (step.kind === 'media') await importMedia(ctx, row, pkg, anki, step.from, step.count)
    if (step.kind === 'notes') await importNotes(ctx, row, pkg, step.after, step.limit)
    if (step.kind === 'finish') {
      if (row.next.media !== null || !row.next.notesDone) {
        throw new CommandError('failed', 'The import has steps left to run')
      }
      await ctx.store.put('imports', {
        ...(await requireImport(ctx, importId)),
        status: 'finished',
        endedAt: ctx.clock.now(),
      })
      await anki.release(row.blobId)
    }
    return progressOf(await requireImport(ctx, importId))
  },
})

async function setUp(
  ctx: CommandContext,
  importId: string,
  {
    blobId,
    name,
    sourceDecks,
  }: { blobId: string; name?: string | undefined; sourceDecks?: number[] | undefined },
) {
  const existing = await ctx.store.get('imports', importId)
  if (existing) {
    if (existing.blobId !== blobId) {
      throw new CommandError('failed', `Import ${importId} is of another file`)
    }
    return progressOf(existing)
  }
  const unfinished = await unfinishedImport(ctx)
  if (unfinished) {
    throw new CommandError(
      'failed',
      `Finish or abort the import of ${unfinished.name ? `"${unfinished.name}"` : 'another file'} first`,
      [],
      { importId: unfinished.id },
    )
  }
  const pkg = await ankiOf(ctx).open(blobId)
  const perDeck = await pkg.deckCardCounts()
  // The decks named that the package has (filtered ones bring no cards), or every one with cards.
  const decksHere = pkg.decks.filter((deck) => !deck.filtered)
  const chosen = new Set(
    sourceDecks
      ? decksHere.filter((deck) => sourceDecks.includes(deck.id)).map((deck) => deck.id)
      : decksHere.filter((deck) => (perDeck.get(deck.id) ?? 0) > 0).map((deck) => deck.id),
  )
  const created = noneCreated()
  const now = ctx.clock.now()

  // Note types: by their Anki id, so a re-import finds them; a name in use gets "(Anki)".
  const names = (await allNoteTypes(ctx.store)).map((type) => ({ id: type.id, name: type.name }))
  for (const type of pkg.noteTypes) {
    const id = ids.noteType(type.id)
    const row = await ctx.store.get('noteTypes', id)
    if (row && !row.deleted) continue
    const others = names.filter((n) => n.id !== id).map((n) => n.name)
    const noteType = noteTypeOf(type, freeName(type.name, others), type.modified * 1000)
    await ctx.store.put('noteTypes', { id, deleted: false, ...noteType })
    names.push({ id, name: noteType.name })
    created.noteTypes.push(id)
  }

  // Decks (the chosen ones and their parents) and the presets they use. Decks merge by name with
  // ones that exist, which keep their settings; only decks made here take Anki's.
  const decks = decksToCreate(pkg.decks, chosen)
  const presetIds = new Map<number, string>()
  for (const ankiPresetId of new Set(decks.flatMap((deck) => deck.presetId ?? []))) {
    const preset = pkg.presets.find((p) => p.id === ankiPresetId)
    if (!preset) continue
    presetIds.set(ankiPresetId, await presetFor(ctx, preset, pkg.settings, created))
  }
  const deckIds: Record<string, string> = {}
  const byPath = new Map<string, string>()
  for (const deck of decks) {
    const path = deck.path.join('\u001f')
    const parentId = byPath.get(deck.path.slice(0, -1).join('\u001f'))
    const id = ids.deck(deck.id)
    const before = await ctx.store.get('decks', id)
    const deckName = deck.path.at(-1)!.trim().slice(0, 100) || 'Untitled'
    const color = deckColors[Number.parseInt(id.slice(0, 8), 16) % deckColors.length]!
    const { deckId } = (await ctx.execute('deck.create', {
      name: deckName,
      deckId: id,
      ...(parentId ? { parentId } : { color }),
    })) as { deckId: string }
    byPath.set(path, deckId)
    deckIds[String(deck.id)] = deckId
    if (deckId !== id || (before && !before.deleted)) continue
    created.decks.push(deckId)
    const presetId = deck.presetId === null ? undefined : presetIds.get(deck.presetId)
    if (presetId) await ctx.execute('deck.preset.set', { deckId, presetId })
    if (deck.newLimit !== null || deck.reviewLimit !== null) {
      await ctx.execute('deck.settings.update', {
        deckId,
        ...(deck.newLimit === null ? {} : { newPerDay: Math.min(deck.newLimit, 9999) }),
        ...(deck.reviewLimit === null
          ? {}
          : { maxReviewsPerDay: Math.min(deck.reviewLimit, 99999) }),
      })
    }
  }

  const counts = await pkg.counts()
  await ctx.store.put('imports', {
    id: importId,
    blobId,
    name: name ?? '',
    generation: pkg.generation,
    sourceDecks: [...chosen].toSorted((a, b) => a - b),
    decks: deckIds,
    status: 'running',
    // Its new cards sort by it, then their source position.
    startedHlc: ctx.clock.hlc,
    totals: { ...counts, media: pkg.media.length },
    done: noTotals,
    steps: [],
    next: { media: 0, notes: null, notesDone: false },
    created,
    drift: noDrift(),
    renamed: {},
    startedAt: now,
    endedAt: null,
  })
  return progressOf(await requireImport(ctx, importId))
}

/**
 * An import still under way: running, or aborted with what it brought not all removed. One at a
 * time, so a new import never builds on what an abort is about to take back.
 */
async function unfinishedImport(ctx: CommandContext): Promise<ImportRow | undefined> {
  for (const row of await ctx.store.all('imports')) {
    if (row.status === 'running') return row
    if (row.status !== 'aborted') continue
    const left = [
      ...(await ctx.store.where('notes', 'importId', row.id)),
      ...(await ctx.store.where('media', 'importId', row.id)),
    ].some((entry) => !entry.deleted)
    const history =
      (await ctx.store.where('reviews', 'importId', row.id)).length > 0 ||
      (await ctx.store.where('scheduleChanges', 'importId', row.id)).length > 0
    if (left || history) return row
  }
  return undefined
}

/**
 * The preset for an Anki one: made under its derived id; the same settings under the same name
 * reuse that preset, other settings take a free name ("Name (Anki)").
 */
async function presetFor(
  ctx: CommandContext,
  preset: AnkiPackage['presets'][number],
  settings: AnkiSettings,
  created: ImportCreated,
): Promise<string> {
  const id = ids.preset(preset.id)
  const row = await ctx.store.get('presets', id)
  if (row && !row.deleted) return id
  const wanted = presetSettingsOf(preset, settings)
  const live = (await ctx.store.all('presets')).filter((p) => !p.deleted)
  const same = live.find((p) => p.name.toLowerCase() === preset.name.toLowerCase())
  if (same && !settingsChanges(same.settings, wanted)) return same.id
  const name = freeName(
    preset.name,
    live.map((p) => p.name),
  )
  await ctx.execute('preset.create', { ...wanted, name, presetId: id })
  created.presets.push(id)
  return id
}

/** About how many bytes of media an import stores in one write. */
const MEDIA_BATCH_BYTES = 8 * 1024 * 1024

async function importMedia(
  ctx: CommandContext,
  row: ImportRow,
  pkg: AnkiPackage,
  anki: AnkiService,
  from: number,
  count: number,
) {
  const files = pkg.media.slice(from, from + count)
  let added = 0
  const renamed: Record<string, string> = {}
  // The next file is read from the package while this one is stored.
  const readAhead = (i: number) => {
    const read = files[i]?.read()
    // Awaited in its turn; one left unread when a store fails isn't an unhandled rejection.
    read?.catch(() => {})
    return read
  }
  let reading = readAhead(0)
  for (let i = 0; i < files.length;) {
    // A few megabytes of files stored at once: one write (one flush) for them all.
    const batch: { name: string; bytes: Uint8Array }[] = []
    let size = 0
    while (i < files.length && size < MEDIA_BATCH_BYTES) {
      const bytes = await reading!
      batch.push({ name: files[i]!.name, bytes })
      size += bytes.length
      reading = readAhead(++i)
    }
    const blobIds = await anki.storeMedia(batch.map(({ bytes }) => bytes))
    for (const [k, { name, bytes }] of batch.entries()) {
      const kept = await keepMedia(ctx, name, { blobId: blobIds[k]!, size: bytes.length }, row.id)
      if (kept.added) added++
      if (kept.name !== name) renamed[name] = kept.name
    }
  }
  const end = from + files.length
  await stepDone(ctx, row.id, {
    kind: 'media',
    from,
    next: end < pkg.media.length ? end : null,
    done: { ...noTotals, media: added },
    created: noneCreated(),
    drift: noDrift(),
    renamed,
  })
}

/** References to renamed media in a field (`src="…"`, `[sound:…]`), rewritten to the new names. */
function rewriteMedia(value: string, renamed: ReadonlyMap<string, string>): string {
  if (renamed.size === 0) return value
  return value
    .replace(
      /(src\s*=\s*["'])([^"']+)(["'])/gi,
      (all, open: string, name: string, close: string) =>
        renamed.has(name) ? `${open}${renamed.get(name)}${close}` : all,
    )
    .replace(/\[sound:([^\]]+)\]/g, (all, name: string) =>
      renamed.has(name) ? `[sound:${renamed.get(name)}]` : all,
    )
}

function groupBy<T>(items: readonly T[], key: (item: T) => number): Map<number, T[]> {
  const groups = new Map<number, T[]>()
  for (const item of items) {
    const list = groups.get(key(item))
    if (list) list.push(item)
    else groups.set(key(item), [item])
  }
  return groups
}

/**
 * The rows a notes step brings, written together at its end (one write per table, not one per
 * row). Reviews and schedule changes go before the cards they belong to, so a new card's schedule
 * is computed once, from its whole history.
 */
function rowBuffer(ctx: CommandContext) {
  const notes: NoteRow[] = []
  const cards: CardRow[] = []
  const reviews: Row<'reviews'>[] = []
  const changes: Row<'scheduleChanges'>[] = []
  return {
    note: (note: NoteRow) => notes.push(note),
    card: (card: CardRow) => cards.push(card),
    review: ({ reviewId, ...review }: ReviewData, cardId: string) =>
      reviews.push({
        id: reviewId,
        cardId,
        hlc: ctx.clock.hlc,
        index: ctx.clock.order(),
        ...review,
      }),
    change: ({ changeId, ...change }: ScheduleChange, cardId: string) =>
      changes.push({
        id: changeId,
        cardId,
        hlc: ctx.clock.hlc,
        index: ctx.clock.order(),
        ...change,
      }),
    async flush() {
      await ctx.store.putMany('notes', notes)
      await ctx.store.putMany('reviews', reviews)
      await ctx.store.putMany('scheduleChanges', changes)
      await ctx.store.putMany('cards', cards)
    },
  }
}
type Rows = ReturnType<typeof rowBuffer>

async function importNotes(
  ctx: CommandContext,
  row: ImportRow,
  pkg: AnkiPackage,
  after: number | null,
  limit: number,
) {
  const batch = await pkg.batch(after, limit)
  const types = new Map(pkg.noteTypes.map((type) => [type.id, type]))
  const cardsByNote = groupBy(batch.cards, (card) => card.noteId)
  const logByCard = groupBy(batch.reviews, (review) => review.cardId)
  const renamed = new Map(Object.entries(row.renamed))
  // Only the decks chosen bring cards: their parents are made, but bring none of their own.
  const chosen = new Set(row.sourceDecks)
  const time = {
    zone: ctx.clock.timeZone,
    dayStart: await ctx.settings.get('general.dayStart'),
    now: ctx.clock.now(),
  }
  const done = { ...noTotals }
  const created = noneCreated()
  const drift = noDrift()
  const rows = rowBuffer(ctx)
  /** Cards with a due date in the source, compared once their schedules are projected. */
  const compared: { cardId: string; ankiDue: number; interval: number }[] = []
  const here = await alreadyHere(ctx, batch, types, cardsByNote, logByCard)

  for (const note of batch.notes) {
    const type = types.get(note.noteTypeId)
    // A card counts when its deck was chosen and made (a card whose deck is gone has none).
    const cards = (cardsByNote.get(note.id) ?? []).filter(
      (card) => chosen.has(homeDeckOf(card)) && row.decks[homeDeckOf(card)] !== undefined,
    )
    if (!type || cards.length === 0) continue
    const noteId = ids.note(note.guid)
    const noteTypeId = ids.noteType(type.id)
    const existing = here.notes.get(noteId)
    // A note already here (imported before, or by another device) keeps its content; only
    // what's missing (cards, history) is added.
    if (existing && !existing.deleted && existing.noteTypeId !== noteTypeId) continue
    if (!existing || existing.deleted) {
      const tags = await topicsOf(ctx, note.tags, created)
      const fields = fieldsOf(
        type,
        note.fields.map((value) => rewriteMedia(value, renamed)),
      )
      const snapshot = {
        noteTypeId,
        fields,
        tags,
        source: `anki:${note.guid}`,
        createdAt: existing?.createdAt ?? note.id,
        importId: row.id,
      }
      // Deleted since an earlier import: restored, so the history its cards kept counts again
      // (made anew, they'd start new and the history already here would be skipped).
      rows.note({ id: noteId, deleted: false, ...snapshot })
      here.notes.set(noteId, { id: noteId, deleted: false, ...snapshot })
      done.notes++
    }
    for (const card of cards) {
      const cardId = `${noteId}.${slotOf(type, card.ord)}`
      const cardRow = here.cards.get(cardId)
      if (!cardRow || !cardRow.live) {
        rows.card(
          await cardOf(
            ctx,
            row,
            card,
            { noteId, cardId, tags: here.notes.get(noteId)?.tags ?? [] },
            type,
            time,
          ),
        )
        here.cards.set(cardId, { live: true })
        done.cards++
      }
      done.reviews += await importHistory(
        rows,
        here,
        row.id,
        card,
        cardId,
        logByCard.get(card.id) ?? [],
        { ...time, settings: pkg.settings },
      )
      const ankiDue = ankiDueOf(card, pkg.settings)
      if (ankiDue !== null) compared.push({ cardId, ankiDue, interval: card.interval })
    }
  }
  await rows.flush()
  for (const { cardId, ankiDue, interval } of compared) {
    const state = (await ctx.store.get('schedules', cardId))?.state
    if (!state) continue
    const days = Math.round((Math.abs(state.due - ankiDue) / DAY_MS) * 10) / 10
    drift.compared++
    if (days <= 1) drift.withinDay++
    if (days <= Math.max(1, interval / 10)) drift.close = (drift.close ?? 0) + 1
    drift.furthest.push({ cardId, days, interval: Math.max(1, interval) })
  }
  drift.furthest = furthestFirst(drift.furthest)
  await stepDone(ctx, row.id, {
    kind: 'notes',
    from: after,
    next: batch.notes.length < limit ? null : batch.notes.at(-1)!.id,
    done,
    created,
    drift,
    renamed: {},
  })
}

/**
 * What a notes step's notes, cards and history are here already, read in one go per kind (a few
 * reads, not one per row); the step adds what it brings as it goes.
 */
async function alreadyHere(
  ctx: CommandContext,
  batch: Awaited<ReturnType<AnkiPackage['batch']>>,
  types: ReadonlyMap<number, AnkiNoteType>,
  cardsByNote: ReadonlyMap<number, AnkiCard[]>,
  logByCard: ReadonlyMap<number, AnkiReview[]>,
) {
  const noteIds: string[] = []
  const cardIds: string[] = []
  const reviewIds: string[] = []
  const changeIds: string[] = []
  for (const note of batch.notes) {
    const type = types.get(note.noteTypeId)
    if (!type) continue
    const noteId = ids.note(note.guid)
    noteIds.push(noteId)
    for (const card of cardsByNote.get(note.id) ?? []) {
      cardIds.push(`${noteId}.${slotOf(type, card.ord)}`)
      for (const entry of logByCard.get(card.id) ?? []) {
        reviewIds.push(ids.review(card.id, entry.id))
        changeIds.push(ids.change(card.id, entry.id))
      }
    }
  }
  const found = async <T extends 'notes' | 'cards' | 'reviews' | 'scheduleChanges'>(
    table: T,
    keys: readonly string[],
  ) => (await ctx.store.getMany(table, keys)).map((row, i) => [keys[i]!, row] as const)
  return {
    notes: new Map(
      (await found('notes', noteIds)).flatMap(([id, note]) => (note ? [[id, note]] : [])),
    ),
    /** Cards here, live or deleted (a deleted one comes back restored). */
    cards: new Map(
      (await found('cards', cardIds)).flatMap(([id, card]) =>
        card ? [[id, { live: !card.deleted }]] : [],
      ),
    ),
    reviews: present(await found('reviews', reviewIds)),
    changes: present(await found('scheduleChanges', changeIds)),
  }
}
type Here = Awaited<ReturnType<typeof alreadyHere>>

/** The ids of the rows found. */
const present = (entries: readonly (readonly [string, unknown])[]) =>
  new Set(entries.flatMap(([id, row]) => (row ? [id] : [])))

/** A note's tags as topics (made when missing); a tag a topic path can't hold keeps its title. */
async function topicsOf(
  ctx: CommandContext,
  tags: readonly string[],
  created: ImportCreated,
): Promise<string[]> {
  const topics = tags.flatMap((tag) => topicOf(tag) ?? [])
  const paths = [...new Set(topics.map((topic) => topic.path))].toSorted()
  const made = await ensureTopics(ctx, paths)
  created.topics.push(...made)
  for (const { path, title } of topics) {
    if (!title) continue
    const topic = await topicAt(ctx.store, path)
    if (topic && made.includes(topic.id) && topic.title === null) {
      await ctx.execute('topic.update', { topicId: topic.id, title })
    }
  }
  return paths
}

type Time = { zone: string; dayStart: string; now: number }

/**
 * The card an Anki card becomes. A card deleted since an earlier import comes back with its
 * creation, history and order; a new one keeps its place among new cards, wherever it sat (a
 * filtered deck's: its own).
 */
async function cardOf(
  ctx: CommandContext,
  row: ImportRow,
  card: AnkiCard,
  { noteId, cardId, tags }: { noteId: string; cardId: string; tags: string[] },
  type: AnkiNoteType,
  time: Time,
): Promise<CardRow> {
  const buried = card.queue === -2 || card.queue === -3
  const snapshot = {
    noteId,
    deckId: row.decks[homeDeckOf(card)]!,
    slot: slotOf(type, card.ord),
    flag: flagOf(card.flag),
    suspended: card.queue === -1,
    buriedUntil: buried ? nextStudyDayStart(time.now, time.zone, time.dayStart) : null,
    createdAt: card.id,
  }
  const before = await ctx.store.get('cards', cardId)
  if (before) return { ...before, ...snapshot, deleted: false, tags }
  const newPosition = card.originalDeckId ? card.originalDue : card.due
  return {
    id: cardId,
    deleted: false,
    ...(card.type === 0
      ? { order: { hlc: row.startedHlc, position: Math.max(0, newPosition) } }
      : {}),
    createdHlc: ctx.clock.hlc,
    createdPosition: ctx.clock.order(),
    tags,
    ...snapshot,
  }
}

/**
 * A card's log as Keiko history, in time order (import.md §3): answers are reviews (cramming
 * doesn't reschedule), manual entries forgets or due dates, Anki's own reschedules are dropped.
 * Entries already here are skipped. Returns how many were added.
 */
async function importHistory(
  rows: Rows,
  here: Here,
  importId: string,
  card: AnkiCard,
  cardId: string,
  log: readonly AnkiReview[],
  time: Time & { settings: AnkiSettings },
): Promise<number> {
  let added = 0
  let state: CardState = 'new'
  // The card's own due date is the date its last change set, when nothing came after.
  const lastAnswer = log.findLastIndex((entry) => ratingOf(entry) && entry.kind !== 'filtered')
  const lastManual = log.findLastIndex((entry) => entry.kind === 'manual')
  for (const [index, entry] of log.entries()) {
    if (entry.kind === 'rescheduled') continue
    if (entry.kind === 'manual') {
      const changeId = ids.change(card.id, entry.id)
      const forget = entry.interval <= 0
      state = forget ? 'new' : 'review'
      if (here.changes.has(changeId)) continue
      const change: ScheduleChange = forget
        ? { changeId, kind: 'forget', at: entry.id, importId }
        : {
            changeId,
            kind: 'due',
            at: entry.id,
            due:
              (index === lastManual && index > lastAnswer
                ? ankiDueOf(card, time.settings)
                : null) ??
              studyDayStart(
                addDays(studyDay(entry.id, time.zone, time.dayStart), entry.interval),
                time.zone,
                time.dayStart,
              ),
            days: entry.interval,
            interval: entry.interval,
            importId,
          }
      rows.change(change, cardId)
      here.changes.add(changeId)
      added++
      continue
    }
    const rating = ratingOf(entry)
    if (!rating) continue
    const cramming = entry.kind === 'filtered'
    const previousState: CardState = cramming
      ? state
      : entry.kind === 'learning'
        ? state === 'new'
          ? 'new'
          : 'learning'
        : entry.kind === 'review'
          ? 'review'
          : 'relearning'
    const reviewId = ids.review(card.id, entry.id)
    if (!here.reviews.has(reviewId)) {
      const day = studyDay(entry.id, time.zone, time.dayStart)
      const review: ReviewData = {
        reviewId,
        sessionId: ids.session(day),
        rating,
        at: entry.id,
        durationMs: Math.max(0, Math.round(entry.durationMs)),
        revealMs: 0,
        // Seconds into the study day: imported reviews of a day keep their order.
        position: 1 + Math.floor((entry.id - studyDayStart(day, time.zone, time.dayStart)) / 1000),
        panelsOpened: [],
        previousState,
        utcOffset: utcOffsetAt(entry.id, time.zone),
        scheduled: !cramming,
        importId,
      }
      rows.review(review, cardId)
      here.reviews.add(reviewId)
      added++
    }
    if (!cramming) {
      state =
        entry.interval > 0
          ? 'review'
          : previousState === 'review' || previousState === 'relearning'
            ? 'relearning'
            : 'learning'
    }
  }
  return added
}

export const importAbort = defineCommand({
  id: 'import.abort',
  title: 'Abort import',
  schema: z.object({ importId: entityId }),
  // Removes what an unfinished import brought, a portion per call (the driver repeats it until
  // nothing is left); then what it created that nothing else uses.
  writes: true,
  undo: false,
  confirm: true,
  ai: 'never',
  long: true,
  async execute({ importId }, ctx) {
    const row = await requireImport(ctx, importId)
    if (row.status === 'finished') {
      throw new CommandError(
        'failed',
        'A finished import can’t be aborted: its notes are yours now',
      )
    }
    if (row.status === 'running') {
      await ctx.store.put('imports', { ...row, status: 'aborted', endedAt: ctx.clock.now() })
      await ctx.services.anki?.release(row.blobId)
    }
    const notes = (await ctx.store.where('notes', 'importId', importId))
      .filter((note) => !note.deleted)
      .slice(0, ABORT_BATCH)
    for (const note of notes) {
      for (const card of await cardsOfNote(ctx.store, note.id)) {
        await removeHistory(ctx, importId, card.id)
        await markDeleted(ctx.store, 'cards', card)
      }
      await markDeleted(ctx.store, 'notes', note)
    }
    if (notes.length === ABORT_BATCH) return { remaining: true }
    // History it added to cards it didn't make (a re-import of notes already here).
    const cards = new Set(
      [
        ...(await ctx.store.where('reviews', 'importId', importId)),
        ...(await ctx.store.where('scheduleChanges', 'importId', importId)),
      ].map((entry) => entry.cardId),
    )
    for (const cardId of [...cards].slice(0, ABORT_BATCH))
      await removeHistory(ctx, importId, cardId)
    if (cards.size > ABORT_BATCH) return { remaining: true }
    await removeUnused(ctx, row)
    return { remaining: false }
  },
})

async function removeHistory(ctx: CommandContext, importId: string, cardId: string) {
  const reviews = (await ctx.store.where('reviews', 'cardId', cardId)).filter(
    (review) => review.importId === importId,
  )
  const changes = (await ctx.store.where('scheduleChanges', 'cardId', cardId)).filter(
    (change) => change.importId === importId,
  )
  for (const review of reviews) await ctx.store.delete('reviews', review.id)
  for (const change of changes) await ctx.store.delete('scheduleChanges', change.id)
}

/** What an aborted import created and nothing else uses any more: decks, presets, types, topics. */
async function removeUnused(ctx: CommandContext, row: ImportRow) {
  const cards = (await ctx.store.all('cards')).filter((card) => !card.deleted)
  const notes = (await ctx.store.all('notes')).filter((note) => !note.deleted)
  // Deepest decks first, so a parent is empty of children when its turn comes.
  const decks = await liveDecks(ctx.store)
  const depth = (id: string): number => {
    const parent = decks.find((deck) => deck.id === id)?.parentId
    return parent ? 1 + depth(parent) : 0
  }
  for (const id of row.created.decks.toSorted((a, b) => depth(b) - depth(a))) {
    const deck = await ctx.store.get('decks', id)
    if (!deck || deck.deleted) continue
    const children = (await ctx.store.where('decks', 'parentId', id)).some((d) => !d.deleted)
    if (children || cards.some((card) => card.deckId === id)) continue
    await markDeleted(ctx.store, 'decks', deck)
  }
  const usedPresets = new Set((await liveDecks(ctx.store)).map((deck) => deck.presetId))
  for (const id of row.created.presets) {
    const preset = await ctx.store.get('presets', id)
    if (!preset || preset.deleted || usedPresets.has(id)) continue
    await markDeleted(ctx.store, 'presets', preset)
  }
  for (const id of row.created.noteTypes) {
    const type = await ctx.store.get('noteTypes', id)
    if (!type || type.deleted || notes.some((note) => note.noteTypeId === id)) continue
    await markDeleted(ctx.store, 'noteTypes', type)
  }
  // Topics deepest first: one no note is tagged with (at or under it), with no subtopic or material.
  const topics = (
    await Promise.all(row.created.topics.map((id) => ctx.store.get('topics', id)))
  ).flatMap((topic) => (topic && !topic.deleted ? [topic] : []))
  const materials = (await ctx.store.all('materials')).filter((m) => !m.deleted)
  for (const topic of topics.toSorted((a, b) => b.path.length - a.path.length)) {
    const within = (tag: string) => tag === topic.path || tag.startsWith(`${topic.path}::`)
    const live = await topicAt(ctx.store, topic.path)
    const children = (await ctx.store.all('topics')).some(
      (other) => !other.deleted && other.path.startsWith(`${topic.path}::`),
    )
    if (!live || children || materials.some((m) => m.topicId === topic.id)) continue
    if (notes.some((note) => note.tags.some(within))) continue
    await deleteTopic(ctx, live)
  }
  for (const media of await ctx.store.where('media', 'importId', row.id)) {
    if (!media.deleted) await markDeleted(ctx.store, 'media', media)
  }
}
