/**
 * The storage contract every backend passes (`Store`, `DeviceStore` in core): run
 * `storeContract` and `deviceStoreContract` against a backend in its own test file. Needs
 * `vitest` and `fast-check`, which the backend's tests provide.
 */
import {
  eventCatalog,
  newOrderKey,
  presetSettings,
  projections,
  tableNames,
  type DeviceStore,
  type EventType,
  type KeikoEvent,
  type Projection,
  type Store,
  type StoredEvent,
} from '@keiko/core'
import * as fc from 'fast-check'
import { afterEach, describe, expect, test } from 'vitest'

/** What a contract test may ask of a new store: other projections (to make one fail, say). */
export interface ContractStoreOptions {
  projections?: readonly Projection[]
}

/** How the suite gets stores from a backend. Openers may be async (IndexedDB opens are). */
export interface ContractBackend<S extends Store = Store> {
  /** A new, empty store. */
  create(options?: ContractStoreOptions): S | Promise<S>
  /** After each test: delete what the test created (test databases, files). */
  cleanup?(): void | Promise<void>
}

export interface DeviceContractBackend extends ContractBackend<DeviceStore> {
  /** A second instance on the same storage, as an app restart opens it again. */
  reopen(store: DeviceStore): DeviceStore | Promise<DeviceStore>
  /**
   * How many events "a very large log rebuilds" uses: 150,000 by default, past the ~125k items
   * spreading an array runs out of stack at. A store that pages everything it writes may pass
   * fewer, enough to cross its pages many times, when storing that many is slow under test only.
   */
  largeLog?: number
}

/** Every staged event, page by page (as a backend must serve them). */
async function allStaged(store: DeviceStore) {
  const events: StoredEvent[] = []
  for (;;) {
    const last = events.at(-1)?.seq
    const page = await store.staged(last == null ? { limit: 2 } : { after: last, limit: 2 })
    events.push(...page)
    if (page.length < 2) return events
  }
}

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
      index: 0,
    },
  }
}

/** A deck, with every study setting unset but its new-card limit. */
function deckCreated(): StoredEvent {
  const settings = Object.fromEntries(
    Object.keys(presetSettings.shape).map((key) => [key, key === 'newPerDay' ? 5 : null]),
  )
  return {
    id: 'event-deck-1',
    seq: 1,
    epoch: 'epoch-1',
    type: 'DeckCreated',
    version: eventCatalog.DeckCreated.version,
    entity: { kind: 'deck', id: 'deck-1' },
    data: {
      deck: {
        name: 'A deck',
        color: 'blue',
        parentId: null,
        presetId: null,
        settings: { ...settings, inheritFromParent: false },
        createdAt: 0,
      },
    },
    meta: {
      commandId: 'deck.create',
      commandRunId: 'run-deck',
      actor: 'user',
      deviceId: 'device-1',
      hlc: '000000000000000:00000:device-1',
      index: 0,
    },
  }
}

/** A review as version 1 wrote it, before reviews carried their UTC offset and `scheduled`. */
function reviewRecordedV1(): StoredEvent {
  const {
    utcOffset: _utcOffset,
    scheduled: _scheduled,
    ...data
  } = reviewRecorded('card-1', 'review-1', 5).data as Record<string, unknown>
  return { ...reviewRecorded('card-1', 'review-1', 5), version: 1, data }
}

const confirmed = (event: KeikoEvent, seq: number): KeikoEvent => ({ ...event, seq })

const hlcAt = (ms: number) => `${String(ms).padStart(15, '0')}:00000:device-1`

/** An event of `type` about `entityId`, at the current version. */
function eventOf(type: EventType, entityId: string, data: unknown, hlc = hlcAt(++n)): KeikoEvent {
  n++
  const definition = eventCatalog[type]
  return {
    id: `event-${n}`,
    seq: null,
    epoch: 'epoch-1',
    type,
    version: definition.version,
    entity: { kind: definition.entity, id: entityId },
    data,
    meta: {
      commandId: 'contract',
      commandRunId: `run-${n}`,
      actor: 'user',
      deviceId: 'device-1',
      hlc,
      index: 0,
    },
  } as KeikoEvent
}

function cardCreated(
  cardId: string,
  deckId: string,
  { hlc = hlcAt(++n), position = 0, suspended = false } = {},
) {
  const card = {
    noteId: `note-${cardId}`,
    deckId,
    slot: 'card1',
    flag: null,
    suspended,
    buriedUntil: null,
    createdAt: 0,
  }
  return eventOf('CardCreated', cardId, { card, position }, hlc)
}

