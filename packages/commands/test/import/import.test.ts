import { describe, expect, test } from 'vitest'
import { sample } from '@keiko/anki/testing'
import { batchRows, derivedId, tableNames, upcastEvent, type StoredEvent } from '@keiko/core'
import { createMemoryStore, createMemorySyncServer } from '@keiko/data'
import { abortImport, runImport } from '../../src/index.ts'
import { createTestApp, type TestApp } from '../../src/testing/index.ts'
import { ankiFiles, importingApp, stopAfter, variant } from './helpers.ts'

const IMPORT = '0199f000-0000-7000-8000-000000000001'
const SECOND = '0199f000-0000-7000-8000-000000000002'
const THIRD = '0199f000-0000-7000-8000-000000000003'
const noteOf = (guid: string) => derivedId(`anki:note:${guid}`)
/** The Keiko card an Anki card of the sample becomes. */
function idOf(card: (typeof sample.content.cards)[number]) {
  const note = sample.content.notes.find((n) => n.id === card.noteId)!
  const slot = note.noteTypeId === 1002 ? `c${card.ord + 1}` : `t${card.ord}`
  return `${noteOf(note.guid)}.${slot}`
}
const cardCount = (app: TestApp) => app.bus.query('card.count', { query: '' })
const reviewCount = async (app: TestApp) =>
  (await app.bus.query('stats.summary.get', { range: 'all' })).reviews
const deckNamed = async (app: TestApp, name: string) =>
  (await app.store.all('decks')).find((deck) => !deck.deleted && deck.name === name)

/** The tables `events` project to, each event in its own transaction, as a device applies them. */
async function project(events: readonly StoredEvent[]) {
  const store = createMemoryStore()
  for (const event of events) await store.transaction(async (tx) => tx.append(event))
  const tables: Record<string, unknown[]> = {}
  for (const name of tableNames) {
    tables[name] = (await store.all(name)).toSorted((a, b) => (a.id < b.id ? -1 : 1))
  }
  return tables
}

