import { describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import { addDays, tableNames } from '@keiko/core'
import { CommandError } from '../src/index.ts'
import {
  createTestApp,
  createTestServer,
  reopenTestStore,
  restart,
  type TestApp,
} from '../src/testing/index.ts'
import { seed, seededApp } from './fixture.ts'

type Ids = Awaited<ReturnType<typeof seededApp>>['ids'] & { material: string; highlight: string }
interface Call {
  id: string
  params: unknown
}

const tags = fc.subarray(['biology::krebs-cycle', 'biology::cell', 'physics::optics', 'chemistry'])
const text = fc.constantFrom('Edited', 'Q', 'Another question')

const call = (id: string, params: fc.Arbitrary<unknown>) =>
  params.map((p): Call => ({ id, params: p }))

/** Undoable calls against the seeded library; some are meant to fail (name clashes, cycles…). */
function calls(ids: Ids): fc.Arbitrary<Call> {
  const deck = fc.constantFrom(...Object.values(ids.decks))
  const card = fc.constantFrom(ids.cards.krebs, ...ids.cards.acid, ...ids.cards.cloze)
  const cards = fc.subarray([ids.cards.krebs, ...ids.cards.acid, ...ids.cards.cloze], {
    minLength: 1,
  })
  const topic = fc.constantFrom(...Object.values(ids.topics))
  const note = fc.constantFrom(...Object.values(ids.notes))
  const notes = fc.subarray(Object.values(ids.notes), { minLength: 1 })
  return fc.oneof(
    call(
      'note.create',
      fc
        .record({
          deckId: deck,
          noteTypeId: fc.constantFrom('basic', 'basicReverse', 'cloze', CUSTOM),
          back: text,
          tags,
        })
        .map(({ back, ...p }) => ({
          ...p,
          fields:
            p.noteTypeId === 'cloze'
              ? { Text: '{{c1::a}} and {{c2::b}}', 'Back Extra': back }
              : { Front: 'New question', Back: back },
        })),
    ),
    call(
      'note.update',
      fc.record({
        noteId: note,
        fields: fc.record({ Text: fc.constantFrom('Edited', '{{c1::x}} {{c3::y}}') }),
      }),
    ),
    call('note.update', fc.record({ noteId: note, fields: fc.record({ Back: text }) })),
    call(
      'note.type.set',
      fc.record({
        noteIds: note.map((id) => [id]),
        noteTypeId: fc.constantFrom('basic', 'basicReverse', CUSTOM),
      }),
    ),
    call('note.tags.update', fc.record({ noteIds: notes, add: tags, remove: tags })),
    call('note.tags.update', fc.record({ noteIds: notes, set: tags })),
    call('note.delete', fc.record({ noteIds: notes })),
    call(
      'noteType.create',
      fc.constant({ name: 'Custom', from: 'basicReverse', noteTypeId: CUSTOM }),
    ),
    call('noteType.rename', fc.record({ noteTypeId: fc.constant(CUSTOM), name: text })),
    call(
      'noteType.update',
      fc.constant({ noteTypeId: CUSTOM, templates: [{ template: 'Card 2', front: '{{Front}}' }] }),
    ),
    call('noteType.field.add', fc.constant({ noteTypeId: CUSTOM, name: 'Notes' })),
    call(
      'noteType.field.rename',
      fc.constant({ noteTypeId: CUSTOM, field: 'Back', name: 'Answer' }),
    ),
    call('noteType.field.remove', fc.constant({ noteTypeId: CUSTOM, field: 'Notes' })),
    call(
      'noteType.template.add',
      fc.constant({ noteTypeId: CUSTOM, name: 'Extra', front: '{{Back}}?', back: '{{Front}}' }),
    ),
    call('noteType.template.remove', fc.constant({ noteTypeId: CUSTOM, template: 'Card 1' })),
    call('noteType.delete', fc.constant({ noteTypeId: CUSTOM })),
    call('card.move', fc.record({ cardIds: cards, deckId: deck })),
    call('card.deck.set', fc.record({ cardId: card, deckId: deck })),
    call('card.delete', fc.record({ cardIds: cards })),
    call('card.suspend', fc.record({ cardIds: cards })),
    call('card.unsuspend', fc.record({ cardIds: cards })),
    call('card.bury', fc.record({ cardIds: cards })),
    call('card.flag', fc.record({ cardIds: cards, flag: fc.constantFrom('red', 'blue', null) })),
    call('card.forget', fc.record({ cardIds: cards })),
    call(
      'card.dueDate.set',
      fc.record({
        cardIds: cards,
        day: fc.integer({ min: 0, max: 30 }).map((days) => addDays('2026-01-05', days)),
        interval: fc.option(fc.integer({ min: 1, max: 30 }), { nil: undefined }),
      }),
    ),
    call(
      'deck.create',
      fc
        .record({
          name: fc.constantFrom('Physics', 'Chemistry'),
          color: fc.constantFrom('blue', 'teal'),
          parentId: fc.option(deck, { nil: undefined }),
        })
        .map(({ parentId, ...p }) => (parentId ? { ...p, parentId } : p)),
    ),
    call('deck.rename', fc.record({ deckId: deck, name: fc.constantFrom('Renamed', 'Chemistry') })),
    call('deck.color.set', fc.record({ deckId: deck, color: fc.constantFrom('rose', 'grey') })),
    call('deck.move', fc.record({ deckId: deck, parentId: fc.option(deck, { nil: null }) })),
    call('deck.delete', fc.record({ deckId: deck, cards: fc.constant('delete') })),
    call(
      'deck.delete',
      fc.record({ deckId: deck, cards: fc.constant('moveTo'), targetDeckId: deck }),
    ),
    call(
      'deck.settings.update',
      fc.record({
        deckId: deck,
        newPerDay: fc.integer({ min: 0, max: 50 }),
        inheritFromParent: fc.boolean(),
      }),
    ),
    call('deck.settings.reset', fc.record({ deckId: deck })),
    call('preset.create', fc.constant({ name: 'Exam', newPerDay: 5, presetId: PRESET })),
    call(
      'preset.update',
      fc.record({ presetId: fc.constant(PRESET), startingEase: fc.constantFrom(2, 3) }),
    ),
    call('preset.rename', fc.record({ presetId: fc.constant(PRESET), name: text })),
    call('preset.delete', fc.constant({ presetId: PRESET })),
    call('deck.preset.set', fc.record({ deckId: deck, presetId: fc.constantFrom(PRESET, null) })),
    call(
      'topic.create',
      fc.record({ path: fc.constantFrom('physics::optics', 'biology::cell', 'art'), title: text }),
    ),
    call('topic.update', fc.record({ topicId: topic, title: text })),
    call(
      'topic.summary.update',
      fc.record({ topicId: topic, markdown: fc.constantFrom('# Notes', '') }),
    ),
    call(
      'topic.rename',
      fc.record({
        topicId: topic,
        path: fc.constantFrom('science::biology', 'chemistry::acids', 'acids'),
      }),
    ),
    call('topic.merge', fc.record({ sourceId: topic, targetId: topic })),
    call('topic.delete', fc.record({ topicId: topic, untagNotes: fc.boolean() })),
    call('topic.pin', fc.record({ topicId: topic })),
    call('topic.unpin', fc.record({ topicId: topic })),
    call(
      'topic.material.add',
      fc.record({ topicId: topic, kind: fc.constant('note'), markdown: text }),
    ),
    call(
      'topic.material.update',
      fc.record({ materialId: fc.constant(ids.material), markdown: text }),
    ),
    call(
      'topic.material.rename',
      fc.record({ materialId: fc.constant(ids.material), title: text }),
    ),
    call(
      'topic.material.move',
      fc.record({ materialId: fc.constant(ids.material), topicId: topic }),
    ),
    call('topic.material.remove', fc.record({ materialId: fc.constant(ids.material) })),
    call(
      'doc.highlight.create',
      fc.record({
        materialId: fc.constant(ids.material),
        page: fc.integer({ min: 1, max: 3 }),
        range: fc.constant({ start: 0, end: 5 }),
        text: text,
      }),
    ),
    call(
      'doc.highlight.update',
      fc.record({ highlightId: fc.constant(ids.highlight), note: text }),
    ),
    call('doc.highlight.delete', fc.record({ highlightId: fc.constant(ids.highlight) })),
    call(
      'review.grade',
      fc.record({
        sessionId: fc.uuid({ version: 7 }),
        cardId: card,
        rating: fc.constantFrom('again', 'hard', 'good', 'easy'),
        durationMs: fc.integer({ min: 0, max: 60_000 }),
        revealMs: fc.constant(500),
        reviewId: fc.uuid({ version: 7 }),
      }),
    ),
  )
}

/** A preset the sequences make and change (a fixed id, so later calls can name it). */
const PRESET = '0199c000-0000-7000-8000-000000000002'

/** A note type the sequences make and change (a fixed id, so later calls can name it). */
const CUSTOM = '0199c000-0000-7000-8000-000000000001'

/** Everything a user can see: live rows of every synced table, sorted by id. */
async function visibleState({ store }: TestApp) {
  const live = async (
    table:
      'noteTypes' | 'notes' | 'cards' | 'decks' | 'presets' | 'topics' | 'materials' | 'highlights',
  ) =>
    (await store.all(table))
      .filter((row) => !row.deleted)
      .toSorted((a, b) => (a.id < b.id ? -1 : 1))
  const sorted = async (
    table:
      'reviews' | 'scheduleChanges' | 'schedules' | 'reviewBuckets' | 'deckCounts' | 'deckBuckets',
  ) => (await store.all(table)).toSorted((a, b) => (a.id < b.id ? -1 : 1))
  // Deleted cards keep a schedule row (their history counts): only live cards' are visible.
  const liveCards = new Set((await live('cards')).map((card) => card.id))
  return {
    reviews: await sorted('reviews'),
    scheduleChanges: await sorted('scheduleChanges'),
    schedules: (await sorted('schedules')).filter((row) => liveCards.has(row.id)),
    reviewBuckets: await sorted('reviewBuckets'),
    deckCounts: await sorted('deckCounts'),
    deckBuckets: await sorted('deckBuckets'),
    noteTypes: await live('noteTypes'),
    presets: await live('presets'),
    notes: await live('notes'),
    cards: await live('cards'),
    decks: await live('decks'),
    topics: await live('topics'),
    materials: await live('materials'),
    highlights: await live('highlights'),
  }
}

/** The seeded library plus a document with one highlight. */
async function libraryApp() {
  const app = await seededApp()
  app.files.upload('blob-1', ['one', 'two', 'three'])
  const { materialId } = await app.bus.execute('topic.material.add', {
    topicId: app.ids.topics.krebs,
    kind: 'document',
    blobId: 'blob-1',
  })
  const { highlightId } = await app.bus.execute('doc.highlight.create', {
    materialId,
    page: 1,
    range: { start: 0, end: 3 },
    text: 'one',
  })
  return { ...app, ids: { ...app.ids, material: materialId, highlight: highlightId } }
}

/** Refusals by the data (a name clash, a deleted target): outcomes, not failures. */
const refusals = new Set(['failed', 'notFound'])

describe('undo', () => {
  test('any sequence of content commands leaves state unchanged on failure and is fully undone', async () => {
    const { ids } = await libraryApp()
    await fc.assert(
      fc.asyncProperty(fc.array(calls(ids), { minLength: 1, maxLength: 4 }), async (sequence) => {
        const app = await libraryApp()
        const initial = await visibleState(app)
        let succeeded = 0
        const changedOnFailure: string[] = []
        for (const { id, params } of sequence) {
          const before = await visibleState(app)
          try {
            await app.bus.execute(id as never, params as never, { confirmed: true })
            // Only runs that changed something are undo steps.
            if (app.runs.at(-1)!.tables.length > 0) succeeded++
          } catch (error) {
            if (!(error instanceof CommandError) || !refusals.has(error.code)) throw error
            const after = await visibleState(app)
            if (JSON.stringify(after) !== JSON.stringify(before)) changedOnFailure.push(id)
          }
        }
        expect(changedOnFailure).toEqual([])
        for (let i = 0; i < succeeded; i++) await app.bus.execute('app.undo')
        expect(await visibleState(app)).toEqual(initial)
      }),
      { numRuns: 150 },
    )
  })

  test('an undo while another command is committing undoes the previous step, and only that', async () => {
    const { bus, ids } = await seededApp()
    await bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })

    await Promise.all([
      bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem' }),
      bus.execute('app.undo'),
    ])
    expect(await bus.query('card.count', { query: 'is:flagged' })).toBe(0)
    expect((await bus.query('deck.get', { deckId: ids.decks.chemistry })).name).toBe('Chem')

    await bus.execute('app.undo')
    expect((await bus.query('deck.get', { deckId: ids.decks.chemistry })).name).toBe('Chemistry')
  })

  test('a step older than 10 minutes is left until it’s named, as the history lists it', async () => {
    const app = await seededApp()
    const { bus, ids } = app
    await bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem' })
    app.clock.advance(11 * 60_000)

    const left = await bus.execute('app.undo')
    expect(left).toMatchObject({ status: 'old', commandId: 'deck.rename' })
    expect((await bus.query('deck.get', { deckId: ids.decks.chemistry })).name).toBe('Chem')

    const { undo } = await bus.query('app.history.list')
    expect(undo[0]).toMatchObject({ runId: left.runId, commandId: 'deck.rename', subject: 'Chem' })
    expect(undo[0]!.rows).toContainEqual({ table: 'decks', count: 1 })
    expect(await bus.execute('app.undo', { runId: left.runId })).toMatchObject({
      status: 'undone',
    })
    expect((await bus.query('deck.get', { deckId: ids.decks.chemistry })).name).toBe('Chemistry')
  })

  test('the undo history outlives a restart', async () => {
    const app = await seededApp()
    const { ids } = app
    await app.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
    await app.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem' })
    await app.bus.execute('app.undo')

    const { bus } = await restart(app)

    await bus.execute('app.redo')
    expect((await bus.query('deck.get', { deckId: ids.decks.chemistry })).name).toBe('Chem')
    await bus.execute('app.undo')
    await bus.execute('app.undo')
    expect((await bus.query('deck.get', { deckId: ids.decks.chemistry })).name).toBe('Chemistry')
    expect(await bus.query('card.count', { query: 'is:flagged' })).toBe(0)
  })

  test("a card's step still undoes after a sync retagged its note: the card's copy of the tags isn't its own data", async () => {
    const server = createTestServer()
    const mac = createTestApp({ server, deviceId: 'mac' })
    const phone = createTestApp({ server, deviceId: 'phone' })
    const ids = await seed(mac)
    await mac.bus.execute('sync.run')
    await phone.bus.execute('sync.run')
    await mac.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
    await phone.bus.execute('note.tags.update', { noteIds: [ids.notes.krebs], add: ['chemistry'] })
    await phone.bus.execute('sync.run')
    await mac.bus.execute('sync.run')

    expect(await mac.bus.execute('app.undo')).toMatchObject({ status: 'undone' })
    expect(await mac.bus.query('card.count', { query: 'is:flagged' })).toBe(0)
    expect((await mac.store.get('cards', ids.cards.krebs))?.tags).toContain('chemistry')
  })
})

