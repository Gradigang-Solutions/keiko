import { describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import { formatHlc, type SyncRow } from '@keiko/core'
import { openNodeSqlite } from '../node/index.ts'
import { openSqliteStore } from '../src/index.ts'

const open = () => openSqliteStore(openNodeSqlite(':memory:'), { onListenerError: () => {} })
const hlc = (ms: number, node = 'a') => formatHlc({ ms, counter: 0, node })
const setting = (id: string, value: string) => ({ id, value })

describe('sqlite store', () => {
  test('a row’s newest version wins, its removal included, whatever order versions come in', async () => {
    const versions: SyncRow[] = [
      { table: 'settings', id: 'k', hlc: hlc(1), row: setting('k', 'one') },
      { table: 'settings', id: 'k', hlc: hlc(2, 'b'), row: null },
      { table: 'settings', id: 'k', hlc: hlc(3), row: setting('k', 'three') },
      { table: 'settings', id: 'k', hlc: hlc(4, 'b'), row: null },
    ]
    await fc.assert(
      fc.asyncProperty(
        fc.shuffledSubarray(versions, { minLength: 1 }),
        fc.boolean(),
        async (arrived, together) => {
          const store = open()
          if (together) await store.merge(arrived)
          else for (const version of arrived) await store.merge([version])
          const newest = arrived.reduce((a, b) => (a.hlc > b.hlc ? a : b))
          expect((await store.get('settings', 'k')) ?? null).toEqual(newest.row)
          // Taken in from the server: nothing of it is this device's to push.
          expect(await store.pendingCount()).toBe(0)
        },
      ),
    )
  })

  test('a change made while its push was under way stays pending', async () => {
    const store = open()
    await store.transaction(async (tx) => tx.put('settings', setting('k', 'one')), {
      hlc: hlc(1),
    })
    const sent = await store.pending({ maxBytes: 1 << 20 })
    await store.transaction(async (tx) => tx.put('settings', setting('k', 'two')), {
      hlc: hlc(2),
    })

    await store.pushed(sent)

    expect(await store.pending({ maxBytes: 1 << 20 })).toMatchObject([
      { table: 'settings', id: 'k', hlc: hlc(2), row: { value: 'two' } },
    ])
  })

  test('a failed or dry-run transaction changes nothing, derived tables included', async () => {
    const store = open()
    const deck = {
      id: 'd',
      deleted: false,
      name: 'D',
      color: 'blue' as const,
      parentId: null,
      presetId: null,
      settings: {
        newPerDay: null,
        maxReviewsPerDay: null,
        scheduler: null,
        desiredRetention: null,
        order: null,
        learningSteps: null,
        relearningSteps: null,
        maxInterval: null,
        fsrsWeights: null,
        startingEase: null,
        easyBonus: null,
        hardMultiplier: null,
        intervalModifier: null,
        lapseMultiplier: null,
        minimumLapseInterval: null,
        graduatingInterval: null,
        easyInterval: null,
        inheritFromParent: false,
      },
      createdAt: 0,
    }
    const write = (tx: Parameters<Parameters<typeof store.transaction>[0]>[0]) =>
      tx.put('decks', deck)

    await expect(
      store.transaction(
        async (tx) => {
          await write(tx)
          throw new Error('refused')
        },
        { hlc: hlc(1) },
      ),
    ).rejects.toThrow('refused')
    await store.transaction(write, { hlc: hlc(1), dryRun: true })

    expect(await store.all('decks')).toEqual([])
    expect(await store.all('deckSchedulers')).toEqual([])
    expect(await store.pendingCount()).toBe(0)
  })
})