const cardMoved = (cardId: string, deckId: string, previous: string) =>
  eventOf('CardMoved', cardId, { deckId, previous })

const reviewRecorded = (cardId: string, reviewId: string, at: number) =>
  eventOf('ReviewRecorded', cardId, {
    reviewId,
    sessionId: 'session-1',
    rating: 'good',
    at,
    durationMs: 1000,
    revealMs: 500,
    position: 1,
    panelsOpened: [],
    previousState: 'new',
    utcOffset: 0,
    scheduled: true,
  })

const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id)

/** By value, then id: strings by UTF-16 code units, as JavaScript's `<` compares them. */
const byValueThenId =
  <R extends { id: string }>(value: (row: R) => string | number) =>
  (a: R, b: R) =>
    value(a) < value(b) ? -1 : value(a) > value(b) ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0

/** Where card-1 shows up by deck, through the cards and new-card indexes. */
const reads = async (tables: Pick<Store, 'where' | 'range'>) => ({
  a: ids(await tables.where('cards', 'deckId', 'deck-a')),
  b: ids(await tables.where('cards', 'deckId', 'deck-b')),
  newInB: ids(await tables.range('schedules', 'deckNew', { prefix: 'deck-b' })),
  newInA: ids(await tables.range('schedules', 'deckNew', { prefix: 'deck-a' })),
})

/** Every table's rows, sorted by id, for comparing two stores. */
async function tablesOf(store: Pick<Store, 'all'>) {
  const result: Record<string, unknown[]> = {}
  for (const table of tableNames) {
    result[table] = (await store.all(table)).toSorted((a, b) => (a.id < b.id ? -1 : 1))
  }
  return result
}

