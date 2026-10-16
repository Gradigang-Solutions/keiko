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
    expect((await other.store.backups()).map((backup) => backup.id)).toContain(backupId)
    await other.bus.execute('deck.create', { name: 'After', color: 'green' })
    expect(await decks(other)).toContain('After')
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

    const { epochId } = await mac.bus.execute(
      'library.import',
      {
        blobId: await exported(elsewhere, mac),
        confirmation: 'replace',
        account: true,
      },
      { confirmed: true },
    )

    expect(epochId).toEqual(expect.any(String))
    expect(await decks(mac)).toEqual(['Imported'])
    expect(await mac.bus.query('sync.status.get')).toMatchObject({ pending: 0, epoch: epochId })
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
