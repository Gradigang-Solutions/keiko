import { afterAll, describe, expect, test } from 'vitest'
import type { DeviceStore } from '@keiko/core'
import type { TestSyncServer } from '@keiko/data'
import { createTestApp, restart, type TestApp } from '../../src/testing/index.ts'
import { seed } from '../fixture.ts'
import { DAY, endSession, grade, HOUR, nextReviewId } from '../study.ts'
import type { SyncSuiteBackend } from './backend.ts'

const deckName = async (app: TestApp, deckId: string) =>
  (await app.bus.query('deck.get', { deckId })).name
const overwrite = (app: TestApp) =>
  app.bus.execute('sync.remote.overwrite', { confirmation: 'overwrite' }, { confirmed: true })
const conflicts = (app: TestApp) =>
  app.bus.query('sync.conflict.list') as Promise<Record<string, unknown>[]>

const DROPPED = 'The connection dropped'

/** A device's view of `server` where `wrap` may intercept its calls (a flaky network, a race). */
function through(
  server: TestSyncServer,
  wrap: (
    inner: ReturnType<TestSyncServer['forUser']>,
  ) => Partial<ReturnType<TestSyncServer['forUser']>>,
): TestSyncServer {
  return {
    ...server,
    forUser(userId) {
      const inner = server.forUser(userId)
      return { ...inner, ...wrap(inner) }
    },
  }
}

const cards = async (app: TestApp) =>
  (await app.bus.query('card.search', { query: '' })).cards.map((card) => [card.id, card.back])

/** The sync tests, against a server from `backend` (the memory one, or HTTP over Postgres). */
/** A device's first day of the week (a synced preference). */
const weekStart = async (app: TestApp) =>
  (await app.bus.query('settings.get', { section: 'general' }))['general.weekStart']

