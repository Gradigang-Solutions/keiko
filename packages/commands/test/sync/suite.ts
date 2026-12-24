import { afterAll, describe, expect, test, vi } from 'vitest'
import {
  formatHlc,
  parseHlc,
  tableKinds,
  tableNames,
  topicPathsOf,
  type Store,
  type TableName,
} from '@keiko/core'
import { createHttpFiles, type TestSyncServer } from '@keiko/data'
import * as fc from 'fast-check'
import { createTestApp, restart, type TestApp } from '../../src/testing/index.ts'
import { seed } from '../fixture.ts'
import { DAY, HOUR, grade } from '../study.ts'
import type { SyncSuiteBackend } from './backend.ts'
import { DROPPED, through } from './network.ts'

/** Every table but the device's own, each sorted by id. */
export async function libraryOf(store: Pick<Store, 'all'>) {
  const result: Partial<Record<TableName, unknown[]>> = {}
  for (const table of tableNames) {
    if (tableKinds[table] === 'device') continue
    result[table] = (await store.all(table)).toSorted((a, b) => (a.id < b.id ? -1 : 1))
  }
  return result
}

const deckName = async (app: TestApp, deckId: string) =>
  (await app.bus.query('deck.get', { deckId })).name
const flagged = (app: TestApp) => app.bus.query('card.count', { query: 'is:flagged' })
const upload = (app: TestApp) =>
  app.bus.execute('sync.remote.overwrite', { confirmation: 'overwrite' }, { confirmed: true })
const download = (app: TestApp) =>
  app.bus.execute('sync.local.discard', { confirmation: 'discard' }, { confirmed: true })

const topicsOf = async (app: TestApp) =>
  (await app.bus.query('topic.list', {})).map(({ id, path }) => ({ id, path }))