/** Behaviour every `Store` must share (devices and the server). Run it against each backend. */
export function storeContract(name: string, backend: ContractBackend) {
  const createStore = async (options?: ContractStoreOptions) => backend.create(options)
  describe(`${name} store contract`, () => {
    afterEach(async () => backend.cleanup?.())

    test('a committed transaction appends its events, updates projections and notifies', async () => {
      const store = await createStore()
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

    test('a failed or dry-run transaction leaves no events and no changes, and notifies no one', async () => {
      const store = await createStore()
      await store.transaction(async (tx) =>
        tx.append(settingChanged('general.weekStart', 'monday')),
      )
      const before = { rows: await store.all('settings'), events: await store.events() }
      let notified = 0
      store.subscribe(() => notified++)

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
      expect(notified).toBe(0)
    })

    test('range reads an ordered index by value then id, after a prefix, by pages; nulls are left out', async () => {
      // Ids from characters whose UTF-16 order differs from code point order (the emoji).
      const id = fc.string({
        unit: fc.constantFrom('a', 'B', 'z', 'é', '\u{1F600}', '\uFFFD'),
        minLength: 1,
        maxLength: 3,
      })
      const card = fc.record({
        id,
        deck: fc.constantFrom('deck-a', 'deck-b'),
        run: fc.integer({ min: 1, max: 3 }),
        position: fc.integer({ min: 0, max: 2 }),
        suspended: fc.boolean(),
        reviewedAt: fc.option(fc.integer({ min: 0, max: 3 })),
      })
      await fc.assert(
        fc.asyncProperty(
          fc.uniqueArray(card, { selector: (c) => c.id, maxLength: 12 }),
          fc.integer({ min: 1, max: 4 }),
          async (cards, pageSize) => {
            const store = await createStore()
            await store.transaction(async (tx) => {
              for (const c of cards) {
                const hlc = hlcAt(c.run)
                await tx.append(
                  cardCreated(c.id, c.deck, { hlc, position: c.position, suspended: c.suspended }),
                )
                if (c.reviewedAt !== null) {
                  await tx.append(reviewRecorded(c.id, `r${c.id}`, c.reviewedAt))
                }
              }
            })
            const paged = async (
              read: (after?: {
                value: string | number
                id: string
              }) => Promise<{ id: string; value: string | number }[]>,
            ) => {
              const rows: string[] = []
              let after: { value: string | number; id: string } | undefined
              for (;;) {
                const page = await read(after)
                rows.push(...ids(page))
                const last = page.at(-1)
                if (page.length < pageSize || !last) return rows
                after = { value: last.value, id: last.id }
              }
            }

            // New cards: not suspended, never reviewed, per deck, in creation order.
            for (const deck of ['deck-a', 'deck-b']) {
              const expected = cards
                .filter((c) => c.deck === deck && !c.suspended && c.reviewedAt === null)
                .map((c) => ({ id: c.id, key: newOrderKey(hlcAt(c.run), c.position) }))
                .toSorted(byValueThenId((c) => c.key))
              const actual = await paged(async (after) =>
                (
                  await store.range('schedules', 'deckNew', {
                    prefix: deck,
                    limit: pageSize,
                    ...(after ? { after } : {}),
                  })
                ).map((row) => ({ id: row.id, value: row.newOrder! })),
              )
              expect(actual).toEqual(ids(expected))
            }
            // Reviews in [1, 3), by time.
            const reviews = cards
              .filter((c) => c.reviewedAt !== null && c.reviewedAt >= 1 && c.reviewedAt < 3)
              .map((c) => ({ id: `r${c.id}`, at: c.reviewedAt! }))
              .toSorted(byValueThenId((r) => r.at))
            const actual = await paged(async (after) =>
              (
                await store.range('reviews', 'at', {
                  from: 1,
                  to: 3,
                  limit: pageSize,
                  ...(after ? { after } : {}),
                })
              ).map((row) => ({ id: row.id, value: row.at })),
            )
            expect(actual).toEqual(ids(reviews))
          },
        ),
        { numRuns: 60 },
      )
    })

    test('transactions run one at a time and read their own writes, indexed fields included', async () => {
      const store = await createStore()
      // Read-then-write transactions started together: none loses another's update.
      const bump = () =>
        store.transaction(async (tx) => {
          const count = Number((await tx.get('settings', 'appearance.theme'))?.value ?? 0)
          await Promise.resolve()
          await tx.append(settingChanged('appearance.theme', String(count + 1)))
        })
      await Promise.all([bump(), bump(), bump()])
      expect(await store.get('settings', 'appearance.theme')).toMatchObject({ value: '3' })

      // A field an index covers changes within the transaction: reads follow the new value.
      const moved = { a: [], b: ['card-1'], newInB: ['card-1'], newInA: [] }
      await store.transaction(async (tx) => {
        await tx.append(cardCreated('card-1', 'deck-a'))
        await tx.append(cardMoved('card-1', 'deck-b', 'deck-a'))
        expect(await reads(tx)).toEqual(moved)
      })
      expect(await reads(store)).toEqual(moved)
    })

    test('an event written by an older version is kept as written and projected as the current one', async () => {
      const store = await createStore()

      await store.transaction(async (tx) => tx.append(reviewRecordedV1()))
      expect(await store.events()).toMatchObject([{ version: 1 }])
      expect(await store.get('reviews', 'review-1')).toMatchObject({
        utcOffset: 0,
        scheduled: true,
      })

      // A store rebuilt from that log reads it the same way.
      const copy = await createStore()
      await copy.transaction(async (tx) => {
        for (const event of await store.events()) await tx.append(event)
      })
      expect(await copy.get('reviews', 'review-1')).toEqual(await store.get('reviews', 'review-1'))
    })

    test('getMany reads rows by id in the order asked, inside and outside a transaction', async () => {
      const store = await createStore()
      await store.transaction(async (tx) => tx.append(settingChanged('appearance.theme', 'dark')))
      const keys = ['general.dayStart', 'appearance.theme', 'missing', 'appearance.theme']

      await store.transaction(async (tx) => {
        await tx.append(settingChanged('general.dayStart', '4'))
        // Its own write and a committed row, in one read.
        expect((await tx.getMany('settings', keys)).map((row) => row?.value)).toEqual([
          '4',
          'dark',
          undefined,
          'dark',
        ])
      })

      expect((await store.getMany('settings', keys)).map((row) => row?.value)).toEqual([
        '4',
        'dark',
        undefined,
        'dark',
      ])
      expect(await store.getMany('settings', [])).toEqual([])
    })

    test('where finds rows by an indexed field, inside and outside a transaction', async () => {
      const store = await createStore()
      await store.transaction(async (tx) => {
        await tx.append(deckCreated())
        expect(await tx.where('decks', 'parentId', null)).toHaveLength(1)
      })

      expect((await store.where('decks', 'parentId', null)).map((d) => d.id)).toEqual(['deck-1'])
      expect(await store.where('decks', 'parentId', 'other')).toEqual([])
    })

    test('a read made while a transaction is open waits for its end, then sees all of it or none', async () => {
      const store = await createStore()
      const values = async () =>
        (await store.getMany('settings', ['appearance.theme', 'general.weekStart'])).map(
          (row) => row?.value,
        )
      // Started between the transaction's writes (as a query reaches a device mid-run), not
      // awaited inside it: it would wait for the transaction it's in.
      let during: Promise<unknown> | undefined
      await store.transaction(async (tx) => {
        await tx.append(settingChanged('appearance.theme', 'dark'))
        during = values()
        await Promise.resolve()
        await tx.append(settingChanged('general.weekStart', 'sunday'))
      })
      expect(await during).toEqual(['dark', 'sunday'])

      let failed: Promise<unknown> | undefined
      await expect(
        store.transaction(async (tx) => {
          await tx.append(settingChanged('appearance.theme', 'light'))
          failed = values()
          throw new Error('failed')
        }),
      ).rejects.toThrow('failed')
      expect(await failed).toEqual(['dark', 'sunday'])
    })

    test('a transaction may await other work, such as the other store, between its writes', async () => {
      const store = await createStore()
      const other = await createStore()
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

    test('a rebuild is built aside and switched in one step; a failed one changes nothing', async () => {
      // The settings projection, as a new app version might change it: values upper-cased.
      let mode: 'current' | 'upgraded' | 'broken' = 'current'
      const settings = projections.find((projection) => projection.name === 'settings')!
      const changing: Projection = {
        ...settings,
        async apply(event, tables) {
          if (mode === 'broken') throw new Error('broken projection')
          if (mode === 'current' || event.type !== 'SettingChanged') {
            return settings.apply(event, tables)
          }
          const value = String(event.data.value).toUpperCase()
          return settings.apply({ ...event, data: { ...event.data, value } }, tables)
        },
      }
      const store = await createStore({
        projections: projections.map((projection) =>
          projection.name === 'settings' ? changing : projection,
        ),
      })
      await store.transaction(async (tx) => {
        await tx.append(deckCreated())
        await tx.append(settingChanged('appearance.theme', 'dark'))
        await tx.append(settingChanged('general.weekStart', 'sunday'))
      })
      const before = await tablesOf(store)
      const values = async () =>
        (await store.all('settings')).map((row) => String(row.value)).toSorted()

      mode = 'broken'
      await expect(store.rebuildProjections(['settings'])).rejects.toThrow('broken projection')
      expect(await tablesOf(store)).toEqual(before)

      // Meanwhile, readers see whole tables (old or new, never half-built), and a transaction
      // waits for the switch: its change lands in the new tables.
      mode = 'upgraded'
      let during: Promise<string[]> | undefined
      let committing: Promise<unknown> | undefined
      await store.rebuildProjections(['settings'], {
        onProgress: () => {
          during ??= values()
          committing ??= store.transaction(async (tx) =>
            tx.append(settingChanged('general.dayStart', 'early')),
          )
        },
      })
      await committing
      expect([
        ['dark', 'sunday'],
        ['DARK', 'SUNDAY'],
      ]).toContainEqual(await during)
      expect(await values()).toEqual(['DARK', 'EARLY', 'SUNDAY'])
      expect((await tablesOf(store)).decks).toEqual(before.decks)
    })

    test('a partial rebuild rebuilds only the named projections, records their versions and reports progress', async () => {
      const store = await createStore()
      await store.transaction(async (tx) => {
        await tx.append(deckCreated())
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
      const store = await createStore()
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
      const store = await createStore()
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
      const store = await createStore()
      const invalid = { ...settingChanged('', 'dark') }

      await expect(store.transaction(async (tx) => tx.append(invalid))).rejects.toThrow(
        'Invalid SettingChanged data',
      )
      expect(await store.all('settings')).toEqual([])
      expect(await store.events()).toEqual([])

      // An event id already stored, or appended twice in one transaction, is refused too.
      const stored = settingChanged('appearance.theme', 'dark')
      await store.transaction(async (tx) => tx.append(stored))
      for (const twice of [[stored], [settingChanged('general.weekStart', 'x'), stored]]) {
        await expect(
          store.transaction(async (tx) => {
            for (const event of twice) await tx.append({ ...event, data: { ...event.data } })
          }),
        ).rejects.toThrow(stored.id)
      }
      const fresh = settingChanged('general.dayStart', '05:00')
      await expect(
        store.transaction(async (tx) => {
          await tx.append(fresh)
          await tx.append(fresh)
        }),
      ).rejects.toThrow(fresh.id)
      expect(await store.events()).toHaveLength(1)
      expect(await store.all('settings')).toEqual([{ id: 'appearance.theme', value: 'dark' }])
    })

    test('text with a NUL or an unpaired surrogate is refused, anywhere in the event', async () => {
      const store = await createStore()
      const pair = 'card \ud83c\udccf'
      for (const bad of ['a\0b', 'a\ud83c', '\udccf b']) {
        const inData = settingChanged('appearance.theme', bad)
        const inMeta = {
          ...settingChanged('appearance.theme', pair),
          meta: { ...inData.meta, deviceId: bad },
        }
        for (const event of [inData, inMeta]) {
          await expect(store.transaction(async (tx) => tx.append(event))).rejects.toThrow('NUL')
        }
      }
      expect(await store.events()).toEqual([])

      // A well-formed pair (an emoji) is kept as written.
      await store.transaction(async (tx) => tx.append(settingChanged('appearance.theme', pair)))
      expect(await store.get('settings', 'appearance.theme')).toEqual({
        id: 'appearance.theme',
        value: pair,
      })
    })
  })
}

/**
 * What a device's store adds (outbox, meta, rebases, rebuilds, backups). `reopen` opens a second
 * instance on the same storage, as an app restart does.
 */
export function deviceStoreContract(name: string, backend: DeviceContractBackend) {
  const createStore = async (options?: ContractStoreOptions) => backend.create(options)
  const reopen = async (store: DeviceStore) => backend.reopen(store)
  describe(`${name} device store contract`, () => {
    afterEach(async () => backend.cleanup?.())

    test('rebuild replaces events, tables, outbox and meta from the current contents, all or nothing', async () => {
      const store = await createStore()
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
      const store = await createStore()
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
      const store = await createStore()
      const pushed = settingChanged('appearance.theme', 'dark')
      await store.transaction(async (tx) => {
        await tx.append(pushed)
        tx.enqueue({ runId: 'pushed-run' })
      })
      await store.transaction(async (tx) => {
        await tx.append(settingChanged('general.weekStart', 'sunday'))
        tx.enqueue({ runId: 'later-run' })
      })

      // Only the oldest pending runs and events, in order: nothing changes otherwise.
      const later = (await store.events())[1]!
      await expect(
        store.acceptPushed([{ ...later, seq: 7 }], { runIds: ['later-run'] }),
      ).rejects.toThrow(Error)
      expect((await store.events()).map((e) => e.seq)).toEqual([null, null])

      await store.acceptPushed([{ ...pushed, seq: 7 }], {
        runIds: ['pushed-run'],
        meta: { sync: { base: 7 } },
      })

      expect((await store.events()).map((e) => e.seq)).toEqual([7, null])
      expect(await store.outbox()).toEqual([{ runId: 'later-run' }])
      expect(await store.meta('sync')).toEqual({ base: 7 })
      expect(await store.all('settings')).toHaveLength(2)
    })

    test('reads by id follow every change: a commit, a rebuild and a rebase', async () => {
      const store = await createStore()
      const value = async (key: string) => (await store.get('settings', key))?.value
      const values = async (...keys: string[]) =>
        (await store.getMany('settings', keys)).map((row) => row?.value)
      // Read before they exist, as a screen would.
      expect(await values('appearance.theme', 'general.weekStart')).toEqual([undefined, undefined])
      expect(await store.base().get('settings', 'appearance.theme')).toBeUndefined()

      const first = settingChanged('appearance.theme', 'dark')
      await store.transaction(async (tx) => {
        await tx.append(first)
        tx.enqueue({ runId: 'first' })
      })
      await store.acceptPushed([confirmed(first, 1)], { runIds: ['first'] })
      const mine = settingChanged('general.weekStart', 'sunday')
      await store.transaction(async (tx) => tx.append(mine))
      expect(await values('appearance.theme', 'general.weekStart')).toEqual(['dark', 'sunday'])
      expect(await store.base().get('settings', 'appearance.theme')).toMatchObject({
        value: 'dark',
      })
      // A row read is the caller's: changing it changes nothing stored.
      const read = (await store.get('settings', 'appearance.theme'))!
      read.value = 'changed'
      expect(await value('appearance.theme')).toBe('dark')

      await store.rebuildProjections(['settings'])
      expect(await values('appearance.theme', 'general.weekStart')).toEqual(['dark', 'sunday'])

      // Another device's change arrives; the rebase drops `mine`.
      const scratch = store.scratch()
      await scratch.transaction(async (tx) =>
        tx.append(confirmed(settingChanged('appearance.theme', 'light'), 2)),
      )
      await store.rebase(
        (current) => ({ fromScratch: false, outbox: current.outbox, meta: { sync: { base: 2 } } }),
        { scratch },
      )
      expect(await values('appearance.theme', 'general.weekStart')).toEqual(['light', undefined])
      expect(await store.base().get('settings', 'appearance.theme')).toMatchObject({
        value: 'light',
      })
    })

    test('base tables follow the confirmed events; a rebase rewrites only what differs', async () => {
      const store = await createStore()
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
        (current) => ({ fromScratch: false, outbox: current.outbox, meta: { sync: { base: 2 } } }),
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

    test('a rebase on the staged server state takes the stage, with pending changes replayed on top', async () => {
      const store = await createStore()
      const first = settingChanged('appearance.theme', 'dark')
      await store.transaction(async (tx) => tx.append(first))
      await store.acceptPushed([confirmed(first, 1)], { runIds: [] })
      const mine = settingChanged('general.weekStart', 'sunday')
      await store.transaction(async (tx) => {
        await tx.append(mine)
        tx.enqueue({ runId: 'mine' })
      })
      // Enough to be built aside, by pages, where a backend does that.
      const staged = Array.from({ length: 40 }, (_, i) =>
        confirmed(settingChanged(`staged.${i}`, `v${i}`), i + 2),
      )
      await store.stage(staged)

      const scratch = await store.stagedScratch()
      expect(await scratch.get('settings', 'staged.39')).toEqual({ id: 'staged.39', value: 'v39' })
      expect(await scratch.get('settings', 'general.weekStart')).toBeUndefined()
      const replayed = { ...mine, id: 'replayed' }
      await scratch.transaction(async (tx) => tx.append(replayed))
      await store.rebase(
        (current) => ({ fromScratch: false, outbox: current.outbox, meta: { sync: { base: 41 } } }),
        { scratch },
      )

      // As a store that took the same history step by step.
      const reference = await createStore()
      await reference.transaction(async (tx) => {
        for (const event of [first, ...staged, replayed]) await tx.append(event)
      })
      expect(await tablesOf(store)).toEqual(await tablesOf(reference))
      expect((await tablesOf(store.base())).settings).toHaveLength(41)
      expect((await store.events()).map((e) => [e.id, e.seq])).toEqual([
        [first.id, 1],
        ...staged.map((event) => [event.id, event.seq]),
        ['replayed', null],
      ])
      expect(await store.stageEnd()).toBeNull()
      expect(await store.outbox()).toEqual([{ runId: 'mine' }])
    })

    test('a rebase onto a new epoch’s staged history replaces the log and base tables', async () => {
      const store = await createStore()
      const old = settingChanged('appearance.theme', 'dark')
      await store.transaction(async (tx) => tx.append(old))
      await store.acceptPushed([confirmed(old, 1)], { runIds: [] })
      const staged = Array.from({ length: 40 }, (_, i) => ({
        ...confirmed(settingChanged(`staged.${i}`, `v${i}`), i + 1),
        epoch: 'epoch-2',
      }))
      await store.stage(staged)

      const scratch = await store.stagedScratch({ empty: true })
      expect(await scratch.get('settings', 'appearance.theme')).toBeUndefined()
      const mine = settingChanged('general.weekStart', 'sunday')
      await scratch.transaction(async (tx) => tx.append(mine))
      await store.rebase((current) => ({ fromScratch: true, outbox: [], meta: current.meta }), {
        scratch,
      })

      expect((await store.events()).map((e) => e.id)).toEqual([...ids(staged), mine.id])
      expect((await store.all('settings')).length).toBe(41)
      expect(await store.get('settings', 'appearance.theme')).toBeUndefined()
      expect((await tablesOf(store.base())).settings).toHaveLength(40)
      expect(await store.stageEnd()).toBeNull()
    })

    test('a log read by pages is confirmed in place, its tables kept and its base rebuilt', async () => {
      const store = await createStore()
      const events = Array.from({ length: 5 }, (_, i) => settingChanged(`key.${i}`, `v${i}`))
      for (const [i, event] of events.entries()) {
        await store.transaction(async (tx) => {
          await tx.append(event)
          tx.enqueue({ runId: `run-${i}` })
        })
      }
      await store.stage([confirmed(settingChanged('staged', 'x'), 1)])
      expect(ids(await store.log({ offset: 1, limit: 2 }))).toEqual(ids(events.slice(1, 3)))
      expect(await store.logSize()).toEqual({
        events: 5,
        outbox: events.map((_, i) => ({ runId: `run-${i}` })),
      })
      const tables = await tablesOf(store)

      await store.confirmLog(3, 'epoch-9', (current) => ({
        outbox: current.outbox.slice(3),
        meta: { sync: { base: 3 } },
      }))

      expect((await store.events()).map((e) => [e.id, e.seq, e.epoch])).toEqual([
        ...events.slice(0, 3).map((event, i) => [event.id, i + 1, 'epoch-9']),
        ...events.slice(3).map((event) => [event.id, null, event.epoch]),
      ])
      expect(await tablesOf(store)).toEqual(tables)
      expect((await store.base().all('settings')).map((row) => row.id)).toEqual([
        'key.0',
        'key.1',
        'key.2',
      ])
      expect(await store.outbox()).toEqual([{ runId: 'run-3' }, { runId: 'run-4' }])
      expect(await store.meta('sync')).toEqual({ base: 3 })
      expect(await store.stageEnd()).toBeNull()
    })

    test('after a restart, a rebase that drops a pending change still leaves none of it', async () => {
      const before = await createStore()
      const first = settingChanged('appearance.theme', 'dark')
      await before.transaction(async (tx) => tx.append(first))
      await before.acceptPushed([confirmed(first, 1)], { runIds: [] })
      await before.transaction(async (tx) =>
        tx.append(settingChanged('general.weekStart', 'sunday')),
      )

      const store = await reopen(before)
      const theirs = confirmed(settingChanged('appearance.theme', 'light'), 2)
      const scratch = store.scratch()
      await scratch.transaction(async (tx) => tx.append(theirs))
      await store.rebase((current) => ({ fromScratch: false, outbox: [], meta: current.meta }), {
        scratch,
      })

      expect(await store.all('settings')).toEqual([{ id: 'appearance.theme', value: 'light' }])
      expect(await store.events()).toHaveLength(2)
    })

    test('a very large log rebuilds', async () => {
      const store = await createStore()
      const size = backend.largeLog ?? 150_000
      const events = Array.from({ length: size }, (_, i) =>
        confirmed(settingChanged('appearance.theme', i % 2 ? 'dark' : 'light'), i + 1),
      )

      await store.rebuild(() => ({ events, outbox: [], meta: {} }))

      expect(await store.events()).toHaveLength(size)
      expect(await store.base().all('settings')).toEqual([
        { id: 'appearance.theme', value: 'dark' },
      ])
    }, 30_000)

    test('the stage keeps fetched events in order across a restart, until a rebase takes them', async () => {
      const store = await createStore()
      const fetched = [1, 2, 3].map((seq) =>
        confirmed(settingChanged('appearance.theme', `v${seq}`), seq),
      )
      await store.stage(fetched.slice(0, 2))
      // Each staged event follows the last one, with no gap, in its epoch.
      await expect(store.stage([fetched[0]!])).rejects.toThrow(Error)
      await expect(store.stage([{ ...fetched[2]!, seq: 4 }])).rejects.toThrow(Error)
      await expect(store.stage([{ ...fetched[2]!, epoch: 'epoch-2' }])).rejects.toThrow(Error)
      await store.stage([fetched[2]!])

      const reopened = await reopen(store)
      expect(ids(await allStaged(reopened))).toEqual(ids(fetched))
      expect(await reopened.stageEnd()).toEqual({ seq: 3, epoch: 'epoch-1' })
      expect(ids(await reopened.staged({ after: 1, limit: 1 }))).toEqual([fetched[1]!.id])

      // A rebase that applies the first two takes them off the stage, in the same step.
      const scratch = reopened.scratch()
      await scratch.transaction(async (tx) => {
        for (const event of fetched.slice(0, 2)) await tx.append(event)
      })
      await reopened.rebase((current) => ({ fromScratch: false, ...current }), { scratch })
      expect(ids(await allStaged(reopened))).toEqual([fetched[2]!.id])
      expect(await reopened.base().get('settings', 'appearance.theme')).toMatchObject({
        value: 'v2',
      })

      await reopened.clearStage()
      expect(await reopened.stageEnd()).toBeNull()
      // A rebuild replaces the history: the stage goes with it.
      await reopened.stage([fetched[2]!])
      await reopened.rebuild((current) => current)
      expect(await allStaged(reopened)).toEqual([])
    })

    test('a rebase commits exactly what its scratch store holds, all or nothing', async () => {
      const store = await createStore()
      const first = settingChanged('appearance.theme', 'dark')
      await store.transaction(async (tx) => {
        await tx.append(first)
        tx.enqueue({ runId: 'first' })
      })
      await store.acceptPushed([confirmed(first, 1)], { runIds: ['first'] })
      const mine = settingChanged('general.weekStart', 'sunday')
      await store.transaction(async (tx) => {
        await tx.append(mine)
        tx.enqueue({ runId: 'mine' })
      })
      const theirs = confirmed(settingChanged('appearance.theme', 'light'), 2)
      await store.stage([theirs])
      await store.setMeta('sync', { base: 1 })
      const snapshot = async () => ({
        contents: await store.contents(),
        tables: await tablesOf(store),
        base: await tablesOf(store.base()),
        stage: await allStaged(store),
      })
      const before = await snapshot()

      // The scratch store reads through to the base, and reads its own writes, indexed or not.
      const scratch = store.scratch()
      expect(await scratch.get('settings', 'general.weekStart')).toBeUndefined()
      const created = cardCreated('card-1', 'deck-a')
      const moved = cardMoved('card-1', 'deck-b', 'deck-a')
      await scratch.transaction(async (tx) => {
        await tx.append(theirs)
        await tx.append(created)
        await tx.append(moved)
      })
      expect(ids(await scratch.where('cards', 'deckId', 'deck-b'))).toEqual(['card-1'])
      expect(await scratch.range('schedules', 'deckNew', { prefix: 'deck-a' })).toEqual([])
      expect(await scratch.get('settings', 'appearance.theme')).toMatchObject({ value: 'light' })
      expect(await snapshot()).toEqual(before)

      await expect(
        store.rebase(
          () => {
            throw new Error('cancelled')
          },
          { scratch },
        ),
      ).rejects.toThrow('cancelled')
      expect(await snapshot()).toEqual(before)

      await store.rebase(
        () => ({ fromScratch: false, outbox: [{ runId: 'card' }], meta: { sync: { base: 2 } } }),
        { scratch, backup: { id: 'before', at: 1 } },
      )
      // The scratch store's pending events replace the old ones, which leave no trace.
      expect((await store.events()).map((e) => [e.id, e.seq])).toEqual([
        [first.id, 1],
        [theirs.id, 2],
        [created.id, null],
        [moved.id, null],
      ])
      expect((await tablesOf(store)).settings).toEqual([{ id: 'appearance.theme', value: 'light' }])
      expect(await store.get('cards', 'card-1')).toMatchObject({ deckId: 'deck-b' })
      expect(await store.base().get('cards', 'card-1')).toBeUndefined()
      expect(await allStaged(store)).toEqual([])
      // The backup holds the pending changes it replaced; the confirmed history is on the server.
      expect(await store.readBackup('before')).toEqual({
        events: [mine],
        outbox: [{ runId: 'mine' }],
      })

      // Onto a new epoch: the history and the base tables are replaced.
      const restarted = { ...confirmed(settingChanged('general.dayStart', '06:00'), 1) }
      restarted.epoch = 'epoch-2'
      const fresh = store.scratch({ empty: true })
      await fresh.transaction(async (tx) => tx.append(restarted))
      await store.rebase((current) => ({ fromScratch: true, outbox: [], meta: current.meta }), {
        scratch: fresh,
      })
      expect(ids(await store.events())).toEqual([restarted.id])
      const settingsNow = [{ id: 'general.dayStart', value: '06:00' }]
      expect((await tablesOf(store)).settings).toEqual(settingsNow)
      expect((await tablesOf(store.base())).settings).toEqual(settingsNow)
      expect(await store.all('cards')).toEqual([])
    })

    test('everything a device relies on survives a reopen', async () => {
      const store = await createStore()
      const first = settingChanged('appearance.theme', 'dark')
      await store.transaction(async (tx) => {
        await tx.append(first)
        tx.enqueue({ runId: 'first' })
      })
      await store.acceptPushed([confirmed(first, 1)], {
        runIds: ['first'],
        meta: { sync: { base: 1 } },
      })
      await store.transaction(async (tx) => {
        await tx.append(settingChanged('general.weekStart', 'sunday'))
        tx.enqueue({ runId: 'pending' })
      })
      await store.stage([confirmed(settingChanged('general.dayStart', '05:00'), 2)])
      await store.backup({ id: 'backup', at: 1 })
      const state = async (device: DeviceStore) => ({
        contents: await device.contents(),
        tables: await tablesOf(device),
        base: await tablesOf(device.base()),
        stage: await allStaged(device),
        backups: await device.backups(),
        backup: await device.readBackup('backup'),
        versions: await device.projectionVersions(),
        lastHlc: await device.lastHlc(),
      })

      const reopened = await reopen(store)

      expect(await state(reopened)).toEqual(await state(store))
      expect((await tablesOf(reopened.base())).settings).toEqual([
        { id: 'appearance.theme', value: 'dark' },
      ])
    })

    test('a backup of a long log reads back whole, in order', async () => {
      const store = await createStore()
      const events = Array.from({ length: 1500 }, (_, i) =>
        settingChanged('appearance.theme', `v${i}`),
      )
      await store.transaction(async (tx) => {
        for (const event of events) await tx.append(event)
      })

      await store.backup({ id: 'long', at: 1 })

      expect(ids((await store.readBackup('long'))!.events)).toEqual(ids(events))
    })

    test('backups keep a copy of events and outbox, taken atomically with a rebuild', async () => {
      const store = await createStore()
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
