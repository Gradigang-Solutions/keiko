import { describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import { createMemorySyncServer } from '@keiko/data'
import type { Store, TableName } from '@keiko/core'
import { CommandError } from '../src/index.ts'
import { createTestApp, type TestApp } from '../src/testing/index.ts'
import { seed } from './fixture.ts'

type Ids = Awaited<ReturnType<typeof seed>>
type Step =
  | { device: number; kind: 'sync' }
  | { device: number; kind: 'undo' }
  | { device: number; kind: 'command'; id: string; params: unknown }

// '' covers params a schema cleans up (an empty title becomes null).
const text = fc.constantFrom('one', 'two', 'three', '')

const call = (id: string, params: fc.Arbitrary<unknown>) => params.map((p) => ({ id, params: p }))

function commands(ids: Ids): fc.Arbitrary<{ id: string; params: unknown }> {
  const card = fc.constantFrom(ids.cards.krebs, ...ids.cards.acid, ...ids.cards.cloze)
  const cards = fc.subarray([ids.cards.krebs, ...ids.cards.acid, ...ids.cards.cloze], {
    minLength: 1,
  })
  const deck = fc.constantFrom(...Object.values(ids.decks))
  const topic = fc.constantFrom(...Object.values(ids.topics))
  return fc.oneof(
    call('card.update', fc.record({ cardId: card, back: text })),
    call('card.flag', fc.record({ cardIds: cards, flagged: fc.boolean() })),
    call('card.suspend', fc.record({ cardIds: cards })),
    call('card.tags.update', fc.record({ cardIds: cards, add: fc.subarray(['a', 'b::c']) })),
    call('card.move', fc.record({ cardIds: cards, deckId: deck })),
    call('card.delete', fc.record({ cardIds: cards })),
    call(
      'card.create',
      fc.record({
        deckId: deck,
        type: fc.constant('basic'),
        front: text,
        back: text,
        tags: fc.constant(['new']),
      }),
    ),
    call('deck.rename', fc.record({ deckId: deck, name: text })),
    call('deck.color.set', fc.record({ deckId: deck, color: fc.constantFrom('rose', 'teal') })),
    call('deck.delete', fc.record({ deckId: deck, cards: fc.constant('delete') })),
    call('topic.update', fc.record({ topicId: topic, title: text })),
    call('topic.summary.update', fc.record({ topicId: topic, markdown: text })),
    call(
      'topic.rename',
      fc.record({ topicId: topic, path: fc.constantFrom('science', 'chemistry::bases') }),
    ),
    call('topic.delete', fc.record({ topicId: topic, untagCards: fc.boolean() })),
    call('settings.appearance.theme.set', fc.record({ value: fc.constantFrom('light', 'dark') })),
  )
}

const tables: TableName[] = [
  'cards',
  'decks',
  'topics',
  'settings',
  'shortcuts',
  'reviews',
  'materials',
  'highlights',
  'proposals',
]

async function contents(store: Store) {
  const result: Record<string, unknown[]> = {}
  for (const table of tables) {
    result[table] = (await store.all(table)).toSorted((a, b) => (a.id < b.id ? -1 : 1))
  }
  return result
}

/** Syncs, resolving any conflicts with the next decisions from `policy`. */
async function sync(app: TestApp, policy: () => 'mine' | 'theirs') {
  let result = (await app.bus.execute('sync.run')) as { status: string }
  for (let i = 0; i < 20 && result.status === 'conflicts'; i++) {
    const list = (await app.bus.query('sync.conflict.list')) as {
      id: string
      decision: string | null
    }[]
    const conflict = list.find((c) => c.decision === null)
    if (!conflict) break
    await app.bus.execute('sync.conflict.resolve', { conflictId: conflict.id, keep: policy() })
    result =
      (await app.sync.status()).state === 'conflicts'
        ? { status: 'conflicts' }
        : { status: 'synced' }
  }
}

describe('sync convergence', () => {
  test('any concurrent histories on three devices, synced in any order, end in the same state', async () => {
    const server = createMemorySyncServer()
    // Seeding is deterministic, so a probe named like the seeding device yields the same ids.
    const ids = await seed(createTestApp({ server, deviceId: 'mac' }))
    const step: fc.Arbitrary<Step> = fc.oneof(
      fc.record({ device: fc.integer({ min: 0, max: 2 }), kind: fc.constant('sync' as const) }),
      fc.record({ device: fc.integer({ min: 0, max: 2 }), kind: fc.constant('undo' as const) }),
      fc
        .tuple(fc.integer({ min: 0, max: 2 }), commands(ids))
        .map(([device, command]) => ({ device, kind: 'command' as const, ...command })),
    )

    await fc.assert(
      fc.asyncProperty(
        fc.array(step, { minLength: 1, maxLength: 12 }),
        fc.array(fc.constantFrom('mine' as const, 'theirs' as const), {
          minLength: 1,
          maxLength: 8,
        }),
        async (steps, decisions) => {
          let next = 0
          const policy = () => decisions[next++ % decisions.length]!
          const shared = createMemorySyncServer()
          const devices = ['mac', 'phone', 'tablet'].map((deviceId) =>
            createTestApp({ server: shared, deviceId }),
          )
          await seed(devices[0]!)
          for (const device of devices) await sync(device, policy)

          for (const s of steps) {
            const device = devices[s.device]!
            if (s.kind === 'sync') {
              await sync(device, policy)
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

          for (let round = 0; round < 5; round++) {
            for (const device of devices) await sync(device, policy)
          }

          // Nothing is lost silently: every synced change each device made reached the server,
          // or that device dropped it for a reason (the user's choice, a dependency, an undo).
          const pushed = new Set(
            (await shared.projection('user-test').events()).map((event) => event.meta.commandRunId),
          )
          for (const device of devices) {
            const accounted = new Set([...pushed, ...device.sync.dropped().map((d) => d.runId)])
            const made = device.runs.filter(
              (run) => run.status === 'ok' && run.target === 'synced' && run.events.length > 0,
            )
            expect(
              made.filter((run) => !accounted.has(run.runId)).map((run) => run.commandId),
            ).toEqual([])
          }

          const expected = await contents(shared.projection('user-test'))
          for (const device of devices) {
            expect(await device.sync.status()).toMatchObject({
              state: 'idle',
              pending: 0,
              base: shared.head('user-test'),
            })
            expect(await contents(device.store)).toEqual(expected)
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
