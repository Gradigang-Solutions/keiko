import { createTestApp } from '@keiko/commands/testing'
import { expect, test } from 'vitest'
import { testServer } from './testServer.ts'

const server = testServer()
const { newUser, signIn } = server

/** A signed-in device of a new user, and how to read the user's decks on the server. */
async function library() {
  const userId = await newUser()
  const session = await signIn(userId)
  const device = createTestApp({ server: { forUser: () => session.sync }, deviceId: 'mac' })
  const decks = () =>
    server.libraries.storage.read(userId, async (stored) =>
      (await stored.rows(0, Number.MAX_SAFE_INTEGER))
        .flatMap((row) =>
          row.table === 'decks' && row.row && !(row.row as { deleted: boolean }).deleted
            ? [(row.row as { name: string }).name]
            : [],
        )
        .toSorted(),
    )
  return { userId, session, device, decks }
}

const deckId = '0199f000-0000-7000-8000-000000000001'
const upload = (device: ReturnType<typeof createTestApp>) =>
  device.bus.execute('sync.remote.overwrite', { confirmation: 'overwrite' }, { confirmed: true })

test('a restore brings a backup back as a new generation, and the library it replaces stays restorable', async () => {
  const { session, device, decks } = await library()
  await device.bus.execute('deck.create', { name: 'Kept', color: 'blue', deckId })
  await device.bus.execute('sync.run')
  const { backupId } = await session.backups.create()
  await device.bus.execute('deck.create', { name: 'Later', color: 'teal' })
  await device.bus.execute('sync.run')

  await session.backups.restore(backupId)

  expect(await decks()).toEqual(['Kept'])
  // The device had nothing pending: it takes the restored library.
  await device.bus.execute('sync.run')
  expect((await device.bus.query('deck.list')).map((deck) => deck.name)).toEqual(['Kept'])
  const replaced = (await session.backups.list()).find((backup) => backup.kind === 'replaced')!
  await session.backups.restore(replaced.id)
  expect(await decks()).toEqual(['Kept', 'Later'])
})

test('an upload keeps the library it replaces restorable', async () => {
  const { session, device, decks } = await library()
  await device.bus.execute('deck.create', { name: 'Old', color: 'blue', deckId })
  await device.bus.execute('sync.run')
  await upload(device)
  await device.bus.execute('deck.rename', { deckId, name: 'New' })
  await device.bus.execute('sync.run')

  const [replaced] = (await session.backups.list()).filter((b) => b.kind === 'replaced')
  expect(replaced).toMatchObject({ note: { kind: 'upload' } })
  await session.backups.restore(replaced!.id)
  expect(await decks()).toEqual(['Old'])
})

test('backups have no limit and go only when the user deletes them', async () => {
  const { session, device } = await library()
  await device.bus.execute('deck.create', { name: 'Before', color: 'blue', deckId })
  await device.bus.execute('sync.run')
  await upload(device)
  const [replaced] = await session.backups.list()
  expect(replaced).toMatchObject({ kind: 'replaced' })

  // A backup at each of 31 points: more than the 30 there once were.
  for (let i = 0; i < 31; i++) {
    await device.bus.execute('deck.rename', { deckId, name: `Name ${i}` })
    await device.bus.execute('sync.run')
    await session.backups.create()
  }
  // The library this upload replaces is the last backup's point: it keeps no second one.
  await upload(device)
  expect(await session.backups.list()).toHaveLength(32)

  await session.backups.delete(replaced!.id)
  expect(await session.backups.list()).toHaveLength(31)
})

test('a backup is a point in the library’s history: one per point, and restoring the point it’s at changes nothing', async () => {
  const { session, device } = await library()
  await device.bus.execute('deck.create', { name: 'Kept', color: 'blue', deckId })
  await device.bus.execute('sync.run')

  const { backupId } = await session.backups.create()
  expect(await session.backups.create()).toEqual({ backupId })
  const before = await session.sync.status()

  expect(await session.backups.restore(backupId)).toEqual({ restored: false })
  expect(await session.sync.status()).toMatchObject({
    generation: before.generation,
    head: before.head,
  })
  expect(await session.backups.list()).toHaveLength(1)
})

test('a restore keeps the library it replaces as a backup saying so, unless a backup holds it already', async () => {
  const { session, device } = await library()
  await device.bus.execute('deck.create', { name: 'Kept', color: 'blue', deckId })
  await device.bus.execute('sync.run')
  const { backupId } = await session.backups.create()
  const made = (await session.backups.list())[0]!
  await device.bus.execute('deck.create', { name: 'Later', color: 'teal' })
  await device.bus.execute('sync.run')

  expect(await session.backups.restore(backupId)).toEqual({ restored: true })
  const replaced = (await session.backups.list()).filter((b) => b.kind === 'replaced')
  expect(replaced).toMatchObject([
    { note: { kind: 'restore', backupAt: Date.parse(made.createdAt) } },
  ])

  // Restored, the library is at the backup's point under a new generation: restoring it again or
  // backing up changes nothing, and replacing it keeps no second copy of that point.
  const status = await session.sync.status()
  expect(await session.backups.restore(backupId)).toEqual({ restored: false })
  expect(await session.sync.status()).toMatchObject({
    generation: status.generation,
    head: status.head,
  })
  expect(await session.backups.create()).toEqual({ backupId })
  expect(await session.backups.restore(replaced[0]!.id)).toEqual({ restored: true })
  expect(await session.backups.list()).toHaveLength(2)
})