describe('rows kept in memory', () => {
  test('after any commands, previews, refusals and undos, the store reads what its database holds', async () => {
    const { ids } = await libraryApp()
    const step = fc.record({ call: calls(ids), preview: fc.boolean(), undo: fc.boolean() })
    await fc.assert(
      fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 6 }), async (steps) => {
        const app = await libraryApp()
        // Kept from the start, so each step's writes (and rollbacks) update them.
        for (const table of tableNames) await app.store.all(table)
        for (const {
          call: { id, params },
          preview,
          undo,
        } of steps) {
          try {
            if (preview) await app.bus.preview(id as never, params as never)
            else await app.bus.execute(id as never, params as never, { confirmed: true })
            if (undo) await app.bus.execute('app.undo')
          } catch (error) {
            if (!(error instanceof CommandError)) throw error
            if (!refusals.has(error.code) && error.code !== 'unavailable') throw error
          }
        }
        // A connection of its own keeps nothing yet: it reads the database.
        const database = reopenTestStore(app.store)
        for (const table of tableNames) {
          const held = await database.all(table)
          const byId = await app.store.getMany(
            table,
            held.map((row) => row.id),
          )
          expect({ table, rows: byId }).toEqual({ table, rows: held })
          expect({ table, rows: await app.store.all(table) }).toEqual({ table, rows: held })
        }
      }),
      { numRuns: 100 },
    )
  })
})