describe('Anki import', () => {
  test('an Anki package imports with its decks, presets, notes, cards and history', async () => {
    const files = ankiFiles()
    const app = await importingApp(files)
    // Without the sample's forget, so the first card keeps its history's schedule.
    const reviewed = variant((c) => {
      c.content.reviews = c.content.reviews.filter((r) => r.kind !== 'manual')
      // New cards in the opposite order to their notes' creation, as after repositioning.
      for (const card of c.content.cards) if (card.type === 0) card.due = 1000 - card.due
    })
    await files.upload('pkg', reviewed)
    const before = await app.bus.query('card.count', { query: '' })

    const inspected = await app.bus.query('import.inspect', { blobId: 'pkg' })
    expect(inspected).toMatchObject({
      generation: 'latest',
      totals: { notes: 12, cards: 18, reviews: 6, media: 2 },
      scheduler: 'fsrs',
      alreadyHere: 0,
    })
    expect(inspected.notKept).toHaveLength(1)

    const progress = await runImport(
      app.bus,
      { importId: IMPORT, blobId: 'pkg', name: 'sample.apkg' },
      { notesPerStep: 5, mediaPerStep: 1 },
    )

    // Every note and card; reviews are the answers (Anki's own reschedule is dropped).
    expect(progress).toMatchObject({
      status: 'finished',
      done: { notes: 12, cards: 18, reviews: 5, media: 2 },
    })
    expect(await app.bus.query('card.count', { query: '' })).toBe(before + 18)
    // Decks by path, a filtered deck's card back home, the preset and a deck's own limits.
    const verbs = await deckNamed(app, 'Verbs')
    expect(verbs).toBeDefined()
    expect(await deckNamed(app, 'Cram')).toBeUndefined()
    const deck = await app.bus.query('deck.get', { deckId: verbs!.id })
    expect(deck.effective).toMatchObject({
      newPerDay: 5,
      maxReviewsPerDay: 50,
      learningSteps: ['5m', '1h', '1d'],
      desiredRetention: 0.85,
    })
    // Note types keep their templates; a name in use gets "(Anki)".
    const types = await app.bus.query('noteType.list')
    expect(types.map((type) => type.name)).toEqual(
      expect.arrayContaining(['Basic (Anki)', 'Cloze (Anki)']),
    )

    const cardsOf = (index: number) =>
      app.bus.query('card.get', { cardId: idOf(sample.content.cards[index]!) })
    // Its last answer that reschedules was Again while relearning (the cram after it doesn't count).
    expect(await cardsOf(0)).toMatchObject({ flag: 'red', state: 'relearning' })
    expect(await cardsOf(1)).toMatchObject({ suspended: true })
    expect(await cardsOf(4)).toMatchObject({ deckId: verbs!.id, flag: 'purple' })
    // History: the answers in time order, the filtered deck's one counted but not rescheduling.
    const history = await app.bus.query('card.history.get', { cardId: (await cardsOf(0)).id })
    expect(history.map((r) => [r.rating, r.scheduled])).toEqual([
      ['good', true],
      ['good', true],
      ['again', true],
      ['hard', false],
    ])
    // Tags became topics.
    expect(await app.bus.query('topic.list', {})).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'lang::verbs' })]),
    )
    // New cards in Anki's order, though made over several steps.
    const fresh = reviewed.content.cards
      .filter((card) => card.type === 0)
      .toSorted((a, b) => a.due - b.due)
      .map(idOf)
    const queued = (await app.store.all('schedules'))
      .filter((row) => row.newOrder !== null && fresh.includes(row.id))
      .toSorted((a, b) => (a.newOrder! < b.newOrder! ? -1 : 1))
      .map((row) => row.id)
    expect(queued).toEqual(fresh)
    // The drift report compares the card Anki has in review.
    expect((await app.bus.query('import.get', { importId: IMPORT })).drift).toMatchObject({
      compared: 1,
      furthest: [{ cardId: (await cardsOf(0)).id }],
    })

    // Only the decks chosen bring cards: Verbs alone brings its cards, not its parent's.
    // A deck id the package doesn't have (a card whose deck is gone) brings nothing.
    const nested = variant((c) => {
      for (const card of c.content.cards) if (card.deckId === 1) card.deckId = 10
      c.content.cards.at(-1)!.deckId = 777
    }, reviewed)
    await files.upload('nested', nested)
    const verbsOnly = await importingApp(files)
    const partial = await runImport(verbsOnly.bus, {
      importId: SECOND,
      blobId: 'nested',
      sourceDecks: [11, 777],
    })
    const inVerbs = nested.content.cards.filter(
      (card) => (card.originalDeckId || card.deckId) === 11,
    )
    expect(partial.status).toBe('finished')
    expect(await cardCount(verbsOnly)).toBe(before + inVerbs.length)
  })

  test('an import’s batch events project as their rows would, one by one', async () => {
    const files = ankiFiles()
    const app = await importingApp(files)
    await files.upload('pkg', sample)
    await runImport(
      app.bus,
      { importId: IMPORT, blobId: 'pkg', name: 'sample.apkg' },
      { notesPerStep: 5, mediaPerStep: 1 },
    )
    const log = await app.store.events()
    expect(log.some((event) => event.type === 'ImportBatchAdded')).toBe(true)
    const rows = log.flatMap((event) =>
      event.type === 'ImportBatchAdded'
        ? batchRows(upcastEvent(event) as Parameters<typeof batchRows>[0])
        : [event],
    )
    expect(await project(log)).toEqual(await project(rows as StoredEvent[]))
  })

  test('an interrupted import resumes where it stopped; a re-import adds only what is missing', async () => {
    const files = ankiFiles()
    const app = await importingApp(files)
    // Without the forget, so the first step has a card in review to compare with Anki.
    const reviewed = variant((c) => {
      c.content.reviews = c.content.reviews.filter((r) => r.kind !== 'manual')
    })
    await files.upload('pkg', reviewed)
    const before = await cardCount(app)

    // Stopped after its media and first notes step (a cancel, or the app closed).
    const stopped = await runImport(
      app.bus,
      { importId: IMPORT, blobId: 'pkg' },
      { notesPerStep: 5, ...stopAfter(2) },
    )
    expect(stopped).toMatchObject({ status: 'running', done: { notes: 5, media: 2 } })
    // A step run again (a retry, a replay) changes nothing, its drift counted once.
    const once = await app.bus.query('import.get', { importId: IMPORT })
    expect(once.drift.compared).toBeGreaterThan(0)
    await app.bus.execute('import.run', {
      importId: IMPORT,
      step: { kind: 'notes', after: null, limit: 5 },
    })
    expect(await app.bus.query('import.get', { importId: IMPORT })).toEqual(once)
    expect(await cardCount(app)).toBe(before + 7)

    const resumed = await runImport(
      app.bus,
      { importId: IMPORT, blobId: 'pkg' },
      { notesPerStep: 5 },
    )
    expect(resumed).toMatchObject({
      status: 'finished',
      done: { notes: 12, cards: 18, reviews: 5, media: 2 },
    })
    expect(await cardCount(app)).toBe(before + 18)

    // The file again, grown in Anki: a new note, and a new answer on a card already here.
    const grown = variant((c) => {
      const note = { ...c.content.notes[0]!, id: 1_700_000_100_000, guid: 'guid-new' }
      const card = { ...c.content.cards[0]!, id: note.id + 1, noteId: note.id, type: 0, queue: 0 }
      c.content.notes.push(note)
      c.content.cards.push(card)
      c.content.reviews.push({ ...c.content.reviews.at(-1)!, id: 1_700_990_000_000 })
    }, reviewed)
    await files.upload('grown', grown)
    expect(await app.bus.query('import.inspect', { blobId: 'grown' })).toMatchObject({
      alreadyHere: 12,
    })
    const again = await runImport(app.bus, { importId: SECOND, blobId: 'grown' })
    expect(again.done).toEqual({ notes: 1, cards: 1, reviews: 1, media: 0 })
    expect(await cardCount(app)).toBe(before + 19)

    // A note deleted since, imported again, comes back with its history.
    const first = idOf(sample.content.cards[0]!)
    const history = await app.bus.query('card.history.get', { cardId: first })
    const card = await app.bus.query('card.get', { cardId: first })
    await app.bus.execute('note.delete', { noteIds: [card.noteId] }, { confirmed: true })
    const back = await runImport(app.bus, { importId: THIRD, blobId: 'grown' })
    expect(back.done).toMatchObject({ notes: 1, cards: 1, reviews: 0 })
    expect(await app.bus.query('card.history.get', { cardId: first })).toEqual(history)
    expect(await app.bus.query('card.get', { cardId: first })).toMatchObject({
      state: card.state,
      due: card.due,
    })
  })

  test('an unfinished import can be aborted: what it brought goes, and its steps stop', async () => {
    const files = ankiFiles()
    const app = await importingApp(files)
    await files.upload('pkg')
    const snapshot = async () => ({
      cards: await cardCount(app),
      reviews: await reviewCount(app),
      decks: (await app.store.all('decks')).filter((d) => !d.deleted).length,
      presets: (await app.bus.query('preset.list')).length,
      noteTypes: (await app.bus.query('noteType.list')).length,
      topics: (await app.bus.query('topic.list', {})).length,
      media: (await app.store.all('media')).filter((m) => !m.deleted).length,
    })
    const before = await snapshot()

    await runImport(
      app.bus,
      { importId: IMPORT, blobId: 'pkg' },
      { notesPerStep: 5, ...stopAfter(2) },
    )
    expect(await snapshot()).not.toEqual(before)
    // One import at a time: another can't start until this one is finished or aborted.
    await expect(runImport(app.bus, { importId: SECOND, blobId: 'pkg' })).rejects.toMatchObject({
      code: 'failed',
      data: { importId: IMPORT },
    })
    await abortImport(app.bus, IMPORT)

    expect(await snapshot()).toEqual(before)
    expect(await app.bus.query('import.get', { importId: IMPORT })).toMatchObject({
      status: 'aborted',
    })
    await expect(
      app.bus.execute('import.run', {
        importId: IMPORT,
        step: { kind: 'notes', after: null, limit: 5 },
      }),
    ).rejects.toMatchObject({ code: 'failed' })

    // A finished import is ordinary data: it can't be aborted.
    await runImport(app.bus, { importId: SECOND, blobId: 'pkg' })
    await expect(abortImport(app.bus, SECOND)).rejects.toMatchObject({ code: 'failed' })
    const imported = await snapshot()

    // Aborting a re-import takes back only what it added, history on cards already here too.
    const grown = variant((c) => {
      c.content.reviews.push({ ...c.content.reviews.at(-1)!, id: 1_700_990_000_000 })
    })
    await files.upload('grown', grown)
    await runImport(app.bus, { importId: THIRD, blobId: 'grown' }, stopAfter(2))
    expect(await reviewCount(app)).toBe(imported.reviews + 1)
    await abortImport(app.bus, THIRD)
    expect(await snapshot()).toEqual(imported)
  })

  test('two devices importing the same file end with one copy; an abort stops the other’s steps', async () => {
    const server = createMemorySyncServer()
    const [macFiles, phoneFiles] = [ankiFiles(), ankiFiles()]
    const mac = createTestApp({ server, deviceId: 'mac', anki: macFiles.service })
    const phone = createTestApp({ server, deviceId: 'phone', anki: phoneFiles.service })
    await macFiles.upload('pkg')
    await phoneFiles.upload('pkg')

    await runImport(mac.bus, { importId: IMPORT, blobId: 'pkg' }, { notesPerStep: 5 })
    await runImport(phone.bus, { importId: SECOND, blobId: 'pkg' }, { notesPerStep: 4 })
    await mac.bus.execute('sync.run')
    await phone.bus.execute('sync.run')
    await mac.bus.execute('sync.run')
    for (const app of [mac, phone]) {
      expect(await cardCount(app)).toBe(18)
      expect((await app.store.all('notes')).filter((n) => !n.deleted)).toHaveLength(12)
      expect(await reviewCount(app)).toBe(5)
    }

    // The Mac imports another file, partly; the phone aborts it while the Mac goes on offline.
    const other = variant((c) => {
      for (const note of c.content.notes) note.guid = `${note.guid}-other`
    })
    await macFiles.upload('other', other)
    await runImport(
      mac.bus,
      { importId: THIRD, blobId: 'other' },
      { notesPerStep: 5, ...stopAfter(2) },
    )
    await mac.bus.execute('sync.run')
    await phone.bus.execute('sync.run')
    await abortImport(phone.bus, THIRD)
    await phone.bus.execute('sync.run')
    await runImport(mac.bus, { importId: THIRD, blobId: 'other' }, { notesPerStep: 5 })

    // Its later steps (and its finish) no longer apply: dropped, nothing of that file left.
    expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'conflicts' })
    const conflicts = (await mac.bus.query('sync.conflict.list')) as { reason: string | null }[]
    expect(conflicts.length).toBeGreaterThan(0)
    expect(conflicts.every((c) => c.reason === 'This import was aborted')).toBe(true)
    await mac.bus.execute('sync.conflict.resolveAll', { keep: 'theirs' })
    expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
    expect(await mac.bus.query('import.get', { importId: THIRD })).toMatchObject({
      status: 'aborted',
    })
    expect(await cardCount(mac)).toBe(18)
  })

  test('media map by name; a name holding other content is renamed and the fields follow', async () => {
    const files = ankiFiles()
    const app = await importingApp(files)
    await files.upload('pkg')
    await runImport(app.bus, { importId: IMPORT, blobId: 'pkg' })
    const media = async () =>
      Object.fromEntries(
        (await app.store.all('media')).filter((m) => !m.deleted).map((m) => [m.name, m.blobId]),
      )
    const first = await media()
    expect(Object.keys(first).toSorted()).toEqual(['a.png', 'b c.mp3'])

    // Another file with its own a.png (and the same "b c.mp3"), on notes of its own.
    const other = variant((c) => {
      c.media[0]!.data = Uint8Array.from([1, 2, 3])
      for (const note of c.content.notes) note.guid = `${note.guid}-other`
    })
    await files.upload('other', other)
    await runImport(app.bus, { importId: SECOND, blobId: 'other' })

    const after = await media()
    const renamed = Object.keys(after).find((name) => /^a-[0-9a-f]{8}\.png$/.test(name))
    expect(Object.keys(after)).toHaveLength(3)
    expect(after['a.png']).toBe(first['a.png'])
    expect(renamed).toBeDefined()
    // Its notes point at the renamed file; the first import's still at the original.
    const fieldOf = async (guid: string) =>
      (await app.store.get('notes', noteOf(guid)))!.fields['f1']
    expect(await fieldOf('guid-0-other')).toBe(`A0 <img src="${renamed}">`)
    expect(await fieldOf('guid-0')).toBe('A0 <img src="a.png">')

    // A third file with that same other a.png: kept already, under the name its fields now use.
    const third = variant((c) => {
      for (const note of c.content.notes) note.guid = `${note.guid}-third`
    }, other)
    await files.upload('third', third)
    await runImport(app.bus, { importId: THIRD, blobId: 'third' })
    expect(await media()).toEqual(after)
    expect(await fieldOf('guid-0-other-third')).toBe(`A0 <img src="${renamed}">`)
  })
})
