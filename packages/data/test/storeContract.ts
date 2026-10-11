import {
  projections,
  tableNames,
  type DeviceStore,
  type KeikoEvent,
  type Store,
  type StoredEvent,
} from '@keiko/core'
import { describe, expect, test } from 'vitest'

let n = 0
function settingChanged(key: string, value: string): KeikoEvent {
  n++
  return {
    id: `event-${n}`,
    seq: null,
    epoch: 'epoch-1',
    type: 'SettingChanged',
    version: 1,
    entity: { kind: 'setting', id: key },
    data: { key, value, previous: null },
    meta: {
      commandId: 'settings.appearance.theme.set',
      commandRunId: `run-${n}`,
      actor: 'user',
      deviceId: 'device-1',
      hlc: `${String(n).padStart(15, '0')}:00000:device-1`,
    },
  }
}

/** A deck snapshot as version 1 wrote it, before the per-deck scheduling settings existed. */
function deckCreatedV1(): StoredEvent {
  return {
    id: 'event-deck-v1',
    seq: 1,
    epoch: 'epoch-1',
    type: 'DeckCreated',
    version: 1,
    entity: { kind: 'deck', id: 'deck-1' },
    data: {
      deck: {
        name: 'Old deck',
        color: 'blue',
        parentId: null,
        settings: {
          newPerDay: 5,
          maxReviewsPerDay: null,
          scheduler: null,
          desiredRetention: null,
          order: null,
          inheritFromParent: false,
        },
        createdAt: 0,
      },
    },
    meta: {
      commandId: 'deck.create',
      commandRunId: 'run-old',
      actor: 'user',
      deviceId: 'device-1',
      hlc: '000000000000000:00000:device-1',
    },
  }
}

const confirmed = (event: KeikoEvent, seq: number): KeikoEvent => ({ ...event, seq })

/** Every table's rows, sorted by id, for comparing two stores. */
async function tablesOf(store: Pick<Store, 'all'>) {
  const result: Record<string, unknown[]> = {}
  for (const table of tableNames) {
    result[table] = (await store.all(table)).toSorted((a, b) => (a.id < b.id ? -1 : 1))
  }
  return result
}

