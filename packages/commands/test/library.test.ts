import { describe, expect, test } from 'vitest'
import { utf8 } from '@keiko/core'
import { createTestApp, createTestServer, type TestApp } from '../src/testing/index.ts'
import { seed } from './fixture.ts'

const decks = async (app: TestApp) =>
  (await app.bus.query('deck.list')).map((deck) => deck.name).toSorted()

/** A library file `from` exported, picked on `to`'s device. */
async function exported(from: TestApp, to: TestApp) {
  const file = await from.bus.execute('library.export', { media: true })
  return to.libraryFiles.put(from.libraryFiles.exports.get(file.blobId)!.bytes)
}

describe('library files', () => {
  test('a library file made on one device replaces another’s library, with its files', async () => {
    const mac = createTestApp({ deviceId: 'mac' })
    await seed(mac)
    // A file holding zip markers (as a .docx or a picture can): read by the zip's directory, it
    // comes back whole.
    const picture = utf8('PK\u0003\u0004 a picture PK\u0007\u0008 of a cell PK\u0001\u0002')
    const blobId = mac.libraryFiles.put(picture)
    mac.files.upload(blobId)
    await mac.bus.execute('media.add', { name: 'cell.png', blobId, size: picture.length })

    const other = createTestApp({ deviceId: 'other' })
    await other.bus.execute('deck.create', { name: 'Mine', color: 'blue' })
    const picked = await exported(mac, other)
    const { backupId } = await other.bus.execute(
      'library.import',
      {
        blobId: picked,
        confirmation: 'replace',
        account: false,
      },
      { confirmed: true },
    )

    expect(await decks(other)).toEqual(await decks(mac))
    expect(await other.bus.query('card.count', { query: '' })).toBe(
      await mac.bus.query('card.count', { query: '' }),
    )
    expect(other.libraryFiles.held.get(blobId)).toEqual(picture)
    // The library it replaced is kept, and the library goes on from the imported one.
    expect(other.deviceBackups).toContain(backupId)
    await other.bus.execute('deck.create', { name: 'After', color: 'green' })
    expect(await decks(other)).toContain('After')
  })

  test('an earlier version kept before a replace brings the library back', async () => {
    const mac = createTestApp({ deviceId: 'mac' })
    await seed(mac)
    const other = createTestApp({ deviceId: 'other' })
    await other.bus.execute('deck.create', { name: 'Mine', color: 'blue' })
    await other.bus.execute(
      'library.import',
      { blobId: await exported(mac, other), confirmation: 'replace', account: false },
      { confirmed: true },
    )
    const [before] = await other.bus.query('library.version.list')
    expect(before).toMatchObject({ reason: 'file' })

    await other.bus.execute(
      'library.version.restore',
      { versionId: before!.id, confirmation: 'replace', account: false },
      { confirmed: true },
    )

    expect(await decks(other)).toEqual(['Mine'])
    // The library it replaced is an earlier version in turn.
    expect((await other.bus.query('library.version.list'))[0]).toMatchObject({ reason: 'version' })
  })

  test('signed in, an imported library replaces the account’s, and other devices follow', async () => {
    const server = createTestServer()
    const mac = createTestApp({ server, deviceId: 'mac' })
    const phone = createTestApp({ server, deviceId: 'phone' })
    await seed(mac)
    await mac.bus.execute('sync.run')
    await phone.bus.execute('sync.run')
    const elsewhere = createTestApp({ deviceId: 'elsewhere' })
    await elsewhere.bus.execute('deck.create', { name: 'Imported', color: 'blue' })

    await mac.bus.execute(
      'library.import',
      {
        blobId: await exported(elsewhere, mac),
        confirmation: 'replace',
        account: true,
      },
      { confirmed: true },
    )

    expect(await decks(mac)).toEqual(['Imported'])
    expect(await mac.bus.query('sync.status.get')).toMatchObject({ pending: 0 })
    // The phone has nothing of its own pending: it takes the account's new library.
    await phone.bus.execute('sync.run')
    expect(await decks(phone)).toEqual(['Imported'])
  })

  test('an import refused before it starts leaves none of the file’s files on the device', async () => {
    const elsewhere = createTestApp({ deviceId: 'elsewhere' })
    const picture = utf8('a picture')
    const blobId = elsewhere.libraryFiles.put(picture)
    elsewhere.files.upload(blobId)
    await elsewhere.bus.execute('media.add', { name: 'pic.png', blobId, size: picture.length })
    // A library that syncs with an account can't be replaced on the device alone.
    const mac = createTestApp({ server: createTestServer(), deviceId: 'mac' })
    await seed(mac)
    await mac.bus.execute('sync.run')

    await expect(
      mac.bus.execute(
        'library.import',
        { blobId: await exported(elsewhere, mac), confirmation: 'replace', account: false },
        { confirmed: true },
      ),
    ).rejects.toMatchObject({ code: 'failed' })
    expect(mac.libraryFiles.held.has(blobId)).toBe(false)
  })

  test('a file that isn’t a library is refused, and nothing changes', async () => {
    const app = createTestApp()
    await seed(app)
    const before = await decks(app)
    const picked = app.libraryFiles.put(utf8('not a library'))

    await expect(
      app.bus.execute(
        'library.import',
        { blobId: picked, confirmation: 'replace', account: false },
        { confirmed: true },
      ),
    ).rejects.toMatchObject({ code: 'failed' })
    expect(await decks(app)).toEqual(before)
  })
})

