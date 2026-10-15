import { afterAll, describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import type { TestSyncServer } from '@keiko/data'
import { addDays, projections, type Store, type TableName } from '@keiko/core'
import { CommandError } from '../../src/index.ts'
import { createTestApp, type TestApp } from '../../src/testing/index.ts'
import { seed } from '../fixture.ts'
import type { SyncSuiteBackend } from './backend.ts'

type Ids = Awaited<ReturnType<typeof seed>>
type Step =
  | { device: number; kind: 'sync' }
  | { device: number; kind: 'undo' }
  | { device: number; kind: 'command'; id: string; params: unknown }
  /** A sync, an overwrite and a command started together, as automatic sync and the user can. */
  | { device: number; kind: 'together'; id: string; params: unknown }
  /** The assistant asks for a change: it becomes a proposal (`bus.call`). */
  | { device: number; kind: 'ai'; id: string; params: unknown }
  /** The user acts on the oldest pending proposal this device has. */
  | { device: number; kind: 'proposal'; action: 'apply' | 'discard' | 'reject' }

// '' covers params a schema cleans up (an empty title becomes null).
const text = fc.constantFrom('one', 'two', 'three', '')

const call = (id: string, params: fc.Arbitrary<unknown>) => params.map((p) => ({ id, params: p }))

/** Fixed ids, so a call on one device can name what a call on another created. */
const SESSION = '0199b000-0000-7000-8000-000000000001'
const NOTE = '0199b000-0000-7000-8000-000000000002'
const DOC = '0199b000-0000-7000-8000-000000000003'
const HIGHLIGHT = '0199b000-0000-7000-8000-000000000004'
const BLOB = 'blob-paper'
const PRESET = '0199b000-0000-7000-8000-000000000005'

/** Changes the assistant may ask for (P commands). */
function proposable(ids: Ids): fc.Arbitrary<{ id: string; params: unknown }> {
  const cards = fc.subarray([ids.cards.krebs, ...ids.cards.acid, ...ids.cards.cloze], {
    minLength: 1,
  })
  const topic = fc.constantFrom(...Object.values(ids.topics))
  return fc.oneof(
    call('card.flag', fc.record({ cardIds: cards, flag: fc.constantFrom('red', null) })),
    call('topic.update', fc.record({ topicId: topic, title: text })),
    call(
      'note.create',
      fc.record({
        deckId: fc.constantFrom(...Object.values(ids.decks)),
        noteTypeId: fc.constant('basic'),
        fields: fc.record({ Front: fc.constantFrom('one', 'two'), Back: text }),
        tags: fc.constant(['ai']),
      }),
    ),
  )
}

function commands(ids: Ids): fc.Arbitrary<{ id: string; params: unknown }> {
  const card = fc.constantFrom(ids.cards.krebs, ...ids.cards.acid, ...ids.cards.cloze)
  const cards = fc.subarray([ids.cards.krebs, ...ids.cards.acid, ...ids.cards.cloze], {
    minLength: 1,
  })
  const deck = fc.constantFrom(...Object.values(ids.decks))
  const topic = fc.constantFrom(...Object.values(ids.topics))
  const note = fc.constantFrom(...Object.values(ids.notes))
  const notes = fc.subarray(Object.values(ids.notes), { minLength: 1 })
  return fc.oneof(
    call('note.update', fc.record({ noteId: note, fields: fc.record({ Back: text }) })),
    call('card.flag', fc.record({ cardIds: cards, flag: fc.constantFrom('red', 'blue', null) })),
    call('card.suspend', fc.record({ cardIds: cards })),
    call('card.forget', fc.record({ cardIds: cards })),
    call(
      'card.dueDate.set',
      fc.record({
        cardIds: cards,
        day: fc.integer({ min: 0, max: 5 }).map((days) => addDays('2026-01-05', days)),
      }),
    ),
    call('note.tags.update', fc.record({ noteIds: notes, add: fc.subarray(['a', 'b::c']) })),
    call('card.move', fc.record({ cardIds: cards, deckId: deck })),
    call('card.delete', fc.record({ cardIds: cards })),
    call('note.delete', fc.record({ noteIds: notes })),
    call(
      'note.create',
      fc.record({
        deckId: deck,
        noteTypeId: fc.constantFrom('basic', 'basicReverse'),
        fields: fc.record({ Front: text, Back: text }),
        tags: fc.constant(['new']),
      }),
    ),
    call(
      'note.type.set',
      fc.record({ noteId: note, noteTypeId: fc.constantFrom('basic', 'basicReverse') }),
    ),
    // Made on several devices with one id and name: one preset after sync.
    call('preset.create', fc.constant({ name: 'Exam', presetId: PRESET })),
    // Made on several devices under one name, each with its own id: merged by name.
    call(
      'preset.create',
      fc.record({ name: fc.constant('Shared'), newPerDay: fc.integer({ min: 1, max: 9 }) }),
    ),
    call(
      'preset.update',
      fc.record({ presetId: fc.constant(PRESET), newPerDay: fc.integer({ min: 1, max: 9 }) }),
    ),
    call('deck.preset.set', fc.record({ deckId: deck, presetId: fc.constantFrom(PRESET, null) })),
    // Made on several devices under the same name: one note type after sync.
    call('noteType.create', fc.constant({ name: 'Custom', from: 'basicReverse' })),
    call('noteType.create', fc.constant({ name: 'Custom', from: 'basic' })),
    call('deck.rename', fc.record({ deckId: deck, name: text })),
    call('deck.color.set', fc.record({ deckId: deck, color: fc.constantFrom('rose', 'teal') })),
    call('deck.delete', fc.record({ deckId: deck, cards: fc.constant('delete') })),
    call('topic.update', fc.record({ topicId: topic, title: text })),
    call('topic.summary.update', fc.record({ topicId: topic, markdown: text })),
    call(
      'topic.rename',
      fc.record({ topicId: topic, path: fc.constantFrom('science', 'chemistry::bases') }),
    ),
    call('topic.delete', fc.record({ topicId: topic, untagNotes: fc.boolean() })),
    call('settings.appearance.theme.set', fc.record({ value: fc.constantFrom('light', 'dark') })),
    call(
      'review.grade',
      fc.record({
        sessionId: fc.constant(SESSION),
        cardId: card,
        rating: fc.constantFrom('again', 'good'),
        durationMs: fc.constant(1000),
        revealMs: fc.constant(500),
        reviewId: fc.uuid({ version: 7 }),
      }),
    ),
    call(
      'topic.material.add',
      fc.oneof(
        fc.record({
          topicId: topic,
          kind: fc.constant('note'),
          markdown: fc.constantFrom('n', 'm'),
          materialId: fc.constant(NOTE),
        }),
        fc.record({
          topicId: topic,
          kind: fc.constant('document'),
          title: fc.constant('Paper'),
          blobId: fc.constant(BLOB),
          materialId: fc.constant(DOC),
        }),
      ),
    ),
    call('topic.material.remove', fc.record({ materialId: fc.constantFrom(NOTE, DOC) })),
    call(
      'doc.highlight.create',
      fc.constant({
        materialId: DOC,
        page: 1,
        range: { start: 0, end: 4 },
        text: 'Page',
        highlightId: HIGHLIGHT,
      }),
    ),
    call('doc.highlight.delete', fc.constant({ highlightId: HIGHLIGHT })),
  )
}

const tables: TableName[] = [
  'schedules',
  'reviewBuckets',
  'deckCounts',
  'deckBuckets',
  'noteTypes',
  'notes',
  'cards',
  'scheduleChanges',
  'decks',
  'presets',
  'topics',
  'settings',
  'shortcuts',
  'reviews',
  'materials',
  'highlights',
  'proposals',
]

async function contents(store: Pick<Store, 'all'>) {
  const result: Record<string, unknown[]> = {}
  for (const table of tables) {
    result[table] = (await store.all(table)).toSorted((a, b) => (a.id < b.id ? -1 : 1))
  }
  return result
}

const LOST = 'The connection dropped'

/** What the network does to one push or overwrite. */
type Delivery = 'delivered' | 'lostBefore' | 'lostReply'

/**
 * The server as a flaky network shows it: some pulls, pushes and overwrite parts never arrive,
 * and some replies never come back although the server did the work.
 */
async function deliver<R>(delivery: Delivery, request: () => Promise<R>): Promise<R> {
  if (delivery === 'lostBefore') throw new Error(LOST)
  const result = await request()
  if (delivery === 'lostReply') throw new Error(LOST)
  return result
}

function flakyNetwork(server: TestSyncServer, next: () => Delivery): TestSyncServer {
  const send = <R>(request: () => Promise<R>) => deliver(next(), request)
  return {
    ...server,
    forUser(userId) {
      const inner = server.forUser(userId)
      return {
        ...inner,
        // A pull cut short leaves the pages already fetched staged.
        pull: (after, epoch) => send(() => inner.pull(after, epoch)),
        push: (request) => send(() => inner.push(request)),
        overwrite: (request) => send(() => inner.overwrite(request)),
      }
    },
  }
}

/** A refusal (a `CommandError`) or a lost reply is an outcome, not a failure of the test. */
const tolerate = (error: unknown) => {
  if (!(error instanceof CommandError) && !(error instanceof Error && error.message === LOST))
    throw error
}

/** Syncs, resolving any conflicts with the next decisions from `policy`. */
async function sync(app: TestApp, policy: () => 'mine' | 'theirs') {
  let result = (await app.bus.execute('sync.run').catch((error) => {
    tolerate(error)
    return { status: 'failed' }
  })) as { status: string }
  for (let i = 0; i < 20 && result.status === 'conflicts'; i++) {
    const list = (await app.bus.query('sync.conflict.list')) as {
      id: string
      kind: string
      decision: string | null
      theirs: { deviceId: string } | null
    }[]
    // Its own changes coming back (a push whose reply was lost) are never "theirs".
    expect(list.filter((c) => c.theirs?.deviceId === app.restartOptions.deviceId)).toEqual([])
    const conflict = list.find((c) => c.decision === null)
    if (!conflict) break
    // Resolving pushes (its reply can be lost), and an overwrite started together may have
    // already settled the conflicts.
    // A change that no longer applies can only be dropped.
    const keep = conflict.kind === 'invalid' ? 'theirs' : policy()
    await app.bus
      .execute('sync.conflict.resolve', { conflictId: conflict.id, keep })
      .catch(tolerate)
    result =
      (await app.sync.status()).state === 'conflicts'
        ? { status: 'conflicts' }
        : { status: 'synced' }
  }
}

/** The convergence property, against a server from `backend`. */
export function convergenceSuite(backend: SyncSuiteBackend) {
  describe('sync convergence', () => {
    afterAll(async () => backend.cleanup?.())

    test('any concurrent histories on three devices, synced in any order, end in the same state', async () => {
      const server = await backend.create()
      // Seeding is deterministic, so a probe named like the seeding device yields the same ids.
      const ids = await seed(createTestApp({ server, deviceId: 'mac' }))
      const step: fc.Arbitrary<Step> = fc.oneof(
        fc.record({ device: fc.integer({ min: 0, max: 2 }), kind: fc.constant('sync' as const) }),
        fc.record({ device: fc.integer({ min: 0, max: 2 }), kind: fc.constant('undo' as const) }),
        fc
          .tuple(fc.integer({ min: 0, max: 2 }), commands(ids))
          .map(([device, command]) => ({ device, kind: 'command' as const, ...command })),
        fc
          .tuple(fc.integer({ min: 0, max: 2 }), commands(ids))
          .map(([device, command]) => ({ device, kind: 'together' as const, ...command })),
        fc
          .tuple(fc.integer({ min: 0, max: 2 }), proposable(ids))
          .map(([device, command]) => ({ device, kind: 'ai' as const, ...command })),
        fc.record({
          device: fc.integer({ min: 0, max: 2 }),
          kind: fc.constant('proposal' as const),
          action: fc.constantFrom('apply' as const, 'discard' as const, 'reject' as const),
        }),
      )

      await fc.assert(
        fc.asyncProperty(
          fc.array(step, { minLength: 1, maxLength: 12 }),
          fc.array(fc.constantFrom('mine' as const, 'theirs' as const), {
            minLength: 1,
            maxLength: 8,
          }),
          fc.array(fc.constantFrom<Delivery>('delivered', 'lostBefore', 'lostReply'), {
            minLength: 1,
            maxLength: 10,
          }),
          async (steps, decisions, deliveries) => {
            let next = 0
            const policy = () => decisions[next++ % decisions.length]!
            let flaky = true
            let sent = 0
            const delivery = (): Delivery =>
              flaky ? deliveries[sent++ % deliveries.length]! : 'delivered'
            // Tiny pages, push batches and force-push parts: every sync goes through several.
            const shared = await backend.create({ pageSize: 3 })
            const network = flakyNetwork(shared, delivery)
            const devices = ['mac', 'phone', 'tablet'].map((deviceId) =>
              createTestApp({
                server: network,
                deviceId,
                sync: { pushBatch: 2, overwritePart: 4 },
              }),
            )
            // Each device has the document's file, as an upload would leave it.
            for (const device of devices) device.files.upload(BLOB, ['Page one.'])
            await seed(devices[0]!)
            // A document to highlight from the start (adding it again changes nothing).
            await devices[0]!.bus.execute('topic.material.add', {
              topicId: ids.topics.krebs,
              kind: 'document',
              title: 'Paper',
              blobId: BLOB,
              materialId: DOC,
            })
            for (const device of devices) await sync(device, policy)

            for (const s of steps) {
              const device = devices[s.device]!
              if (s.kind === 'sync') {
                await sync(device, policy)
                continue
              }
              if (s.kind === 'together') {
                await Promise.all([
                  sync(device, policy),
                  device.bus
                    .execute(
                      'sync.remote.overwrite',
                      { confirmation: 'overwrite' },
                      { confirmed: true },
                    )
                    .catch(tolerate),
                  device.bus
                    .execute(s.id as never, s.params as never, { confirmed: true })
                    .catch(tolerate),
                ])
                continue
              }
              if (s.kind === 'ai') {
                await device.bus.call('ai', s.id, s.params).catch(tolerate)
                continue
              }
              if (s.kind === 'proposal') {
                const [oldest] = (await device.bus.query('proposal.list', {})).toSorted(
                  (a, b) => a.createdAt - b.createdAt,
                )
                if (!oldest) continue
                const proposalId = oldest.id
                const act =
                  s.action === 'reject'
                    ? async () => {
                        const { items } = await device.bus.query('proposal.get', { proposalId })
                        await device.bus.execute('proposal.item.reject', {
                          proposalId,
                          itemId: items[0]!.itemId,
                        })
                      }
                    : () =>
                        device.bus.execute(
                          s.action === 'apply' ? 'proposal.apply' : 'proposal.discard',
                          { proposalId },
                        )
                await act().catch(tolerate)
                continue
              }
              if (s.kind === 'undo') {
                // Nothing to undo (or the sync lock) is a refusal, not a failure.
                await device.bus.execute('app.undo').catch((error) => {
                  if (!(error instanceof CommandError)) throw error
                })
                continue
              }
              try {
                await device.bus.execute(s.id as never, s.params as never, { confirmed: true })
              } catch (error) {
                if (!(error instanceof CommandError)) throw error
              }
            }

            flaky = false
            for (let round = 0; round < 5; round++) {
              for (const device of devices) await sync(device, policy)
            }

            // Nothing is lost silently: every synced change each device made reached the server,
            // or that device dropped it for a reason (the user's choice, a dependency, an undo).
            const log = await (await shared.projection('user-test')).events()
            // Each change is stored once, however often its push was retried.
            expect(new Set(log.map((event) => event.id)).size).toBe(log.length)
            // The assistant's changes stay proposals, replayed or not: it never edits data itself.
            expect(
              log.filter((e) => e.meta.actor === 'ai' && !e.type.startsWith('Proposal')),
            ).toEqual([])
            const pushed = new Set(log.map((event) => event.meta.commandRunId))
            for (const device of devices) {
              const accounted = new Set([...pushed, ...device.sync.dropped().map((d) => d.runId)])
              const made = device.runs.filter(
                (run) => run.status === 'ok' && run.target === 'synced' && run.events.length > 0,
              )
              expect(
                made.filter((run) => !accounted.has(run.runId)).map((run) => run.commandId),
              ).toEqual([])
            }

            const expected = await contents(await shared.projection('user-test'))
            for (const device of devices) {
              expect(await device.sync.status()).toMatchObject({
                state: 'idle',
                pending: 0,
                base: await shared.head('user-test'),
              })
              expect(await contents(device.store)).toEqual(expected)
              // What syncs built step by step equals what the log rebuilds from scratch, and the
              // base tables (nothing pending now) equal the server's projection.
              expect(await contents(device.store.base())).toEqual(expected)
              await device.store.rebuildProjections(
                projections.map((projection) => projection.name),
              )
              expect(await contents(device.store)).toEqual(expected)
            }
          },
        ),
        { numRuns: backend.convergenceRuns ?? 300 },
      )
      // Each run opens about seven SQLite databases: 6 s alone, near 10 beside the other files.
    }, 30_000)
  })
}