/** Behaviour every `Store` must share (devices and the server). Run it against each backend. */
export function storeContract(name: string, createStore: () => Store) {
  describe(`${name} store contract`, () => {
    test('a committed transaction appends its events, updates projections and notifies', async () => {
      const store = createStore()
      const changes: string[][] = []
      store.subscribe((change) => changes.push(change.events.map((e) => e.id)))

      const { result, events } = await store.transaction(async (tx) => {
        await tx.append(settingChanged('appearance.theme', 'light'))
        await tx.append(settingChanged('appearance.theme', 'dark'))
        return (await tx.get('settings', 'appearance.theme'))?.value
      })

      expect(result).toBe('dark')
      expect(await store.get('settings', 'appearance.theme')).toEqual({
        id: 'appearance.theme',
        value: 'dark',
      })
      expect((await store.events()).map((e) => e.id)).toEqual(events.map((e) => e.id))
      expect(changes).toEqual([events.map((e) => e.id)])
    })

    test('a failed or dry-run transaction leaves no events and no changes', async () => {
      const store = createStore()
      await store.transaction(async (tx) =>
        tx.append(settingChanged('general.weekStart', 'monday')),
      )
      const before = { rows: await store.all('settings'), events: await store.events() }

      await expect(
        store.transaction(async (tx) => {
          await tx.append(settingChanged('general.weekStart', 'sunday'))
          throw new Error('boom')
        }),
      ).rejects.toThrow('boom')
      const dryRun = await store.transaction(
        async (tx) => tx.append(settingChanged('general.weekStart', 'saturday')),
        { dryRun: true },
      )

      expect(dryRun.events).toHaveLength(1)
      expect(await store.all('settings')).toEqual(before.rows)
      expect(await store.events()).toEqual(before.events)
    })

    test('an event written by an older version is kept as written and projected as the current one', async () => {
      const store = createStore()

      await store.transaction(async (tx) => tx.append(deckCreatedV1()))
      expect(await store.events()).toMatchObject([{ version: 1 }])
      expect(await store.get('decks', 'deck-1')).toMatchObject({
        settings: { newPerDay: 5, learningSteps: null, fsrsWeights: null },
      })

      // A store rebuilt from that log reads it the same way.
      const copy = createStore()
      await copy.transaction(async (tx) => {
        for (const event of await store.events()) await tx.append(event)
      })
      expect(await copy.get('decks', 'deck-1')).toEqual(await store.get('decks', 'deck-1'))
    })

    test('where finds rows by an indexed field, inside and outside a transaction', async () => {
      const store = createStore()
      await store.transaction(async (tx) => {
        await tx.append(deckCreatedV1())
        expect(await tx.where('decks', 'parentId', null)).toHaveLength(1)
      })

      expect((await store.where('decks', 'parentId', null)).map((d) => d.id)).toEqual(['deck-1'])
      expect(await store.where('decks', 'parentId', 'other')).toEqual([])
    })

    test('a transaction may await other work, such as the other store, between its writes', async () => {
      const store = createStore()
      const other = createStore()
      await other.transaction(async (tx) =>
        tx.append(settingChanged('general.weekStart', 'sunday')),
      )

      await store.transaction(async (tx) => {
        await tx.append(settingChanged('appearance.theme', 'dark'))
        await Promise.resolve()
        const weekStart = (await other.get('settings', 'general.weekStart'))?.value
        await tx.append(settingChanged('general.weekStart', String(weekStart)))
      })

      expect((await store.all('settings')).map((row) => row.value).toSorted()).toEqual([
        'dark',
        'sunday',
      ])
    })

    test('rebuilding projections reruns them from the log; readers see the old tables until then', async () => {
      const store = createStore()
      await store.transaction(async (tx) => {
        await tx.append(deckCreatedV1())
        await tx.append(settingChanged('appearance.theme', 'dark'))
      })
      const before = await tablesOf(store)

      const rebuilding = store.rebuildProjections(projections.map((projection) => projection.name))
      expect(await store.get('decks', 'deck-1')).toEqual(before.decks![0])
      await rebuilding

      expect(await tablesOf(store)).toEqual(before)
    })

    test('a partial rebuild rebuilds only the named projections, records their versions and reports progress', async () => {
      const store = createStore()
      await store.transaction(async (tx) => {
        await tx.append(deckCreatedV1())
        await tx.append(settingChanged('appearance.theme', 'dark'))
      })
      const before = await tablesOf(store)
      const progress: number[] = []

      await store.rebuildProjections(['settings'], {
        onProgress: ({ done, total }) => progress.push(done / total),
      })

      expect(await tablesOf(store)).toEqual(before)
      expect(progress.at(-1)).toBe(1)
      const versions = await store.projectionVersions()
      for (const projection of projections)
        expect(versions[projection.name]).toBe(projection.version)
    })

    test('a listener that throws neither fails the commit nor silences the others', async () => {
      const store = createStore()
      const heard: number[] = []
      store.subscribe(() => {
        throw new Error('broken listener')
      })
      store.subscribe((change) => heard.push(change.events.length))

      await store.transaction(async (tx) => tx.append(settingChanged('appearance.theme', 'dark')))

      expect(heard).toEqual([1])
      expect(await store.get('settings', 'appearance.theme')).toMatchObject({ value: 'dark' })
    })

    test('lastHlc is the highest timestamp in the log, whatever the append order', async () => {
      const store = createStore()
      const later = settingChanged('appearance.theme', 'dark')
      const earlier = settingChanged('general.weekStart', 'sunday')
      earlier.meta.hlc = '000000000000000:00001:device-0'

      await store.transaction(async (tx) => {
        await tx.append(later)
        await tx.append(earlier)
      })

      expect(await store.lastHlc()).toBe(later.meta.hlc)
    })

    test('an invalid event is rejected and nothing is written', async () => {
      const store = createStore()
      const invalid = { ...settingChanged('', 'dark') }

      await expect(store.transaction(async (tx) => tx.append(invalid))).rejects.toThrow(
        'Invalid SettingChanged data',
      )
      expect(await store.all('settings')).toEqual([])
      expect(await store.events()).toEqual([])
    })
  })
}

