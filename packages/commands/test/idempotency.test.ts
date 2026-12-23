import { describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import { CommandError } from '../src/index.ts'
import {
  BLOB,
  call,
  DOC,
  DUE,
  FORGET,
  HIGHLIGHT,
  INTERACTION,
  NOTE,
  PRESET,
  refusals,
  REVIEW,
  SESSION,
  STATS_CARD,
  targets,
  TOPIC,
} from './calls.ts'
import { seededApp } from './fixture.ts'

async function setUp() {
  const app = await seededApp()
  app.files.upload(BLOB, ['Krebs cycle'])
  const proposed = await app.bus.call('ai', 'note.create', {
    deckId: app.ids.decks.chemistry,
    noteTypeId: 'basic',
    fields: { Front: 'What is a base?', Back: 'A proton acceptor' },
    tags: [],
  })
  if (proposed.status !== 'proposed') throw new Error('expected a proposal')
  const proposal = { proposalId: proposed.proposalId, itemId: proposed.itemId }
  return { ...app, ids: { ...app.ids, proposal } }
}

type Ids = Awaited<ReturnType<typeof setUp>>['ids']
const uuid = fc.uuid({ version: 7 })

function repeatable(ids: Ids) {
  const { card, cards, deck, topic, note, notes } = targets(ids)
  return fc.oneof(
    call('card.delete', fc.record({ cardIds: cards })),
    call('deck.delete', fc.record({ deckId: deck, cards: fc.constant('delete') })),
    call('topic.delete', fc.record({ topicId: topic, untagNotes: fc.boolean() })),
    call(
      'topic.merge',
      fc.record({
        sourceId: fc.constant(ids.topics.cell),
        targetId: fc.constant(ids.topics.krebs),
      }),
    ),
    call('topic.create', fc.record({ path: fc.constantFrom('biology::cell', 'physics::optics') })),
    call(
      'note.create',
      fc.record({
        deckId: deck,
        noteTypeId: fc.constant('basicReverse'),
        fields: fc.constant({ Front: 'Q', Back: 'A' }),
        tags: fc.constant(['x']),
        noteId: uuid,
      }),
    ),
    call('note.delete', fc.record({ noteIds: notes })),
    call(
      'noteType.create',
      fc.record({ name: fc.constant('Custom'), from: fc.constant('basic'), noteTypeId: uuid }),
    ),
    call(
      'note.type.set',
      fc.record({ noteIds: note.map((id) => [id]), noteTypeId: fc.constant('basicReverse') }),
    ),
    call(
      'deck.create',
      fc.record({ name: fc.constant('Physics'), color: fc.constant('blue'), deckId: uuid }),
    ),
    call(
      'topic.material.add',
      fc.record({
        topicId: topic,
        kind: fc.constant('note'),
        markdown: fc.constant('n'),
        materialId: uuid,
      }),
    ),
    call(
      'note.tags.update',
      fc.record({
        noteIds: notes,
        add: fc.constant(['y']),
        remove: fc.constant(['biology::cell']),
      }),
    ),
    call('note.update', fc.record({ noteId: note, fields: fc.constant({ Back: 'B' }) })),
    call('card.flag', fc.record({ cardIds: cards, flag: fc.constantFrom('red', null) })),
    call('card.forget', fc.record({ cardIds: cards, changeId: fc.constant(FORGET) })),
    call(
      'card.dueDate.set',
      fc.record({
        cardIds: cards,
        day: fc.constantFrom('2026-01-05', '2026-01-08'),
        interval: fc.option(fc.integer({ min: 1, max: 30 }), { nil: undefined }),
        changeId: fc.constant(DUE),
      }),
    ),
    call('card.move', fc.record({ cardIds: cards, deckId: deck })),
    call('deck.rename', fc.record({ deckId: deck, name: fc.constant('Renamed') })),
    call('topic.rename', fc.record({ topicId: topic, path: fc.constant('science') })),
    call('topic.pin', fc.record({ topicId: topic })),
    call('settings.appearance.theme.set', fc.record({ value: fc.constant('keikoDark') })),
    call('settings.review.learningSteps.set', fc.record({ value: fc.constant(['5m', '1h']) })),
    call(
      'note.type.set',
      fc.record({ noteIds: note.map((id) => [id]), noteTypeId: fc.constant('basic') }),
    ),
    call('card.suspend', fc.record({ cardIds: cards })),
    call('card.unsuspend', fc.record({ cardIds: cards })),
    call('card.bury', fc.record({ cardIds: cards })),
    call('card.deck.set', fc.record({ cardId: card, deckId: deck })),
    call('deck.color.set', fc.record({ deckId: deck, color: fc.constant('teal') })),
    call('deck.move', fc.record({ deckId: deck, parentId: fc.constant(null) })),
    call(
      'deck.settings.update',
      fc.record({
        deckId: deck,
        learningSteps: fc.constant(['1m', '10m']),
        fsrsWeights: fc.constant(null),
      }),
    ),
    call('deck.settings.reset', fc.record({ deckId: deck })),
    call(
      'preset.create',
      fc.record({ name: fc.constant('Exam'), newPerDay: fc.constant(5), presetId: uuid }),
    ),
    call('preset.create', fc.constant({ name: 'Fixed', presetId: PRESET })),
    call('preset.update', fc.constant({ presetId: PRESET, easyBonus: 1.5 })),
    call('preset.delete', fc.constant({ presetId: PRESET })),
    call('deck.preset.set', fc.record({ deckId: deck, presetId: fc.constantFrom(PRESET, null) })),
    call('topic.update', fc.record({ topicId: topic, title: fc.constant('T') })),
    call('topic.summary.update', fc.record({ topicId: topic, markdown: fc.constant('s') })),
    call('topic.unpin', fc.record({ topicId: topic })),
    call(
      'topic.material.add',
      fc
        .constantFrom(
          { kind: 'note', markdown: 'n', materialId: NOTE },
          { kind: 'document', blobId: BLOB, materialId: DOC },
        )
        .chain((material) => fc.record({ topicId: topic }).map((p) => ({ ...p, ...material }))),
    ),
    call('topic.material.update', fc.constant({ materialId: NOTE, markdown: 'm' })),
    call('topic.material.rename', fc.constant({ materialId: DOC, title: 'Paper' })),
    call('topic.material.move', fc.record({ materialId: fc.constant(NOTE), topicId: topic })),
    call('topic.material.remove', fc.constant({ materialId: NOTE })),
    call(
      'doc.highlight.create',
      fc.constant({
        materialId: DOC,
        page: 1,
        range: { start: 0, end: 4 },
        text: 'Krebs',
        highlightId: HIGHLIGHT,
      }),
    ),
    call('doc.highlight.update', fc.constant({ highlightId: HIGHLIGHT, note: 'why' })),
    call('doc.highlight.delete', fc.constant({ highlightId: HIGHLIGHT })),
    call(
      'stats.card.add',
      fc.record({
        kind: fc.constant('hours'),
        statsCardId: fc.constant(STATS_CARD),
        beforeId: fc.constantFrom('time', undefined),
      }),
    ),
    call(
      'stats.card.update',
      fc.record({
        statsCardId: fc.constantFrom('time', STATS_CARD),
        width: fc.constantFrom(1, 4),
        title: fc.constantFrom('Mine', null),
        scope: deck.map((deckId) => ({ deckId })),
      }),
    ),
    call(
      'stats.card.move',
      fc.record({
        statsCardId: fc.constantFrom('time', 'topics', STATS_CARD),
        beforeId: fc.constantFrom('figures', 'time', null),
      }),
    ),
    call('stats.card.delete', fc.record({ statsCardId: fc.constantFrom('time', STATS_CARD) })),
    call(
      'stats.layout.arrange',
      fc.record({
        statsCardIds: fc.shuffledSubarray(['figures', 'history', 'topics'], { minLength: 1 }),
      }),
    ),
    call(
      'stats.layout.set',
      fc.constant({ cards: [{ id: STATS_CARD, kind: 'answers', width: 2, height: 2 }] }),
    ),
    call('stats.layout.reset', fc.constant(undefined)),
    call('shortcut.update', fc.constant({ commandId: 'app.undo', keys: 'Mod+Shift+U' })),
    call('shortcut.reset', fc.constant({ commandId: 'app.undo' })),
    call('review.start', fc.constant({ scope: { kind: 'all' }, sessionId: SESSION })),
    call('review.reveal', fc.record({ sessionId: fc.constant(SESSION), cardId: card })),
    call(
      'review.grade',
      fc.constant({
        sessionId: SESSION,
        cardId: ids.cards.krebs,
        rating: 'good',
        durationMs: 1000,
        revealMs: 400,
        reviewId: REVIEW,
      }),
    ),
    call(
      'review.event.record',
      fc.constant({
        sessionId: SESSION,
        cardId: ids.cards.krebs,
        type: 'explainAsked',
        interactionId: INTERACTION,
      }),
    ),
    call('review.end', fc.constant({ sessionId: SESSION })),
    call('proposal.item.accept', fc.constant(ids.proposal)),
    call('proposal.item.reject', fc.constant(ids.proposal)),
    call(
      'proposal.item.update',
      fc.constant({
        ...ids.proposal,
        patch: { fields: { Front: 'A base?', Back: 'A proton acceptor' } },
      }),
    ),
    call('proposal.apply', fc.constant({ proposalId: ids.proposal.proposalId })),
    call('proposal.discard', fc.constant({ proposalId: ids.proposal.proposalId })),
  )
}

describe('idempotency', () => {
  test('a repeated call is accepted and changes nothing the second time', async () => {
    // Setting up is deterministic: every run's app has these same ids.
    const { ids } = await setUp()
    await fc.assert(
      fc.asyncProperty(fc.array(repeatable(ids), { minLength: 1, maxLength: 5 }), async (calls) => {
        const app = await setUp()
        for (const { id, params } of calls) {
          try {
            await app.bus.execute(id as never, params as never, { confirmed: true })
          } catch (error) {
            if (error instanceof CommandError && refusals.has(error.code)) continue
            throw error
          }
          await app.bus.execute(id as never, params as never, { confirmed: true })
          expect({ id, tables: app.runs.at(-1)!.tables }).toEqual({ id, tables: [] })
        }
      }),
      { numRuns: 400 },
    )
  })

  test('a repeat that changes nothing leaves no undo step', async () => {
    const { bus } = await seededApp()
    await bus.execute('topic.create', { path: 'physics' })
    await bus.execute('topic.create', { path: 'physics' })

    await bus.execute('app.undo')

    expect((await bus.query('topic.list', { query: 'physics' })).map((t) => t.path)).toEqual([])
  })

  test('redo recreates what it undid with the same ids, so later redos still apply', async () => {
    const { bus, ids } = await seededApp()
    const { cardIds } = await bus.execute('note.create', {
      deckId: ids.decks.chemistry,
      noteTypeId: 'basic',
      fields: { Front: 'Q', Back: 'A' },
      tags: [],
    })
    await bus.execute('card.flag', { cardIds, flag: 'red' })
    await bus.execute('topic.create', { path: 'physics', topicId: TOPIC })

    for (let i = 0; i < 3; i++) await bus.execute('app.undo')
    for (let i = 0; i < 3; i++) await bus.execute('app.redo')

    expect(await bus.query('card.get', { cardId: cardIds[0]! })).toMatchObject({ flag: 'red' })
    expect(await bus.query('topic.get', { topicId: TOPIC })).toMatchObject({ path: 'physics' })
  })
})