export function syncSuite(backend: SyncSuiteBackend) {
  /** A Mac and a phone of the same user, both synced to the seeded library. */
  async function twoDevices() {
    const server = await backend.create()
    const mac = createTestApp({ server, deviceId: 'mac' })
    const phone = createTestApp({ server, deviceId: 'phone' })
    const ids = await seed(mac)
    await mac.bus.execute('sync.run')
    await phone.bus.execute('sync.run')
    phone.clock.advance(HOUR)
    return { server, mac, phone, ids }
  }

  describe('sync', () => {
    afterAll(async () => backend.cleanup?.())

    test('a push uploads the files its events need first', async () => {
      const onServer = new Set<string>()
      const server = await backend.create()
      const devices: TestApp[] = []
      const upload = async (blobIds: readonly string[]) => {
        for (const id of blobIds) if (await devices[0]!.files.blobs.has(id)) onServer.add(id)
      }
      const mac = createTestApp({ server, deviceId: 'mac', sync: { files: { upload } } })
      devices.push(mac)
      const phone = createTestApp({ server, deviceId: 'phone' })
      const ids = await seed(mac)
      mac.files.upload('blob-krebs', ['Page one.'])
      const { materialId } = await mac.bus.execute('topic.material.add', {
        topicId: ids.topics.krebs,
        kind: 'document',
        title: 'Lehninger ch. 16',
        blobId: 'blob-krebs',
      })

      expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      expect([...onServer]).toEqual(['blob-krebs'])
      await phone.bus.execute('sync.run')
      expect(await phone.bus.query('topic.material.list', { topicId: ids.topics.krebs })).toEqual([
        expect.objectContaining({ id: materialId, blobId: 'blob-krebs' }),
      ])
    })

    test('a sync reports how far each step is', async () => {
      const server = await backend.create()
      const seen: unknown[] = []
      const mac = createTestApp({ server, deviceId: 'mac' })
      const phone = createTestApp({
        server,
        deviceId: 'phone',
        sync: { onProgress: (progress) => seen.push(progress) },
      })
      const ids = await seed(mac)
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')
      await mac.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem' })
      await phone.bus.execute('deck.rename', { deckId: ids.decks.biology, name: 'Bio' })
      seen.length = 0

      await phone.bus.execute('sync.run')

      const steps = ['download', 'apply', 'reapply', 'save', 'upload']
      expect(seen).toEqual([
        { step: 'download', done: 1, total: 1, steps },
        { step: 'apply', done: 0, total: null, steps },
        { step: 'apply', done: 0, total: 1, steps },
        { step: 'apply', done: 1, total: 1, steps },
        { step: 'reapply', done: 0, total: 2, steps },
        { step: 'reapply', done: 1, total: 2, steps },
        { step: 'save', done: 0, total: null, steps },
        { step: 'upload', done: 0, total: 2, steps },
        { step: 'upload', done: 2, total: 2, steps },
        null,
      ])
      expect(await phone.bus.query('sync.status.get')).toMatchObject({ progress: null })
    })

    test('sync.run pushes local changes and pulls the other device’s, with a summary', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })

      expect(await mac.bus.execute('sync.run')).toEqual({
        status: 'synced',
        incoming: 0,
        reapplied: 0,
      })
      expect(await phone.bus.execute('sync.run')).toEqual({
        status: 'synced',
        incoming: 1,
        reapplied: 0,
      })

      expect(await phone.bus.query('card.count', { query: 'is:flagged' })).toBe(1)
      expect(await phone.bus.query('sync.status.get')).toMatchObject({ state: 'idle', pending: 0 })
      expect(await phone.bus.query('sync.incoming.get', {})).toMatchObject({
        incoming: 1,
        sources: [{ source: { kind: 'device', deviceId: 'mac' } }],
      })

      // A setting changed several times is one line, from first to last; one changed back is none.
      await mac.bus.execute('settings.general.weekStart.set', { value: 'sunday' })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')
      for (const value of ['saturday', 'sunday'] as const) {
        await mac.bus.execute('settings.general.weekStart.set', { value })
      }
      for (const value of ['brief', 'deep'] as const) {
        await mac.bus.execute('settings.ai.explanationDepth.set', { value })
      }
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')
      expect(await phone.bus.query('sync.incoming.get', {})).toMatchObject({
        sources: [{ settings: [{ key: 'ai.explanationDepth', after: 'deep' }] }],
      })
    })

    test('the same field changed differently on both sides is a conflict; Mine reapplies it on top', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem (Mac)' })
      await phone.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem (phone)' })
      await mac.bus.execute('sync.run')

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'conflicts' })
      const [conflict] = await conflicts(phone)
      expect(conflict).toMatchObject({
        kind: 'field',
        fields: [{ field: 'name', mine: 'Chem (phone)', theirs: 'Chem (Mac)' }],
        theirs: { deviceId: 'mac' },
      })

      await phone.bus.execute('sync.conflict.resolve', {
        conflictId: conflict!.id as string,
        keep: 'mine',
      })
      await mac.bus.execute('sync.run')
      expect(await deckName(phone, ids.decks.chemistry)).toBe('Chem (phone)')
      expect(await deckName(mac, ids.decks.chemistry)).toBe('Chem (phone)')
    })

    test('a preference set on both sides is never a conflict: the later change wins', async () => {
      const { mac, phone } = await twoDevices()

      // The phone's change is later (its clock is an hour ahead): the Mac's gives way, unasked.
      await mac.bus.execute('settings.general.weekStart.set', { value: 'sunday' })
      await phone.bus.execute('settings.general.weekStart.set', { value: 'saturday' })
      await phone.bus.execute('sync.run')
      expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      expect(await weekStart(mac)).toBe('saturday')

      // Now the Mac's is later: it replays over the phone's, and the phone takes it.
      mac.clock.advance(2 * HOUR)
      await phone.bus.execute('settings.general.weekStart.set', { value: 'sunday' })
      await mac.bus.execute('settings.general.weekStart.set', { value: 'monday' })
      await phone.bus.execute('sync.run')
      expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      await phone.bus.execute('sync.run')
      expect([await weekStart(mac), await weekStart(phone)]).toEqual(['monday', 'monday'])
    })

    test('the same change on both sides applies once, with no conflict', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem' })
      await phone.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem' })
      await mac.bus.execute('sync.run')

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      expect(await deckName(phone, ids.decks.chemistry)).toBe('Chem')
    })

    test('deleting the same thing on both devices applies once, with no conflict', async () => {
      const { mac, phone, ids } = await twoDevices()
      for (const app of [mac, phone]) {
        await app.bus.execute('card.delete', { cardIds: [ids.cards.krebs] }, { confirmed: true })
      }
      await mac.bus.execute('sync.run')

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      expect(await phone.bus.query('card.count', { query: '' })).toBe(4)
    })

    test('changing something deleted remotely is a conflict; Mine restores it with the change', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('card.delete', { cardIds: [ids.cards.krebs] }, { confirmed: true })
      await phone.bus.execute('note.update', {
        noteId: ids.notes.krebs,
        fields: { Back: 'Corrected answer' },
      })
      await mac.bus.execute('sync.run')

      await phone.bus.execute('sync.run')
      expect(await conflicts(phone)).toMatchObject([
        { kind: 'remoteDeleted', theirs: { deviceId: 'mac' } },
      ])
      await phone.bus.execute('sync.conflict.resolveAll', { keep: 'mine' })
      await mac.bus.execute('sync.run')

      for (const app of [phone, mac]) {
        expect(await app.bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
          fields: { Back: 'Corrected answer' },
        })
      }
    })

    test('Mine on a remote deletion holds when another device pushes first', async () => {
      const server = await backend.create()
      // The phone's next push waits for the Mac to push something else first.
      let beforePush: (() => Promise<void>) | undefined
      const phoneServer: TestSyncServer = {
        ...server,
        forUser(userId) {
          const inner = server.forUser(userId)
          return {
            ...inner,
            async push(request) {
              const first = beforePush
              beforePush = undefined
              await first?.()
              return inner.push(request)
            },
          }
        },
      }
      const mac = createTestApp({ server, deviceId: 'mac' })
      const phone = createTestApp({ server: phoneServer, deviceId: 'phone' })
      const ids = await seed(mac)
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')
      await mac.bus.execute('card.delete', { cardIds: [ids.cards.krebs] }, { confirmed: true })
      await phone.bus.execute('note.update', {
        noteId: ids.notes.krebs,
        fields: { Back: 'Corrected answer' },
      })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')

      beforePush = async () => {
        await mac.bus.execute('card.flag', { cardIds: [ids.cards.acid[0]!], flag: 'red' })
        await mac.bus.execute('sync.run')
      }
      await phone.bus.execute('sync.conflict.resolveAll', { keep: 'mine' })
      await mac.bus.execute('sync.run')

      expect(await phone.bus.query('sync.status.get')).toMatchObject({ state: 'idle', pending: 0 })
      for (const app of [phone, mac]) {
        expect(await app.bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
          fields: { Back: 'Corrected answer' },
          flag: null,
        })
      }
    })

    test('overwriting after a restart mid-conflict never replaces the changes behind it', async () => {
      const { mac, phone, server, ids } = await twoDevices()
      await mac.bus.execute('note.update', {
        noteId: ids.notes.krebs,
        fields: { Back: 'From the Mac' },
      })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('note.update', {
        noteId: ids.notes.krebs,
        fields: { Back: 'From the phone' },
      })
      await phone.bus.execute('sync.run')
      expect(await conflicts(phone)).toHaveLength(1)

      // The conflict screen is gone with the restart: the phone never showed what it pulled.
      const restarted = await restart(phone)
      await expect(overwrite(restarted)).rejects.toMatchObject({
        message: expect.stringContaining('Another device synced'),
      })
      expect(
        await (await server.projection('user-test')).get('notes', ids.notes.krebs),
      ).toMatchObject({
        fields: { back: 'From the Mac' },
      })
    })

    test('fields added to one note type on two devices both stay, with no conflict', async () => {
      const { mac, phone } = await twoDevices()
      const noteTypeId = '0199d000-0000-7000-8000-000000000001'
      await mac.bus.execute('noteType.create', { name: 'Words', from: 'basic', noteTypeId })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')
      await mac.bus.execute('noteType.field.add', { noteTypeId, name: 'Source' })
      await phone.bus.execute('noteType.field.add', { noteTypeId, name: 'Hint' })

      await mac.bus.execute('sync.run')
      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      await mac.bus.execute('sync.run')

      for (const app of [mac, phone]) {
        const type = await app.bus.query('noteType.get', { noteTypeId })
        expect(type.fields.map((field) => field.name)).toEqual(['Front', 'Back', 'Source', 'Hint'])
      }
    })

    test('a card a device made again keeps its own id through sync, whatever reviews arrive', async () => {
      const { mac, phone, ids } = await twoDevices()
      const noteId = ids.notes.cloze
      const c2 = `${noteId}.c2`
      await phone.bus.execute('review.grade', {
        sessionId: nextReviewId(),
        cardId: c2,
        rating: 'good',
        durationMs: 1000,
        revealMs: 500,
        reviewId: nextReviewId(),
      })
      await phone.bus.execute('sync.run')
      // Offline, the Mac takes c2 out, puts it back, and studies the card it made again.
      const text = 'The {{c1::mitochondrion}} makes most of the cell’s {{c2::ATP}}.'
      await mac.bus.execute('note.update', {
        noteId,
        fields: { Text: 'The {{c1::mitochondrion}}.' },
      })
      await mac.bus.execute('note.update', { noteId, fields: { Text: text } })
      const remade = (await mac.store.where('cards', 'noteId', noteId)).find(
        (card) => !card.deleted && card.slot === 'c2',
      )!
      await mac.bus.execute('review.grade', {
        sessionId: nextReviewId(),
        cardId: remade.id,
        rating: 'good',
        durationMs: 1000,
        revealMs: 500,
        reviewId: nextReviewId(),
      })

      expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      await phone.bus.execute('sync.run')

      for (const app of [mac, phone]) {
        expect(await app.bus.query('card.get', { cardId: remade.id })).toMatchObject({ reps: 1 })
        // The phone's review stays with the card it studied.
        expect(await app.store.get('cards', c2)).toMatchObject({ deleted: true })
      }
    })

    test('preset edits and creations on two devices merge, or conflict when they disagree', async () => {
      const { mac, phone, ids } = await twoDevices()
      const presetId = '0199d000-0000-7000-8000-000000000003'
      await mac.bus.execute('preset.create', { name: 'Exam', presetId })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')

      await mac.bus.execute('preset.update', { presetId, newPerDay: 7 })
      await phone.bus.execute('preset.update', { presetId, learningSteps: ['3m'] })
      await mac.bus.execute('sync.run')
      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      await mac.bus.execute('sync.run')
      for (const app of [mac, phone]) {
        expect(await app.bus.query('preset.get', { presetId })).toMatchObject({
          settings: { newPerDay: 7, learningSteps: ['3m'] },
        })
      }

      await mac.bus.execute('preset.update', { presetId, newPerDay: 8 })
      await phone.bus.execute('preset.update', { presetId, newPerDay: 9 })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')
      expect(await conflicts(phone)).toMatchObject([
        { kind: 'field', fields: [{ field: 'settings.newPerDay', mine: 9, theirs: 8 }] },
      ])
      await phone.bus.execute('sync.conflict.resolveAll', { keep: 'theirs' })

      // One preset made on both devices with the same settings: one preset, and the phone's later
      // changes, which name its own copy, land on the one that stays.
      await mac.bus.execute('preset.create', { name: 'Light', newPerDay: 3 })
      const phoneLight = await phone.bus.execute('preset.create', { name: 'light', newPerDay: 3 })
      await phone.bus.execute('deck.preset.set', {
        deckId: ids.decks.chemistry,
        presetId: phoneLight.presetId,
      })
      await phone.bus.execute('preset.update', { presetId: phoneLight.presetId, easyBonus: 1.5 })
      await mac.bus.execute('sync.run')
      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      await mac.bus.execute('sync.run')
      for (const app of [mac, phone]) {
        const light = (await app.bus.query('preset.list')).filter((p) => p.name === 'Light')
        expect(light).toHaveLength(1)
        const survivor = light[0]!.id
        expect(survivor).not.toBe(phoneLight.presetId)
        expect(await app.bus.query('preset.get', { presetId: survivor })).toMatchObject({
          settings: { newPerDay: 3, easyBonus: 1.5 },
        })
        expect(await app.bus.query('deck.get', { deckId: ids.decks.chemistry })).toMatchObject({
          presetId: survivor,
        })
      }

      // With other settings, the second device's "new preset" is a conflict, never a silent edit.
      await mac.bus.execute('preset.create', { name: 'Heavy', newPerDay: 50 })
      await phone.bus.execute('preset.create', { name: 'heavy', newPerDay: 40 })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')
      expect(await conflicts(phone)).toMatchObject([
        {
          kind: 'invalid',
          commandId: 'preset.create',
          reason: expect.stringContaining('other settings'),
        },
      ])
    })

    test('Mine never brings back a note whose note type was deleted', async () => {
      const { mac, phone, ids } = await twoDevices()
      const noteTypeId = '0199d000-0000-7000-8000-000000000002'
      await mac.bus.execute('noteType.create', { name: 'Words', from: 'basic', noteTypeId })
      const { noteId } = await mac.bus.execute('note.create', {
        deckId: ids.decks.chemistry,
        noteTypeId,
        fields: { Front: 'hola', Back: 'hello' },
        tags: [],
      })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')
      await phone.bus.execute('note.update', { noteId, fields: { Back: 'hi' } })
      await mac.bus.execute('note.delete', { noteIds: [noteId] }, { confirmed: true })
      await mac.bus.execute('noteType.delete', { noteTypeId }, { confirmed: true })
      await mac.bus.execute('sync.run')

      await phone.bus.execute('sync.run')
      await phone.bus.execute('sync.conflict.resolveAll', { keep: 'mine' })

      expect(await conflicts(phone)).toMatchObject([
        { kind: 'invalid', reason: 'Its note type was deleted' },
      ])
    })

    test('deleting something changed remotely is a conflict; Theirs keeps it with their change', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('note.update', {
        noteId: ids.notes.krebs,
        fields: { Back: 'Better answer' },
      })
      await phone.bus.execute('card.delete', { cardIds: [ids.cards.krebs] }, { confirmed: true })
      await mac.bus.execute('sync.run')

      await phone.bus.execute('sync.run')
      expect(await conflicts(phone)).toMatchObject([{ kind: 'localDeleted' }])
      await phone.bus.execute('sync.conflict.resolveAll', { keep: 'theirs' })

      expect(await phone.bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
        fields: { Back: 'Better answer' },
      })
    })

    test('a change that no longer passes validation is a conflict with the reason', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute(
        'deck.delete',
        { deckId: ids.decks.chemistry, cards: 'moveTo', targetDeckId: ids.decks.biology },
        { confirmed: true },
      )
      await phone.bus.execute('note.create', {
        deckId: ids.decks.chemistry,
        noteTypeId: 'basic',
        fields: { Front: 'What is a base?', Back: 'A proton acceptor' },
        tags: [],
      })
      await mac.bus.execute('sync.run')

      await phone.bus.execute('sync.run')
      expect(await conflicts(phone)).toMatchObject([
        { kind: 'invalid', reason: expect.stringContaining('No deck') },
      ])
      await phone.bus.execute('sync.conflict.resolveAll', { keep: 'theirs' })
      expect(await phone.bus.query('card.count', { query: 'base' })).toBe(0)
    })

    test('changes to different fields of the same thing both apply', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('note.update', {
        noteId: ids.notes.krebs,
        fields: { Front: 'Krebs cycle yield?' },
      })
      await phone.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      await mac.bus.execute('sync.run')

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced', reapplied: 1 })
      expect(await phone.bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
        front: 'Krebs cycle yield?',
        flag: 'red',
      })
    })

    test('reviews of the same card on both devices are both kept and the schedule uses both', async () => {
      const { mac, phone, ids } = await twoDevices()
      for (const app of [mac, phone]) {
        await app.bus.execute('review.start', { scope: { kind: 'all' } })
        await grade(app, 'good')
        await endSession(app)
      }
      await mac.bus.execute('sync.run')

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      await mac.bus.execute('sync.run')
      for (const app of [mac, phone]) {
        expect(await app.bus.query('card.history.get', { cardId: ids.cards.krebs })).toHaveLength(2)
        expect(await app.bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
          reps: 2,
        })
      }
    })

    test('tags added on both devices are merged as sets', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('note.tags.update', { noteIds: [ids.notes.krebs], add: ['exam::june'] })
      await phone.bus.execute('note.tags.update', {
        noteIds: [ids.notes.krebs],
        add: ['metabolism'],
      })
      await mac.bus.execute('sync.run')

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      expect(await phone.bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
        tags: ['biology::krebs-cycle', 'exam::june', 'metabolism'],
      })
    })

    test('new things made on both devices never conflict', async () => {
      const { mac, phone, ids } = await twoDevices()
      for (const [app, front] of [
        [mac, 'From the Mac'],
        [phone, 'From the phone'],
      ] as const) {
        await app.bus.execute('note.create', {
          deckId: ids.decks.chemistry,
          noteTypeId: 'basic',
          fields: { Front: front, Back: 'A' },
          tags: [],
        })
      }
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')
      await mac.bus.execute('sync.run')

      for (const app of [mac, phone])
        expect(await app.bus.query('card.count', { query: 'from' })).toBe(2)
    })

    test('keeping theirs also drops the later local changes built on the dropped one', async () => {
      const { mac, phone, ids } = await twoDevices()
      const clozeId = ids.notes.cloze
      await mac.bus.execute('note.update', {
        noteId: clozeId,
        fields: { Text: 'The {{c1::mitochondrion}} is the powerhouse.' },
      })
      await phone.bus.execute('note.update', {
        noteId: clozeId,
        fields: { Text: '{{c1::Mitochondria}} make {{c2::ATP}} via {{c3::the Krebs cycle}}.' },
      })
      const third = (await phone.bus.query('card.search', { query: 'via' })).cards.find(
        (c) => c.slot === 'c3',
      )!
      await phone.bus.execute('card.flag', { cardIds: [third.id], flag: 'red' })
      await mac.bus.execute('sync.run')

      await phone.bus.execute('sync.run')
      const [conflict] = await conflicts(phone)
      const { alsoDropped } = await phone.bus.execute('sync.conflict.resolve', {
        conflictId: conflict!.id as string,
        keep: 'theirs',
      })

      expect(alsoDropped).toHaveLength(1)
      expect(await phone.bus.query('card.count', { query: 'is:flagged' })).toBe(0)
      expect(await phone.bus.query('card.count', { query: 'powerhouse' })).toBe(1)
    })

    test('while conflicts are open, data changes wait but reading goes on', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'A' })
      await phone.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'B' })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')

      await expect(
        phone.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' }),
      ).rejects.toMatchObject({ code: 'syncLocked' })
      expect(await phone.bus.query('card.count', { query: '' })).toBe(5)

      await phone.bus.execute('sync.conflict.resolveAll', { keep: 'theirs' })
      await phone.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
    })

    test('with automatic rebase off, incoming changes wait for review before applying', async () => {
      const { mac, phone, ids } = await twoDevices()
      await phone.bus.execute('settings.sync.autoRebase.set', { value: false })
      await mac.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      await phone.bus.execute('card.suspend', { cardIds: [ids.cards.acid[0]!] })
      await mac.bus.execute('sync.run')

      expect(await phone.bus.execute('sync.run')).toMatchObject({
        status: 'awaitingReview',
        incoming: 1,
      })
      expect(await phone.bus.query('card.count', { query: 'is:flagged' })).toBe(0)
      expect(await phone.bus.query('sync.incoming.get', {})).toMatchObject({ incoming: 1 })

      expect(await phone.bus.execute('sync.incoming.apply')).toEqual({
        incoming: 1,
        reapplied: 1,
        conflicts: 0,
      })
      expect(await phone.bus.query('card.count', { query: 'is:flagged' })).toBe(1)
      expect(await phone.bus.query('card.count', { query: 'is:suspended' })).toBe(1)
    })

    test('sync.local.discard drops local changes and takes the server’s state', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'A' })
      await phone.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'B' })
      await phone.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')

      expect(
        await phone.bus.execute(
          'sync.local.discard',
          { confirmation: 'discard' },
          { confirmed: true },
        ),
      ).toMatchObject({ discarded: 2 })
      expect(await deckName(phone, ids.decks.chemistry)).toBe('A')
      expect(await phone.bus.query('card.count', { query: 'is:flagged' })).toBe(0)
      expect(await phone.bus.query('sync.status.get')).toMatchObject({ state: 'idle', pending: 0 })
    })

    test('overwriting the server starts a new epoch; the other device reviews its earlier changes', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('deck.rename', { deckId: ids.decks.biology, name: 'Life sciences' })
      await phone.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })

      const { epochId } = await mac.bus.execute(
        'sync.remote.overwrite',
        { confirmation: 'overwrite' },
        { confirmed: true },
      )
      await phone.bus.execute('sync.run')
      expect(await conflicts(phone)).toMatchObject([{ kind: 'epoch' }])
      await phone.bus.execute('sync.conflict.resolveAll', { keep: 'mine' })
      await mac.bus.execute('sync.run')

      for (const app of [mac, phone]) {
        expect(await deckName(app, ids.decks.biology)).toBe('Life sciences')
        expect(await app.bus.query('card.count', { query: 'is:flagged' })).toBe(1)
        expect(await app.bus.query('sync.status.get')).toMatchObject({ epoch: epochId })
      }
    })

    test('a grade of a card deleted on the other device still counts, with no conflict', async () => {
      const { mac, phone, ids } = await twoDevices()
      await phone.bus.execute('review.start', { scope: { kind: 'all' } })
      await grade(phone, 'good')
      await endSession(phone)
      await mac.bus.execute('card.delete', { cardIds: [ids.cards.krebs] }, { confirmed: true })
      await mac.bus.execute('sync.run')

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      await mac.bus.execute('sync.run')
      for (const app of [mac, phone]) {
        expect(await app.bus.query('card.history.get', { cardId: ids.cards.krebs })).toHaveLength(1)
      }
    })

    test('a session left open on a previous day doesn’t block sync', async () => {
      const { phone } = await twoDevices()
      await phone.bus.execute('review.start', { scope: { kind: 'all' } })
      phone.clock.advance(DAY)

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
    })

    test('a replay that creates less keeps every later id on the right thing', async () => {
      const { mac, phone, ids } = await twoDevices()
      const note = { deckId: ids.decks.chemistry, noteTypeId: 'basic', tags: ['spanish'] }
      await mac.bus.execute('note.create', { ...note, fields: { Front: 'hola', Back: 'A' } })
      const { cardIds } = await phone.bus.execute('note.create', {
        ...note,
        fields: { Front: 'adiós', Back: 'A' },
      })
      await phone.bus.execute('card.suspend', { cardIds })
      await mac.bus.execute('sync.run')

      // On the phone's replay, topic `spanish` already exists: the card must keep its own id.
      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      expect(await phone.bus.query('card.get', { cardId: cardIds[0]! })).toMatchObject({
        front: 'adiós',
        suspended: true,
      })
    })

    test('a topic created on both devices is one topic, and changes to the local copy land on it', async () => {
      const { mac, phone } = await twoDevices()
      await mac.bus.execute('topic.create', { path: 'lang' })
      await phone.bus.execute('topic.create', { path: 'lang::verbs' })
      const phoneLang = (await phone.bus.query('topic.list', {})).find((t) => t.path === 'lang')!
      await phone.bus.execute('topic.pin', { topicId: phoneLang.id })
      await mac.bus.execute('sync.run')

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      await mac.bus.execute('sync.run')
      for (const app of [mac, phone]) {
        const topics = await app.bus.query('topic.list', { query: 'lang' })
        expect(topics.map((t) => [t.path, t.pinned])).toEqual([
          ['lang', true],
          ['lang::verbs', false],
        ])
      }
    })

    test('a deck created on both devices is one deck, with the cards made in either copy', async () => {
      const { mac, phone } = await twoDevices()
      for (const [app, front] of [
        [mac, 'hola'],
        [phone, 'adiós'],
      ] as const) {
        const { deckId } = await app.bus.execute('deck.create', { name: 'Spanish', color: 'rose' })
        await app.bus.execute('note.create', {
          deckId,
          noteTypeId: 'basic',
          fields: { Front: front, Back: 'A' },
          tags: [],
        })
      }
      await mac.bus.execute('sync.run')

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      await mac.bus.execute('sync.run')
      for (const app of [mac, phone]) {
        expect(
          (await app.bus.query('deck.list')).filter((d) => d.name === 'Spanish'),
        ).toMatchObject([{ total: 2 }])
      }
    })

    test('a device that restarts keeps its pending changes and syncs them', async () => {
      const { mac, phone, ids } = await twoDevices()
      await phone.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      const { cardIds } = await phone.bus.execute('note.create', {
        deckId: ids.decks.chemistry,
        noteTypeId: 'basic',
        fields: { Front: 'Made offline', Back: 'A' },
        tags: [],
      })

      const restarted = await restart(phone)
      expect(await restarted.bus.query('sync.status.get')).toMatchObject({ pending: 2 })
      expect(await restarted.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      await mac.bus.execute('sync.run')

      expect(await mac.bus.query('card.get', { cardId: cardIds[0]! })).toMatchObject({
        front: 'Made offline',
      })
      expect(await mac.bus.query('card.count', { query: 'is:flagged' })).toBe(1)
      expect(await restarted.bus.query('sync.status.get')).toMatchObject({ pending: 0 })
    })

    test('pending changes saved by a newer app version stop sync with "update Keiko"', async () => {
      const { phone } = await twoDevices()
      await phone.store.transaction(async (tx) => tx.enqueue({ v: 99, runId: 'from-the-future' }))

      await expect(phone.bus.execute('sync.run')).rejects.toMatchObject({
        code: 'failed',
        message: expect.stringContaining('Update Keiko'),
      })
      expect(await phone.bus.query('sync.status.get')).toMatchObject({
        state: 'blocked',
        reason: expect.stringContaining('Update Keiko'),
      })
    })

    test('an undo made offline syncs like any other change', async () => {
      const { mac, phone, ids } = await twoDevices()
      await phone.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      await phone.bus.execute('sync.run')
      await phone.bus.execute('app.undo')

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      await mac.bus.execute('sync.run')
      expect(await mac.bus.query('card.count', { query: 'is:flagged' })).toBe(0)
    })

    test('changes from a newer app version block sync and never leave editing locked', async () => {
      const { mac, phone, server, ids } = await twoDevices()
      const [event] = (await mac.store.events())
        .filter((e) => e.type === 'SettingChanged')
        .slice(0, 1)
      const future = {
        ...(event ?? (await mac.store.events())[0]!),
        id: 'from-the-future',
        version: 99,
      }
      await server.appendUnchecked('user-test', [future])

      await expect(phone.bus.execute('sync.run')).rejects.toMatchObject({
        message: expect.stringContaining('Update Keiko'),
      })
      expect(await phone.bus.query('sync.status.get')).toMatchObject({ state: 'blocked' })
      await expect(
        phone.bus.execute(
          'sync.remote.overwrite',
          { confirmation: 'overwrite' },
          { confirmed: true },
        ),
      ).rejects.toMatchObject({ message: expect.stringContaining('Update Keiko') })
      await phone.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
    })

    test('a command that commits as a rebase finishes is checked like the others, not pushed as it was', async () => {
      const { mac, phone, server, ids } = await twoDevices()
      await mac.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem (Mac)' })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('card.suspend', { cardIds: [ids.cards.krebs] })

      // The phone's store, wrapped so that a rename commits right before sync's first rebase: like
      // a command that passed the lock check just before the rebase took the lock.
      let late: (() => Promise<void>) | null = null
      const store = Object.create(phone.store) as DeviceStore
      store.rebase = async (build, options) => {
        const commit = late
        late = null
        await commit?.()
        return phone.store.rebase(build, options)
      }
      const device = createTestApp({
        server,
        deviceId: 'phone',
        idPrefix: 'phone-late-',
        stores: { store, localStore: phone.localStore },
      })
      late = async () => {
        device.syncLock.unlock()
        await device.bus.execute('deck.rename', {
          deckId: ids.decks.chemistry,
          name: 'Chem (phone)',
        })
        device.syncLock.lock()
      }

      // Its rename meets the Mac's: a conflict, not a silent overwrite.
      expect(await device.bus.execute('sync.run')).toMatchObject({ status: 'conflicts' })
      expect(await conflicts(device)).toMatchObject([
        { kind: 'field', fields: [{ field: 'name', mine: 'Chem (phone)', theirs: 'Chem (Mac)' }] },
      ])
    })

    test('a change undone before it was pushed is neither replayed nor pushed', async () => {
      const { mac, phone, server, ids } = await twoDevices()
      await mac.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem' })
      await mac.bus.execute('sync.run')
      const before = await server.head('user-test')
      await phone.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      await phone.bus.execute('app.undo')

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced', reapplied: 0 })
      expect(await server.head('user-test')).toBe(before)
      expect(phone.sync.dropped().map((d) => d.reason)).toEqual(['cancelled', 'cancelled'])
    })

    test('a delete undone offline never restores a stale copy over a remote edit', async () => {
      const { mac, phone, ids } = await twoDevices()
      await phone.bus.execute('card.delete', { cardIds: [ids.cards.krebs] }, { confirmed: true })
      await phone.bus.execute('app.undo')
      await mac.bus.execute('note.update', {
        noteId: ids.notes.krebs,
        fields: { Back: 'Mac edit' },
      })
      await mac.bus.execute('sync.run')

      // The delete and its undo cancel out: no conflict, and the Mac's edit stands everywhere.
      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      await mac.bus.execute('sync.run')
      for (const app of [mac, phone]) {
        expect(await app.bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
          fields: { Back: 'Mac edit' },
        })
      }
    })

    test('deleting a deck that now holds a card added elsewhere is a conflict naming the card', async () => {
      const { mac, phone, ids } = await twoDevices()
      const { cardIds } = await mac.bus.execute('note.create', {
        deckId: ids.decks.chemistry,
        noteTypeId: 'basic',
        fields: { Front: 'Added on the Mac', Back: 'A' },
        tags: [],
      })
      await mac.bus.execute('sync.run')
      await phone.bus.execute(
        'deck.delete',
        { deckId: ids.decks.chemistry, cards: 'delete' },
        { confirmed: true },
      )

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'conflicts' })
      expect(await conflicts(phone)).toMatchObject([
        {
          kind: 'widened',
          extraEffects: [{ entity: { kind: 'card', id: cardIds[0] }, effect: 'deleted' }],
        },
      ])
      await phone.bus.execute('sync.conflict.resolveAll', { keep: 'theirs' })
      expect(await phone.bus.query('card.get', { cardId: cardIds[0]! })).toMatchObject({
        front: 'Added on the Mac',
      })
    })

    test('setting tags that would remove a tag added elsewhere is a conflict', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('note.tags.update', { noteIds: [ids.notes.krebs], add: ['exam'] })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('note.tags.update', {
        noteIds: [ids.notes.krebs],
        set: ['metabolism'],
      })

      await phone.bus.execute('sync.run')
      expect(await conflicts(phone)).toMatchObject([
        { kind: 'widened', extraEffects: [{ effect: 'untagged', tag: 'exam' }] },
      ])
      await phone.bus.execute('sync.conflict.resolveAll', { keep: 'mine' })
      expect(await phone.bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
        tags: ['metabolism'],
      })
    })

    test('a change the server refuses becomes a conflict to drop, not a sync that keeps failing', async () => {
      const server = await backend.create({
        refuse: (event) =>
          event.type === 'DeckRenamed' && event.data.name === 'Forbidden'
            ? 'Name not allowed'
            : null,
      })
      const phone = createTestApp({ server, deviceId: 'phone' })
      const ids = await seed(phone)
      await phone.bus.execute('sync.run')
      await phone.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Forbidden' })
      await phone.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'conflicts' })
      expect(await conflicts(phone)).toMatchObject([
        {
          commandId: 'deck.rename',
          kind: 'invalid',
          reason: expect.stringContaining('Name not allowed'),
        },
      ])
      await phone.bus.execute('sync.conflict.resolveAll', { keep: 'theirs' })
      expect(await phone.bus.query('sync.status.get')).toMatchObject({ state: 'idle', pending: 0 })
      expect(await server.head('user-test')).toBeGreaterThan(0)
    })

    test('a push that sends one run twice is refused, and nothing of it is stored', async () => {
      const server = await backend.create()
      let answer: unknown
      const network = through(server, (inner) => ({
        push: async (request) =>
          (answer = await inner.push({ ...request, runs: [...request.runs, request.runs[0]!] })),
      }))
      const phone = createTestApp({ server: network, deviceId: 'phone' })
      await phone.bus.execute('deck.create', { name: 'Spanish', color: 'blue' })
      await phone.bus.execute('sync.run').catch(() => undefined)

      expect(answer).toMatchObject({
        ok: false,
        reason: 'invalid',
        message: expect.stringContaining('sent twice'),
      })
      expect(await server.head('user-test')).toBe(0)
    })

    test('undoing a pushed delete conflicts with an edit made elsewhere since, never overwriting it', async () => {
      const { mac, phone, ids } = await twoDevices()
      await phone.bus.execute('card.delete', { cardIds: [ids.cards.krebs] }, { confirmed: true })
      await phone.bus.execute('sync.run')
      await mac.bus.execute('note.update', {
        noteId: ids.notes.krebs,
        fields: { Back: 'Mac edit' },
      })
      await mac.bus.execute('sync.run')
      await mac.bus.execute('sync.conflict.resolveAll', { keep: 'mine' })

      await phone.bus.execute('app.undo')
      await phone.bus.execute('sync.run')
      expect(await conflicts(phone)).toMatchObject([{ commandId: 'app.undo', kind: 'field' }])
      await phone.bus.execute('sync.conflict.resolveAll', { keep: 'theirs' })
      await mac.bus.execute('sync.run')
      for (const app of [mac, phone]) {
        expect(await app.bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
          fields: { Back: 'Mac edit' },
        })
      }
    })

    test('renaming a topic moves tags added elsewhere to the new path, with no conflict', async () => {
      const { mac, phone, ids } = await twoDevices()
      await mac.bus.execute('note.tags.update', {
        noteIds: [ids.notes.krebs],
        add: ['biology::cell'],
      })
      await mac.bus.execute('sync.run')
      await phone.bus.execute('topic.rename', { topicId: ids.topics.cell, path: 'biology::cells' })

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      expect(await phone.bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
        tags: ['biology::cells', 'biology::krebs-cycle'],
      })
    })

    test('merging into a topic the card already has is a move, with no conflict', async () => {
      const { mac, phone, ids } = await twoDevices()
      const card = ids.cards.acid[0]!
      await mac.bus.execute('note.tags.update', {
        noteIds: [ids.notes.acid],
        add: ['biology::cell'],
      })
      await mac.bus.execute('sync.run')
      await phone.bus.execute(
        'topic.merge',
        { sourceId: ids.topics.cell, targetId: ids.topics.acids },
        { confirmed: true },
      )

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
      expect(await phone.bus.query('card.get', { cardId: card })).toMatchObject({
        tags: ['chemistry::acids'],
      })
    })

    test('undoing a pushed delete conflicts with tags added elsewhere since', async () => {
      const { mac, phone, ids } = await twoDevices()
      await phone.bus.execute('card.delete', { cardIds: [ids.cards.krebs] }, { confirmed: true })
      await phone.bus.execute('sync.run')
      await mac.bus.execute('note.tags.update', { noteIds: [ids.notes.krebs], add: ['exam'] })
      await mac.bus.execute('sync.run')
      await mac.bus.execute('sync.conflict.resolveAll', { keep: 'mine' })

      await phone.bus.execute('app.undo')
      await phone.bus.execute('sync.run')
      expect(await conflicts(phone)).toMatchObject([
        {
          commandId: 'app.undo',
          fields: expect.arrayContaining([expect.objectContaining({ field: 'tags' })]),
        },
      ])
    })

    test('a sync never starts during a review session', async () => {
      const { phone } = await twoDevices()
      await phone.bus.execute('review.start', { scope: { kind: 'all' } })

      await expect(phone.bus.execute('sync.run')).rejects.toMatchObject({ code: 'unavailable' })
      // Nor does applying incoming changes held for review (it rebases).
      await expect(phone.bus.execute('sync.incoming.apply')).rejects.toMatchObject({
        code: 'unavailable',
      })
    })

    test('overwriting never replaces history this device hasn’t seen, even after a restart', async () => {
      const { mac, phone, server, ids } = await twoDevices()
      await mac.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      await mac.bus.execute('sync.run')

      await expect(overwrite(phone)).rejects.toMatchObject({
        message: expect.stringContaining('Another device synced'),
      })
      expect(
        await (await server.projection('user-test')).get('cards', ids.cards.krebs),
      ).toMatchObject({
        flag: 'red',
      })

      const [event] = await mac.store.events()
      await server.appendUnchecked('user-test', [{ ...event!, id: 'from-the-future', version: 99 }])
      await expect(phone.bus.execute('sync.run')).rejects.toThrow('Update Keiko')
      const restarted = await restart(phone)
      expect(await restarted.bus.query('sync.status.get')).toMatchObject({ state: 'blocked' })
      await expect(overwrite(restarted)).rejects.toThrow('Update Keiko')
    })

    test('undoing a pushed deck.create after a card was added to it elsewhere is a conflict', async () => {
      const { mac, phone } = await twoDevices()
      const { deckId } = await phone.bus.execute('deck.create', { name: 'Physics', color: 'blue' })
      await phone.bus.execute('sync.run')
      await mac.bus.execute('sync.run')
      await mac.bus.execute('note.create', {
        deckId,
        noteTypeId: 'basic',
        fields: { Front: 'F = ?', Back: 'ma' },
        tags: [],
      })
      await mac.bus.execute('sync.run')

      await phone.bus.execute('app.undo')
      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'conflicts' })
      expect(await conflicts(phone)).toMatchObject([
        { commandId: 'app.undo', kind: 'invalid', reason: expect.stringContaining('deleted deck') },
      ])
      await phone.bus.execute('sync.conflict.resolveAll', { keep: 'theirs' })
      expect(await phone.bus.query('card.count', { query: 'deck:Physics' })).toBe(1)
    })

    test('a device whose clock is days ahead can’t push; the change waits as a conflict', async () => {
      const start = Date.UTC(2026, 0, 5, 9)
      const server = await backend.create({ now: () => start })
      const phone = createTestApp({ server, deviceId: 'phone', start: start + 3 * DAY })
      await phone.bus.execute('settings.general.weekStart.set', { value: 'sunday' })

      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'conflicts' })
      expect(await conflicts(phone)).toMatchObject([
        { kind: 'invalid', reason: expect.stringContaining('device clock') },
      ])
      expect(await server.head('user-test')).toBe(0)
    })

    test('discarding while a push is in flight waits for it, so device and server agree', async () => {
      const server = await backend.create()
      let pushStarted!: () => void
      const pushing = new Promise<void>((resolve) => (pushStarted = resolve))
      let release!: () => void
      const slow: TestSyncServer = {
        ...server,
        forUser(userId) {
          const inner = server.forUser(userId)
          return {
            ...inner,
            async push(request) {
              pushStarted()
              await new Promise<void>((resolve) => (release = resolve))
              return inner.push(request)
            },
          }
        },
      }
      const phone = createTestApp({ server: slow, deviceId: 'phone' })
      const ids = await seed(phone)

      const syncing = phone.bus.execute('sync.run')
      await pushing
      const discarding = phone.bus.execute(
        'sync.local.discard',
        { confirmation: 'discard' },
        { confirmed: true },
      )
      release()
      await syncing
      expect(await discarding).toMatchObject({ discarded: 0 })

      expect(await phone.bus.query('sync.status.get')).toMatchObject({
        state: 'idle',
        pending: 0,
        base: await server.head('user-test'),
      })
      expect(await phone.store.get('cards', ids.cards.krebs)).toEqual(
        await (await server.projection('user-test')).get('cards', ids.cards.krebs),
      )
    })

    test('a device’s own times stay its own when another device’s clock runs ahead', async () => {
      const start = Date.UTC(2026, 0, 5, 9)
      const server = await backend.create({ now: () => start })
      const mac = createTestApp({ server, deviceId: 'mac', start: start + 20 * HOUR })
      const phone = createTestApp({ server, deviceId: 'phone', start })
      await seed(mac)
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')

      const { deckId } = await phone.bus.execute('deck.create', { name: 'Physics', color: 'blue' })
      await phone.bus.execute('sync.run')
      await mac.bus.execute('sync.run')
      for (const app of [phone, mac]) {
        expect(await app.store.get('decks', deckId)).toMatchObject({ createdAt: start })
      }
    })

    test('a grade undone and redone elsewhere reschedules the card here too', async () => {
      const { mac, phone } = await twoDevices()
      await phone.bus.execute('review.start', { scope: { kind: 'all' } })
      const { cardId } = (await phone.bus.query('review.current.get'))!
      await grade(phone, 'good')
      await endSession(phone)
      await phone.bus.execute('sync.run')
      await mac.bus.execute('sync.run')
      await mac.bus.query('card.get', { cardId: cardId! })

      await phone.bus.execute('app.undo')
      phone.clock.advance(3 * DAY)
      await phone.bus.execute('app.redo')
      await phone.bus.execute('sync.run')
      await mac.bus.execute('sync.run')
      const fresh = await restart(mac)
      expect(await mac.bus.query('card.get', { cardId: cardId! })).toEqual(
        await fresh.bus.query('card.get', { cardId: cardId! }),
      )
    })

    test('reviews from devices with skewed clocks never schedule a card back in time', async () => {
      // 23:00 UTC: the Mac's clock is 3 h fast, so its review is dated the next day.
      const real = Date.UTC(2026, 0, 5, 23)
      const server = await backend.create({ now: () => real })
      const mac = createTestApp({ server, deviceId: 'mac', start: real + 3 * HOUR })
      const phone = createTestApp({ server, deviceId: 'phone', start: real })
      const ids = await seed(mac)
      const gradeKrebs = (app: TestApp) =>
        app.bus.execute('review.grade', {
          sessionId: nextReviewId(),
          cardId: ids.cards.krebs,
          rating: 'good',
          durationMs: 1000,
          revealMs: 500,
          reviewId: nextReviewId(),
        })
      await gradeKrebs(mac)
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')

      // Half an hour later the phone grades it too: after the Mac's review, dated before it.
      phone.clock.advance(HOUR / 2)
      await gradeKrebs(phone)
      const card = await phone.bus.query('card.get', { cardId: ids.cards.krebs })
      expect(card.stability).toBeGreaterThan(0)
      expect(card.due).toBeGreaterThan(real + 3 * HOUR)
    })

    test('a push gives the server each run’s command, params, time and time zone', async () => {
      const { mac, server, ids } = await twoDevices()
      await mac.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      await mac.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem' })
      await mac.bus.execute('app.undo')
      await mac.bus.execute('sync.run')

      // Undo runs too: the record is complete.
      const undo = mac.runs.findLast((r) => r.undoOf !== undefined)!
      expect(await server.run('user-test', undo.runId)).toMatchObject({
        params: null,
        undoOf: expect.any(String),
      })

      const run = mac.runs.findLast((r) => r.commandId === 'card.flag')!
      expect(await server.run('user-test', run.runId)).toMatchObject({
        commandId: 'card.flag',
        actor: 'user',
        params: { cardIds: [ids.cards.krebs], flag: 'red' },
        at: mac.clock.now(),
        timeZone: 'Europe/Paris',
      })
    })

    test('a change kept by one rebase and dropped by the next leaves no trace', async () => {
      const server = await backend.create()
      let dropNextPush = false
      const flaky: TestSyncServer = {
        ...server,
        forUser(userId) {
          const inner = server.forUser(userId)
          return {
            ...inner,
            async push(request) {
              if (dropNextPush) {
                dropNextPush = false
                throw new Error('The connection dropped')
              }
              return inner.push(request)
            },
          }
        },
      }
      const mac = createTestApp({ server, deviceId: 'mac' })
      const phone = createTestApp({ server: flaky, deviceId: 'phone' })
      const ids = await seed(mac)
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')

      // The phone's rename is replayed on the Mac's flag, but its push never arrives.
      await phone.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Physics' })
      await mac.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
      await mac.bus.execute('sync.run')
      dropNextPush = true
      await expect(phone.bus.execute('sync.run')).rejects.toThrow('connection dropped')

      // Now a deck named Physics exists remotely: the rename no longer fits, and is dropped.
      await mac.bus.execute('deck.create', { name: 'Physics', color: 'blue' })
      await mac.bus.execute('sync.run')
      expect(await phone.bus.execute('sync.run')).toMatchObject({ status: 'conflicts' })
      await phone.bus.execute('sync.conflict.resolveAll', { keep: 'theirs' })

      expect(await deckName(phone, ids.decks.chemistry)).toBe('Chemistry')
    })

    test('a fetch cut short resumes after what it staged; a new epoch starts it over', async () => {
      const server = await backend.create({ pageSize: 2 })
      const asked: number[] = []
      let pagesLeft = Infinity
      const network = through(server, (inner) => ({
        async pull(after, epoch) {
          asked.push(after)
          if (pagesLeft-- <= 0) throw new Error(DROPPED)
          return inner.pull(after, epoch)
        },
      }))
      const mac = createTestApp({ server, deviceId: 'mac' })
      const phone = createTestApp({ server: network, deviceId: 'phone' })
      const ids = await seed(mac)
      await mac.bus.execute('sync.run')

      pagesLeft = 2
      await expect(phone.bus.execute('sync.run')).rejects.toThrow(DROPPED)
      expect(await phone.store.staged({ limit: 10 })).toHaveLength(4)
      // After a restart, the fetch carries on after the staged events.
      pagesLeft = Infinity
      asked.length = 0
      const restarted = await restart(phone)
      await restarted.bus.execute('sync.run')
      expect(asked[0]).toBe(4)
      expect(await cards(restarted)).toEqual(await cards(mac))

      // Cut short again, then the Mac replaces the history: the staged events go.
      const all = (await cards(mac)).map(([cardId]) => cardId!)
      await mac.bus.execute('card.flag', { cardIds: all, flag: 'red' })
      await mac.bus.execute('sync.run')
      pagesLeft = 1
      await expect(restarted.bus.execute('sync.run')).rejects.toThrow(DROPPED)
      expect(await restarted.store.staged({ limit: 10 })).toHaveLength(2)
      await mac.bus.execute('note.update', { noteId: ids.notes.krebs, fields: { Back: 'After' } })
      await overwrite(mac)
      pagesLeft = Infinity
      await restarted.bus.execute('sync.run')
      expect(await cards(restarted)).toEqual(await cards(mac))
      expect(await restarted.bus.query('sync.status.get')).toMatchObject({
        state: 'idle',
        epoch: (await mac.bus.query('sync.status.get')).epoch,
      })
    })

    test('a force push goes in parts: the server switches at the last, and drops an abandoned one', async () => {
      const server = await backend.create()
      let dropPart: number | null = null
      const network = through(server, (inner) => ({
        async overwrite(request) {
          if (request.part === dropPart) throw new Error(DROPPED)
          return inner.overwrite(request)
        },
      }))
      const mac = createTestApp({ server: network, deviceId: 'mac', sync: { overwritePart: 3 } })
      const phone = createTestApp({ server, deviceId: 'phone' })
      const ids = await seed(mac)
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')
      const before = {
        head: await server.head('user-test'),
        status: await phone.bus.query('sync.status.get'),
      }

      dropPart = 2
      await mac.bus.execute('note.update', { noteId: ids.notes.krebs, fields: { Back: 'Forced' } })
      await expect(overwrite(mac)).rejects.toThrow(DROPPED)
      // The parts that arrived are held aside: the history is as it was.
      expect(await server.head('user-test')).toBe(before.head)
      await phone.bus.execute('sync.run')
      expect(await phone.bus.query('sync.status.get')).toMatchObject({ epoch: before.status.epoch })

      // A new force push starts over (the abandoned parts are dropped) and completes.
      dropPart = null
      await overwrite(mac)
      await phone.bus.execute('sync.run')
      expect(await phone.bus.query('sync.status.get')).not.toMatchObject({
        epoch: before.status.epoch,
      })
      expect(await cards(phone)).toEqual(await cards(mac))
      expect(await phone.bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
        fields: { Back: 'Forced' },
      })
    })

    test('a push goes in batches; one refused partway keeps the batches already accepted', async () => {
      const server = await backend.create()
      let pushes = 0
      let beforeSecond: (() => Promise<void>) | undefined
      const network = through(server, (inner) => ({
        async push(request) {
          if (++pushes === 2) await beforeSecond?.()
          return inner.push(request)
        },
      }))
      const mac = createTestApp({ server, deviceId: 'mac' })
      const phone = createTestApp({ server: network, deviceId: 'phone', sync: { pushBatch: 1 } })
      const ids = await seed(mac)
      await mac.bus.execute('sync.run')
      await phone.bus.execute('sync.run')
      pushes = 0
      await phone.bus.execute('topic.update', { topicId: ids.topics.krebs, title: 'Krebs' })
      await phone.bus.execute('note.update', { noteId: ids.notes.krebs, fields: { Back: 'Phone' } })
      await phone.bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Chem' })
      // The Mac pushes between the phone's first and second batches.
      beforeSecond = async () => {
        beforeSecond = undefined
        await mac.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'red' })
        await mac.bus.execute('sync.run')
      }

      await phone.bus.execute('sync.run')

      const log = await (await server.projection('user-test')).events()
      const tail = log.slice(-4).map((event) => [event.meta.deviceId, event.meta.commandId])
      expect(tail).toEqual([
        ['phone', 'topic.update'],
        ['mac', 'card.flag'],
        ['phone', 'note.update'],
        ['phone', 'deck.rename'],
      ])
      expect(await phone.bus.query('sync.status.get')).toMatchObject({ state: 'idle', pending: 0 })
      await mac.bus.execute('sync.run')
      expect(await cards(mac)).toEqual(await cards(phone))
    })
  })
}