export function syncSuite(backend: SyncSuiteBackend) {
  async function twoDevices(server?: TestSyncServer) {
    const shared = server ?? (await backend.create())
    const mac = createTestApp({ server: shared, deviceId: 'mac' })
    const phone = createTestApp({ server: shared, deviceId: 'phone' })
    const ids = await seed(mac)
    await mac.bus.execute('sync.run')
    await phone.bus.execute('sync.run')
    // The phone's changes come after the Mac's.
    phone.clock.advance(HOUR)
    return { server: shared, mac, phone, ids }
  }

  describe('sync', () => {
    afterAll(async () => backend.cleanup?.())

    test('a sync pushes this device’s changes and pulls the other’s; another changes nothing', async () => {
      const { mac, phone, ids } = await twoDevices()
      expect(await libraryOf(phone.store)).toEqual(await libraryOf(mac.store))

      await mac.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'synced', pushed: 1 })
      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced', incoming: 1 })

      expect(await flagged(phone)).toBe(1)
      expect(await phone.bus.execute('sync.run')).toEqual({
        status: 'synced',
        incoming: 0,
        pushed: 0,
      })
      expect(await phone.bus.query('sync.status.get')).toMatchObject({ state: 'idle', pending: 0 })
    })

    test('the newest change of a row wins, whichever device syncs first', async () => {
      for (const order of [
        ['mac', 'phone'],
        ['phone', 'mac'],
      ] as const) {
        const devices = await twoDevices()
        const { ids } = devices
        await devices.mac.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Mac' })
        await devices.phone.bus.execute('deck.rename', {
          deckId: ids.decks.chemistry,
          name: 'Phone',
        })

        for (const name of [...order, ...order]) await devices[name].bus.execute('sync.run')

        expect(await deckName(devices.mac, ids.decks.chemistry)).toBe('Phone')
        expect(await libraryOf(devices.mac.store)).toEqual(await libraryOf(devices.phone.store))
      }
    })

    test('a removal and a later edit of the same thing: the newest wins, the edit brings it back', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute(
        'topic.delete',
        { topicId: ids.topics.cell, untagNotes: false },
        { confirmed: true },
      )
      await phone.bus.execute('topic.update', { topicId: ids.topics.cell, title: 'The cell' })
      await mac.bus.execute('topic.update', { topicId: ids.topics.acids, title: 'Acids' })
      await phone.bus.execute(
        'topic.delete',
        { topicId: ids.topics.acids, untagNotes: false },
        { confirmed: true },
      )

      for (const app of [mac, phone, mac]) await app.bus.execute('sync.run')

      for (const app of [mac, phone]) {
        expect(await app.store.get('topics', ids.topics.cell)).toMatchObject({
          deleted: false,
          title: 'The cell',
        })
        expect(await app.store.get('topics', ids.topics.acids)).toMatchObject({ deleted: true })
      }
    })

    test('a topic deleted on one device and tagged on another: the same topics in any order, the tag making them', async () => {
      type Step = { device: 'mac' | 'phone'; action: 'delete' | 'tag' | 'untag' | 'sync' }
      const step = fc.record({
        device: fc.constantFrom('mac' as const, 'phone' as const),
        action: fc.constantFrom(
          'delete' as const,
          'tag' as const,
          'untag' as const,
          'sync' as const,
        ),
      })
      await fc.assert(
        fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 8 }), async (steps: Step[]) => {
          const { mac, phone, ids } = await twoDevices()
          const devices = { mac, phone }
          const fought = 'biology::cell'
          for (const { device, action } of steps) {
            const app = devices[device]
            for (const each of [mac, phone]) each.clock.advance(60_000)
            if (action === 'sync') await app.bus.execute('sync.run')
            else if (action === 'delete') {
              await app.bus.execute(
                'topic.delete',
                { topicId: ids.topics.cell },
                { confirmed: true },
              )
            } else {
              await app.bus.execute('note.tags.update', {
                noteIds: [ids.notes.acid],
                [action === 'tag' ? 'add' : 'remove']: [fought],
              })
            }
          }
          for (const app of [mac, phone, mac]) await app.bus.execute('sync.run')

          const expected = await topicsOf(mac)
          expect(await topicsOf(phone)).toEqual(expected)
          const notes = (await mac.store.all('notes')).filter((note) => !note.deleted)
          expect(expected.map((topic) => topic.path)).toEqual(
            topicPathsOf(notes.flatMap((note) => note.tags)),
          )
          await phone.bus.execute('note.tags.update', { noteIds: [ids.notes.acid], add: [fought] })
          for (const app of [phone, mac]) {
            await app.bus.execute('sync.run')
            const cell = (await topicsOf(app)).find((topic) => topic.path === fought)
            expect(cell?.id).toBe(ids.topics.cell)
          }
        }),
        { numRuns: 40 },
      )
    })

    test('reviews of a card on two devices both count, and its schedule replays both', async () => {
      const { mac, phone, ids } = await twoDevices()
      for (const app of [mac, phone]) {
        await app.bus.execute('review.start', {
          scope: { kind: 'deck', deckId: ids.decks.molecular },
        })
        await grade(app, 'good')
        await app.bus.execute('review.end', {
          sessionId: (await app.bus.query('review.current.get'))!.sessionId,
        })
      }

      for (const app of [mac, phone, mac]) await app.bus.execute('sync.run')

      expect((await mac.bus.query('stats.summary.get', { range: 'all' })).reviews).toBe(2)
      expect(await libraryOf(mac.store)).toEqual(await libraryOf(phone.store))
      // Derived tables don't depend on the order rows came in.
      const before = await libraryOf(phone.store)
      await phone.store.rebuildDerived()
      expect(await libraryOf(phone.store)).toEqual(before)
    })

    test('a review arriving with its card’s removal was never counted: stats aren’t taken below it', async () => {
      const { server, mac, phone, ids } = await twoDevices()
      const tablet = createTestApp({ server, deviceId: 'tablet' })
      await tablet.bus.execute('sync.run')
      await tablet.bus.execute('review.grade', {
        sessionId: '0199b000-0000-7000-8000-000000000001',
        cardId: ids.cards.cloze[0]!,
        rating: 'again',
        durationMs: 1000,
        revealMs: 500,
        reviewId: '0199b000-0000-7000-8000-000000000002',
      })
      await tablet.bus.execute('sync.run')
      // Undoes making the cloze card: the seed's last run.
      await mac.bus.execute('app.undo')
      await mac.bus.execute('sync.run')

      await phone.bus.execute('sync.run')

      const derived = await libraryOf(phone.store)
      await phone.store.rebuildDerived()
      expect(await libraryOf(phone.store)).toEqual(derived)
    })

    test('a lost reply is harmless: the next sync pushes again and nothing is kept twice', async () => {
      const server = await backend.create()
      let lose = false
      const flaky = through(server, (inner) => ({
        async push(request) {
          const result = await inner.push(request)
          if (lose) {
            lose = false
            throw new Error(DROPPED)
          }
          return result
        },
      }))
      const { mac, phone, ids } = await twoDevices(flaky)
      await mac.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      lose = true

      await expect(mac.bus.execute('sync.run')).rejects.toThrow(DROPPED)
      expect(await mac.bus.query('sync.status.get')).toMatchObject({ pending: 1 })
      expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'synced' })

      await phone.bus.execute('sync.run')
      expect(await flagged(phone)).toBe(1)
      const rows = await server.rows('user-test')
      expect(new Set(rows.map((row) => `${row.table}:${row.id}`)).size).toBe(rows.length)
    })

    test('a pull cut short carries on where it stopped', async () => {
      // Small pages, so the seeded library takes several.
      const server = await backend.create({ pullBytes: 1500 })
      let pulls = 0
      const flaky = through(server, (inner) => ({
        async pull(after, generation, options) {
          if (++pulls === 2) throw new Error(DROPPED)
          return inner.pull(after, generation, options)
        },
      }))
      const mac = createTestApp({ server, deviceId: 'mac' })
      await seed(mac)
      await mac.bus.execute('sync.run')
      const phone = createTestApp({ server: flaky, deviceId: 'phone' })

      await expect(phone.bus.execute('sync.run')).rejects.toThrow(DROPPED)
      expect((await phone.store.all('decks')).length).toBeGreaterThan(0)
      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })

      expect(await libraryOf(phone.store)).toEqual(await libraryOf(mac.store))
    })

    test('changes go up in batches of about the push size', async () => {
      const server = await backend.create()
      let pushes = 0
      const counting = through(server, (inner) => ({
        push(request) {
          pushes++
          return inner.push(request)
        },
      }))
      const mac = createTestApp({ server: counting, deviceId: 'mac', sync: { pushBytes: 2000 } })
      await seed(mac)

      expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'synced' })

      expect(pushes).toBeGreaterThan(1)
      const phone = createTestApp({ server, deviceId: 'phone' })
      await phone.bus.execute('sync.run')
      expect(await libraryOf(phone.store)).toEqual(await libraryOf(mac.store))
    })

    test('an upload replaces the server’s library; a device with nothing pending takes it', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Uploaded' })

      await upload(mac)
      expect(await mac.bus.query('sync.status.get')).toMatchObject({ pending: 0 })
      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })

      expect(await deckName(phone, ids.decks.chemistry)).toBe('Uploaded')
      expect(phone.deviceBackups).toHaveLength(1)
      expect(await libraryOf(phone.store)).toEqual(await libraryOf(mac.store))
    })

    test('a device with changes meets a replaced library: they wait for Upload or Download', async () => {
      const { mac, phone, ids } = await twoDevices()
      await upload(mac)
      await phone.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'replaced' })
      expect(await phone.bus.query('sync.status.get')).toMatchObject({
        state: 'replaced',
        pending: 1,
      })
      expect(await flagged(phone)).toBe(1)

      await download(phone)
      expect(await flagged(phone)).toBe(0)
      expect(phone.deviceBackups).toHaveLength(1)
      expect(await phone.bus.query('sync.status.get')).toMatchObject({ state: 'idle', pending: 0 })
      await expect(phone.bus.execute('app.undo')).rejects.toMatchObject({ code: 'unavailable' })
      expect(await libraryOf(phone.store)).toEqual(await libraryOf(mac.store))
    })

    test('a removal goes up with an upload: a library merging in later with an older version doesn’t bring it back', async () => {
      const server = await backend.create()
      const mac = createTestApp({ server, deviceId: 'mac' })
      const phone = createTestApp({ server, deviceId: 'phone' })
      await mac.bus.execute('noteType.create', { name: 'Custom', from: 'basic' })
      phone.clock.advance(HOUR)
      await phone.bus.execute('noteType.create', { name: 'Custom', from: 'basic' })
      await phone.bus.execute('app.undo')
      await upload(phone)

      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')

      const types = await mac.bus.query('noteType.list')
      expect(types.map((type) => type.name)).not.toContain('Custom')
      expect(await libraryOf(phone.store)).toEqual(await libraryOf(mac.store))
    })

    test('a device whose clock is days ahead is refused with the reason, its changes kept', async () => {
      const start = Date.UTC(2026, 0, 5, 9)
      const server = await backend.create({ now: () => start })
      const phone = createTestApp({ server, deviceId: 'phone', start: start + 3 * DAY })
      await phone.bus.execute('settings.general.weekStart.set', { value: 'sunday' })

      await expect(phone.bus.execute('sync.run')).rejects.toMatchObject({
        message: expect.stringContaining('clock'),
      })
      expect(await phone.bus.query('sync.status.get')).toMatchObject({ pending: 1 })
      expect(await server.rows('user-test')).toEqual([])
    })

    test('rows from a newer app stop sync with “update Keiko”; editing goes on', async () => {
      const { server, phone, ids } = await twoDevices()
      await server.inject('user-test', [
        { table: 'flashcards' as never, id: 'x', hlc: '000000000000001:00000:new', row: null },
      ])

      await expect(phone.bus.execute('sync.run')).rejects.toMatchObject({
        message: expect.stringContaining('Update Keiko'),
      })
      expect(await phone.bus.query('sync.status.get')).toMatchObject({ state: 'blocked' })
      await phone.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      expect(await flagged(phone)).toBe(1)
    })

    test('fields from a newer app survive an older device’s write and push, nested ones too', async () => {
      const { server, mac, phone, ids } = await twoDevices()
      const onServer = async (table: string, id: string) =>
        (await server.rows('user-test')).findLast((row) => row.table === table && row.id === id)!
      const newer = async (
        table: 'cards' | 'decks',
        id: string,
        extend: (row: Record<string, object>) => object,
      ) => {
        const here = await onServer(table, id)
        const hlc = formatHlc({ ...parseHlc(here.hlc), ms: parseHlc(here.hlc).ms + 1, node: 'new' })
        return {
          table,
          id,
          hlc,
          row: extend(here.row as unknown as Record<string, object>),
        } as never
      }
      await server.inject('user-test', [
        await newer('cards', ids.cards.krebs, (row) => ({ ...row, future: { kept: true } })),
        await newer('decks', ids.decks.chemistry, (row) => ({
          ...row,
          settings: { ...row.settings, futureSetting: 3 },
        })),
      ])
      await phone.bus.execute('sync.run')

      await phone.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      await phone.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem' })
      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced', pushed: 2 })

      expect((await onServer('cards', ids.cards.krebs)).row).toMatchObject({
        flag: 'red',
        future: { kept: true },
      })
      expect((await onServer('decks', ids.decks.chemistry)).row).toMatchObject({
        name: 'Chem',
        settings: { futureSetting: 3 },
      })
      await mac.bus.execute('sync.run')
      expect(await libraryOf(mac.store)).toEqual(await libraryOf(phone.store))
    })

    test('a push uploads the files its rows need first', async () => {
      const onServer = new Set<string>()
      const server = await backend.create()
      const devices: TestApp[] = []
      const files = {
        async upload(blobIds: readonly string[]) {
          for (const id of blobIds) if (await devices[0]!.files.blobs.has(id)) onServer.add(id)
        },
      }
      const mac = createTestApp({ server, deviceId: 'mac', sync: { files } })
      devices.push(mac)
      const ids = await seed(mac)
      mac.files.upload('blob-krebs', ['Page one.'])
      await mac.bus.execute('topic.material.add', {
        topicId: ids.topics.krebs,
        kind: 'document',
        title: 'Lehninger ch. 16',
        blobId: 'blob-krebs',
      })

      expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      expect([...onServer]).toEqual(['blob-krebs'])
    })

    test('a proposal’s images go up with a whole library, not with each push of its row', async () => {
      const server = await backend.create()
      const stored: string[] = []
      const files = { upload: async (sent: readonly string[]) => void stored.push(...sent) }
      const mac = createTestApp({ server, deviceId: 'mac', sync: { files } })
      const ids = await seed(mac)
      const hash = 'a'.repeat(64)
      await mac.bus.call(
        'mcp',
        'note.batch.write',
        {
          deckId: ids.decks.chemistry,
          noteTypeId: 'basic',
          notes: [{ fields: { Front: '![](map.png)', Back: 'A' } }],
        },
        { files: [{ name: 'map.png', hash, size: 1 }] },
      )

      await mac.bus.execute('sync.run')
      expect(stored).toEqual([])
      await mac.bus.execute(
        'sync.remote.overwrite',
        { confirmation: 'overwrite' },
        { confirmed: true },
      )
      expect(stored).toEqual([hash])
    })

    test('files the account had no room for still go up after the app dies in the middle of a sync', async () => {
      const server = await backend.create()
      const blobIds = ['a'.repeat(64), 'b'.repeat(64)]
      const full = createHttpFiles({
        url: 'https://keiko.test',
        fetch: async () => ({
          ok: false,
          status: 413,
          json: async () => ({ reason: 'storageFull' }),
          arrayBuffer: async () => new ArrayBuffer(0),
        }),
      })
      const stored = new Set<string>()
      let room = false
      const files = {
        async upload(sent: readonly string[]) {
          if (!room) await full.upload(new Uint8Array([1]))
          for (const id of sent) stored.add(id)
        },
      }
      let holding = false
      const stalled = through(server, (inner) => ({
        push: async (request) => {
          if (holding) return new Promise<never>(() => {})
          holding = request.rows.some((row) => row.table === 'media')
          return inner.push(request)
        },
      }))
      const mac = createTestApp({
        server: stalled,
        deviceId: 'mac',
        sync: { pushBytes: 1, files },
      })
      await seed(mac)
      for (const blobId of blobIds) {
        mac.files.upload(blobId)
        await mac.bus.execute('media.add', { name: `${blobId[0]}.png`, blobId, size: 1 })
      }
      void mac.bus.execute('sync.run').catch(() => undefined)
      await vi.waitFor(async () => expect(await mac.store.pendingCount()).toBe(1))

      const reopened = await restart(mac)
      holding = false
      room = true
      await reopened.bus.execute('sync.run')
      expect([...stored].toSorted()).toEqual(blobIds)
    })

    test('a sync never starts during a review session, unless it was left on a previous day', async () => {
      const { phone } = await twoDevices()
      await phone.bus.execute('review.start', { scope: { kind: 'all' } })

      await expect(phone.bus.execute('sync.run')).rejects.toMatchObject({ code: 'unavailable' })
      phone.clock.advance(DAY)
      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
    })

    test('a device that restarts keeps its pending changes and syncs them', async () => {
      const { mac, phone, ids } = await twoDevices()
      await phone.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })

      const restarted = await restart(phone)
      expect(await restarted.bus.query('sync.status.get')).toMatchObject({ pending: 1 })
      expect(await restarted.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      await mac.bus.execute('sync.run')

      expect(await flagged(mac)).toBe(1)
    })

    test('a topic or deck made on two devices under one name is one once they sync', async () => {
      const { mac, phone } = await twoDevices()
      for (const app of [mac, phone]) {
        await app.bus.execute('topic.create', { path: 'physics::optics', title: 'Optics' })
        await app.bus.execute('deck.create', { name: 'Physics', color: 'blue' })
      }

      for (const app of [mac, phone, mac]) await app.bus.execute('sync.run')

      for (const app of [mac, phone]) {
        const topics = (await app.bus.query('topic.list', {})).map((topic) => topic.path)
        expect(topics.filter((path) => path.startsWith('physics'))).toEqual([
          'physics',
          'physics::optics',
        ])
        const decks = (await app.bus.query('deck.list')).map((deck) => deck.name)
        expect(decks.filter((name) => name === 'Physics')).toHaveLength(1)
      }
    })

    test('an undo syncs like any change', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')

      await mac.bus.execute('app.undo')
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')

      expect(await flagged(phone)).toBe(0)
    })

    test('an undo never overwrites what another device changed since: the step is dropped', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem' })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')
      await phone.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chimie' })
      await phone.bus.execute('sync.run')
      await mac.bus.execute('sync.run')

      expect(await mac.bus.execute('app.undo')).toMatchObject({
        status: 'changed',
        commandId: 'deck.rename',
      })
      expect(await deckName(mac, ids.decks.chemistry)).toBe('Chimie')
      expect((await mac.bus.query('app.history.list')).undo[0]?.commandId).not.toBe('deck.rename')
    })

    test('a sync reports what it downloads, then uploads', async () => {
      const seen: unknown[] = []
      const server = await backend.create()
      const { mac, ids } = await twoDevices(server)
      const phone = createTestApp({
        server,
        deviceId: 'phone',
        sync: { onProgress: (progress) => seen.push(progress) },
      })
      await phone.bus.execute('sync.run')
      await mac.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem' })
      seen.length = 0

      await phone.bus.execute('sync.run')

      expect(seen).toEqual([
        { step: 'download', done: 0, total: 1 },
        { step: 'download', done: 1, total: 1 },
        { step: 'upload', done: 0, total: 1 },
        { step: 'upload', done: 1, total: 1 },
        null,
      ])
      expect(await phone.bus.query('sync.status.get')).toMatchObject({ progress: null })
    })

    test('a large download reports preparing the cards once its rows are in', async () => {
      const seen: { step: string; done: number; total: number | null }[] = []
      const server = await backend.create()
      const { mac } = await twoDevices(server)
      const phone = createTestApp({
        server,
        deviceId: 'phone',
        sync: { largeDownload: 2, onProgress: (progress) => progress && seen.push(progress) },
      })

      await phone.bus.execute('sync.run')

      const steps = seen.map((progress) => progress.step)
      expect(steps.lastIndexOf('download')).toBeLessThan(steps.indexOf('prepare'))
      const cards = (await mac.bus.query('card.count', { query: '' })) as number
      expect(seen.findLast((progress) => progress.step === 'prepare')).toEqual({
        step: 'prepare',
        done: cards,
        total: cards,
      })
    })

    test('a push of several requests counts each one sent', async () => {
      const seen: { step: string; done: number; total: number | null }[] = []
      const server = await backend.create()
      // About one row's size, so each change is a request of its own.
      const phone = createTestApp({
        server,
        deviceId: 'phone',
        sync: { pushBytes: 1, onProgress: (progress) => progress && seen.push(progress) },
      })
      await seed(phone)

      await phone.bus.execute('sync.run')

      const counts = seen.filter((progress) => progress.step === 'upload').map((p) => p.done)
      const total = seen.find((progress) => progress.step === 'upload')!.total!
      expect(total).toBeGreaterThan(2)
      expect([...new Set(counts)]).toEqual(Array.from({ length: total + 1 }, (_, i) => i))
    })

    test('a device holding nothing downloads no removals, and counts what it does download', async () => {
      const server = await backend.create()
      const { mac, ids } = await twoDevices(server)
      await mac.bus.execute('deck.purge', { deckId: ids.decks.biology }, { confirmed: true })
      await mac.bus.execute('sync.run')
      const seen: { step: string; done: number; total: number | null }[] = []
      const tablet = createTestApp({
        server,
        deviceId: 'tablet',
        sync: { onProgress: (progress) => progress && seen.push(progress) },
      })

      const { incoming } = await tablet.bus.execute('sync.run')

      expect(await libraryOf(tablet.store)).toEqual(await libraryOf(mac.store))
      // The deck's removed rows stayed on the server as graves.
      const live = (await server.rows('user-test')).filter((row) => row.row !== null).length
      expect(incoming).toBe(live)
      expect(seen.filter((progress) => progress.step === 'download').at(-1)).toMatchObject({
        done: live,
        total: live,
      })
    })

    test('a download counts its rows as they merge, not once at the end', async () => {
      const seen: { step: string; done: number; total: number | null }[] = []
      const server = await backend.create()
      await twoDevices(server)
      const tablet = createTestApp({
        server,
        deviceId: 'tablet',
        sync: { mergeRows: 2, onProgress: (progress) => progress && seen.push(progress) },
      })

      await tablet.bus.execute('sync.run')

      const counts = seen.filter((progress) => progress.step === 'download')
      const total = counts.at(-1)!.total!
      expect(counts.at(-1)!.done).toBe(total)
      expect(counts.some((progress) => progress.done > 0 && progress.done < total)).toBe(true)
    })
  })
}