/**
 * What a device's store adds (outbox, meta, rebases, rebuilds, backups). `reopen` opens a second
 * instance on the same storage, as an app restart does.
 */
export function deviceStoreContract(
  name: string,
  createStore: () => DeviceStore,
  reopen: (store: DeviceStore) => DeviceStore,
) {
  describe(`${name} device store contract`, () => {
    test('rebuild replaces events, tables, outbox and meta from the current contents, all or nothing', async () => {
      const store = createStore()
      await store.transaction(async (tx) => {
        await tx.append(settingChanged('appearance.theme', 'dark'))
        tx.enqueue({ run: 1 })
      })
      await store.setMeta('sync', { base: 1 })
      const resets: boolean[] = []
      store.subscribe((change) => resets.push(change.reset === true))

      await store.rebuild((current) => ({
        events: [settingChanged('general.weekStart', 'sunday')],
        outbox: [...current.outbox, { run: 2 }],
        meta: { ...current.meta, other: true },
      }))
      expect(await store.all('settings')).toEqual([{ id: 'general.weekStart', value: 'sunday' }])
      expect(await store.events()).toHaveLength(1)
      expect(await store.outbox()).toEqual([{ run: 1 }, { run: 2 }])
      expect(await store.meta('sync')).toEqual({ base: 1 })

      await expect(
        store.rebuild(() => ({ events: [settingChanged('', 'broken')], outbox: [], meta: {} })),
      ).rejects.toThrow('Invalid SettingChanged data')
      expect(await store.all('settings')).toEqual([{ id: 'general.weekStart', value: 'sunday' }])
      expect(await store.outbox()).toEqual([{ run: 1 }, { run: 2 }])
      expect(await store.meta('other')).toBe(true)
      expect(resets).toEqual([true])
    })

    test('the outbox commits and rolls back with its transaction', async () => {
      const store = createStore()
      await store.transaction(async (tx) => {
        await tx.append(settingChanged('appearance.theme', 'dark'))
        tx.enqueue({ run: 'kept' })
      })
      await expect(
        store.transaction(async (tx) => {
          tx.enqueue({ run: 'failed' })
          throw new Error('boom')
        }),
      ).rejects.toThrow('boom')
      await store.transaction(async (tx) => tx.enqueue({ run: 'dry' }), { dryRun: true })

      expect(await store.outbox()).toEqual([{ run: 'kept' }])
      await store.setMeta('gone', 1)
      await store.setMeta('gone', undefined)
      expect(await store.meta('gone')).toBeUndefined()
    })

    test('acceptPushed sets the seq of pushed events and clears their outbox entries, in place', async () => {
      const store = createStore()
      const pushed = settingChanged('appearance.theme', 'dark')
      await store.transaction(async (tx) => {
        await tx.append(pushed)
        tx.enqueue({ runId: 'pushed-run' })
      })
      await store.transaction(async (tx) => {
        await tx.append(settingChanged('general.weekStart', 'sunday'))
        tx.enqueue({ runId: 'later-run' })
      })

      await store.acceptPushed([{ ...pushed, seq: 7 }], {
        runIds: ['pushed-run'],
        meta: { sync: { base: 7 } },
      })

      expect((await store.events()).map((e) => e.seq)).toEqual([7, null])
      expect(await store.outbox()).toEqual([{ runId: 'later-run' }])
      expect(await store.meta('sync')).toEqual({ base: 7 })
      expect(await store.all('settings')).toHaveLength(2)
    })

    test('base tables follow the confirmed events; a rebase rewrites only what differs', async () => {
      const store = createStore()
      const first = settingChanged('appearance.theme', 'dark')
      const mine = settingChanged('general.weekStart', 'sunday')
      const kept = settingChanged('general.dayStart', '05:00')
      await store.transaction(async (tx) => {
        await tx.append(first)
        tx.enqueue({ runId: 'first' })
      })
      await store.acceptPushed([confirmed(first, 1)], { runIds: ['first'] })
      for (const event of [mine, kept]) await store.transaction(async (tx) => tx.append(event))
      expect(await store.base().all('settings')).toMatchObject([{ value: 'dark' }])

      // Another device's change arrives. The rebase drops `mine` and replays `kept`.
      const theirs = confirmed(settingChanged('appearance.theme', 'light'), 2)
      const replayed = { ...kept, id: 'replayed' }
      const scratch = store.scratch()
      expect(await scratch.get('settings', 'appearance.theme')).toMatchObject({ value: 'dark' })
      await scratch.transaction(async (tx) => {
        await tx.append(theirs)
        await tx.append(replayed)
      })
      await store.rebase(
        (current) => ({
          remote: [theirs],
          fromScratch: false,
          local: [replayed],
          outbox: current.outbox,
          meta: { sync: { base: 2 } },
        }),
        { scratch },
      )

      expect((await store.events()).map((e) => [e.id, e.seq])).toEqual([
        [first.id, 1],
        [theirs.id, 2],
        ['replayed', null],
      ])
      // The dropped change is gone: its row went back to the base.
      expect((await tablesOf(store)).settings).toEqual([
        { id: 'appearance.theme', value: 'light' },
        { id: 'general.dayStart', value: '05:00' },
      ])
      expect(await store.base().all('settings')).toEqual([
        { id: 'appearance.theme', value: 'light' },
      ])
      expect(await store.meta('sync')).toEqual({ base: 2 })
    })

    test('after a restart, a rebase that drops a pending change still leaves none of it', async () => {
      const before = createStore()
      const first = settingChanged('appearance.theme', 'dark')
      await before.transaction(async (tx) => tx.append(first))
      await before.acceptPushed([confirmed(first, 1)], { runIds: [] })
      await before.transaction(async (tx) =>
        tx.append(settingChanged('general.weekStart', 'sunday')),
      )

      const store = reopen(before)
      const theirs = confirmed(settingChanged('appearance.theme', 'light'), 2)
      const scratch = store.scratch()
      await scratch.transaction(async (tx) => tx.append(theirs))
      await store.rebase(
        (current) => ({
          remote: [theirs],
          fromScratch: false,
          local: [],
          outbox: [],
          meta: current.meta,
        }),
        { scratch },
      )

      expect(await store.all('settings')).toEqual([{ id: 'appearance.theme', value: 'light' }])
      expect(await store.events()).toHaveLength(2)
    })

    test('a very large log rebuilds', async () => {
      const store = createStore()
      const events = Array.from({ length: 150_000 }, (_, i) =>
        confirmed(settingChanged('appearance.theme', i % 2 ? 'dark' : 'light'), i + 1),
      )

      await store.rebuild(() => ({ events, outbox: [], meta: {} }))

      expect(await store.events()).toHaveLength(150_000)
      expect(await store.base().all('settings')).toEqual([
        { id: 'appearance.theme', value: 'dark' },
      ])
    }, 30_000)

    test('backups keep a copy of events and outbox, taken atomically with a rebuild', async () => {
      const store = createStore()
      await store.transaction(async (tx) => {
        await tx.append(settingChanged('appearance.theme', 'dark'))
        tx.enqueue({ run: 'mine' })
      })

      await store.rebuild(() => ({ events: [], outbox: [], meta: {} }), {
        backup: { id: 'before-discard', at: 100 },
      })
      await store.backup({ id: 'empty', at: 200 })

      expect(await store.backups()).toEqual([
        { id: 'before-discard', at: 100 },
        { id: 'empty', at: 200 },
      ])
      expect(await store.readBackup('before-discard')).toMatchObject({
        events: [{ type: 'SettingChanged' }],
        outbox: [{ run: 'mine' }],
      })
      await store.deleteBackup('before-discard')
      expect((await store.backups()).map((b) => b.id)).toEqual(['empty'])
      expect(await store.contents()).toEqual({ events: [], outbox: [], meta: {} })
    })
  })
}
