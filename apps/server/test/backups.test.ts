import { createTestApp } from '@keiko/commands/testing'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from 'vitest'
import { testServer } from './testServer.ts'

const server = testServer()
const { newUser, signIn } = server

/** A signed-in device of a new user, and how to read the user's decks on the server. */
async function library() {
  const userId = await newUser()
  const session = await signIn(userId)
  const device = createTestApp({ server: { forUser: () => session.sync }, deviceId: 'mac' })
  const decks = async () => {
    const store = await server.libraries.storage.projection(userId)
    return (await store.all('decks')).map((deck) => deck.name).toSorted()
  }
  return { userId, session, device, decks }
}

const deckId = '0199f000-0000-7000-8000-000000000001'

/** The epochs a user's file keeps archived events of, one entry per archived event. */
function archivedEpochs(userId: string): string[] {
  const file = new DatabaseSync(server.libraries.pathOf(userId), { readOnly: true })
  try {
    return file
      .prepare('SELECT epoch FROM archived_events')
      .all()
      .map((row) => row['epoch'] as string)
  } finally {
    file.close()
  }
}

test('a restore brings a backup back as a new epoch, and the history it replaces stays restorable', async () => {
  const { session, device, decks } = await library()
  await device.bus.execute('deck.create', { name: 'Kept', color: 'blue', deckId })
  await device.bus.execute('sync.run')
  const { backupId } = await session.backups.create()
  await device.bus.execute('deck.create', { name: 'Later', color: 'teal' })
  await device.bus.execute('sync.run')

  await session.backups.restore(backupId)

  expect(await decks()).toEqual(['Kept'])
  const replaced = (await session.backups.list()).find((backup) => backup.kind === 'replaced')!
  await session.backups.restore(replaced.id)
  expect(await decks()).toEqual(['Kept', 'Later'])
})

test('a force push keeps the epoch it replaces restorable', async () => {
  const { userId, session, device, decks } = await library()
  await device.bus.execute('deck.create', { name: 'Old', color: 'blue', deckId })
  await device.bus.execute('sync.run')
  await device.bus.execute(
    'sync.remote.overwrite',
    { confirmation: 'overwrite' },
    { confirmed: true },
  )
  await device.bus.execute('deck.rename', { deckId, name: 'New' })
  await device.bus.execute('sync.run')

  const [replaced] = (await session.backups.list()).filter((b) => b.kind === 'replaced')
  await session.backups.restore(replaced!.id)
  expect(await decks()).toEqual(['Old'])

  // A history no longer whole (pruned meanwhile, say) isn't restored at all.
  const latest = (await session.backups.list()).find(
    (b) => b.kind === 'replaced' && b.id !== replaced!.id,
  )!
  const file = new DatabaseSync(server.libraries.pathOf(userId))
  file.prepare('DELETE FROM archived_events WHERE epoch = ? AND seq = 1').run(latest.epoch)
  file.close()
  await expect(session.backups.restore(latest.id)).rejects.toMatchObject({ status: 404 })
  expect(await decks()).toEqual(['Old'])
})

test('backups have no limit, go only when the user deletes them, and nothing goes on its own', async () => {
  const { userId, session, device } = await library()
  await device.bus.execute('deck.create', { name: 'Before', color: 'blue', deckId })
  await device.bus.execute('sync.run')
  const overwrite = () =>
    device.bus.execute('sync.remote.overwrite', { confirmation: 'overwrite' }, { confirmed: true })
  await overwrite()
  const archived = async () => archivedEpochs(userId).length
  const [replaced] = await session.backups.list()
  expect(replaced).toMatchObject({ kind: 'replaced' })

  // A backup at each of 31 points: more than the 30 there once were.
  for (let i = 0; i < 31; i++) {
    await device.bus.execute('deck.rename', { deckId, name: `Name ${i}` })
    await device.bus.execute('sync.run')
    await session.backups.create()
  }
  // The history this force push replaces is the last backup's point: it keeps no second one.
  await overwrite()
  expect(await session.backups.list()).toHaveLength(32)

  await session.backups.delete(replaced!.id)
  expect(await session.backups.list()).toHaveLength(31)
  expect(await archived()).toBeGreaterThan(0)
})

test('a backup is a point in the history: one per point, and restoring the point the history is at changes nothing', async () => {
  const { session, device } = await library()
  await device.bus.execute('deck.create', { name: 'Kept', color: 'blue', deckId })
  await device.bus.execute('sync.run')

  const { backupId } = await session.backups.create()
  expect(await session.backups.create()).toEqual({ backupId })
  const before = await session.sync.status()

  expect(await session.backups.restore(backupId)).toEqual({ restored: false })
  expect(await session.sync.status()).toMatchObject({ epoch: before.epoch, head: before.head })
  expect(await session.backups.list()).toHaveLength(1)
})

test('a restore keeps the history it replaces as a backup saying so, unless a backup holds it already', async () => {
  const { userId, session, device } = await library()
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

  // Restored, the history is at the backup's place under a new epoch: restoring it again or
  // backing up changes nothing, and replacing it keeps no second copy of that place.
  const status = await session.sync.status()
  expect(await session.backups.restore(backupId)).toEqual({ restored: false })
  expect(await session.sync.status()).toMatchObject({ epoch: status.epoch, head: status.head })
  expect(await session.backups.create()).toEqual({ backupId })
  expect(await session.backups.restore(replaced[0]!.id)).toEqual({ restored: true })
  expect(await session.backups.list()).toHaveLength(2)
  // Only epochs a backup points into keep archived events.
  const pointedAt = new Set((await session.backups.list()).map((backup) => backup.epoch))
  expect(archivedEpochs(userId).every((epoch) => pointedAt.has(epoch))).toBe(true)
})