/** A file id made of one digit. */
const hash = (digit: string) => digit.repeat(64)

describe('deleted items', () => {
  test('library.deleted.purge deletes what was deleted for good, with its history and the media nothing uses', async () => {
    const app = createTestApp()
    const { bus, store, files } = app
    const ids = await seed(app)
    files.upload(hash('a'))
    files.upload(hash('b'))
    await bus.execute('media.add', { name: 'used.png', blobId: hash('a'), size: 100 })
    await bus.execute('media.add', { name: 'unused.png', blobId: hash('b'), size: 100 })
    await bus.execute('note.create', {
      deckId: ids.decks.chemistry,
      noteTypeId: 'basic',
      fields: { Front: 'Which flask? <img src="used.png">', Back: 'Erlenmeyer' },
      tags: [],
    })
    // A deck deleted as before: its cards and notes deleted, their review kept.
    await bus.execute('review.start', { scope: { kind: 'deck', deckId: ids.decks.biology } })
    const current = (await bus.query('review.current.get'))!
    await bus.execute('review.grade', {
      sessionId: current.sessionId,
      cardId: current.cardId!,
      rating: 'good',
      durationMs: 5000,
      revealMs: 2000,
      reviewId: '00000000-0000-7000-8000-000000000001',
    })
    await bus.execute(
      'deck.delete',
      { deckId: ids.decks.biology, cards: 'delete' },
      { confirmed: true },
    )

    expect(await bus.execute('library.deleted.purge', undefined, { confirmed: true })).toEqual({
      cards: 3,
      reviews: 1,
      notes: 2,
      decks: 2,
      media: 1,
    })

    expect(await store.all('reviews')).toEqual([])
    expect(await bus.query('stats.summary.get', { range: 'all' })).toMatchObject({ reviews: 0 })
    expect(await store.get('notes', ids.notes.krebs)).toBeUndefined()
    expect(await store.get('decks', ids.decks.biology)).toBeUndefined()
    expect(await store.get('notes', ids.notes.acid)).toMatchObject({ deleted: false })
    expect((await store.all('media')).map((file) => file.name)).toEqual(['used.png'])
    await expect(bus.execute('app.undo')).rejects.toMatchObject({ code: 'unavailable' })
  })
})

test('library.detach: a library that left its account goes whole to the next one', async () => {
  const server = createTestServer()
  const ada = { userId: 'user-ada', name: 'Ada', email: null, image: null }
  const mac = createTestApp({ server, deviceId: 'mac', userId: 'user-ada' })
  await seed(mac)
  await mac.bus.execute('account.signIn', { account: ada })
  await mac.bus.execute('sync.run')
  await mac.bus.execute('account.signOut', undefined, { confirmed: true })

  await mac.bus.execute('library.detach')

  expect(await mac.store.get('account', 'device')).toMatchObject({
    libraryUserId: null,
    offline: true,
  })
  // Bob signs in on the same library: everything goes up to his account.
  const asBob = createTestApp({ server, deviceId: 'mac', userId: 'user-bob', store: mac.store })
  const bob = { ...ada, userId: 'user-bob', name: 'Bob' }
  await asBob.bus.execute('account.signIn', { account: bob })
  await asBob.bus.execute('sync.run')
  const phone = createTestApp({ server, deviceId: 'phone', userId: 'user-bob' })
  await phone.bus.execute('sync.run')
  expect(await decks(phone)).toEqual(await decks(mac))
})
