import { createTestApp } from '@keiko/commands/testing'
import { openPostgresStore } from '@keiko/store-postgres'
import { expect, test } from 'vitest'
import { pool } from './backend.ts'
import { testServer } from './server.ts'

const server = testServer()
const { newUser, signIn } = server
const DAY = 24 * 60 * 60 * 1000

/** A signed-in device of a new user, and how to read the user's decks on the server. */
async function library() {
  const userId = await newUser()
  const session = await signIn(userId)
  const device = createTestApp({ server: { forUser: () => session.sync }, deviceId: 'mac' })
  const decks = async () => {
    const store = await openPostgresStore({ pool, userId })
    return (await store.all('decks')).map((deck) => deck.name).toSorted()
  }
  return { userId, session, device, decks }
}

const deckId = '0199f000-0000-7000-8000-000000000001'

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
  await pool.query(
    'DELETE FROM keiko_archived_events WHERE user_id = $1 AND epoch = $2 AND seq = 1',
    [userId, latest.epoch],
  )
  await expect(session.backups.restore(latest.id)).rejects.toMatchObject({ status: 404 })
  expect(await decks()).toEqual(['Old'])
})

test('backing up keeps the latest 30, and lets a replaced epoch go after 30 days', async () => {
  const { userId, device } = await library()
  await device.bus.execute('deck.create', { name: 'Before', color: 'blue', deckId })
  await device.bus.execute('sync.run')
  await device.bus.execute(
    'sync.remote.overwrite',
    { confirmation: 'overwrite' },
    { confirmed: true },
  )
  const kinds = async () =>
    (await server.backups.list(userId)).map((backup) => backup.kind).toSorted()
  const archived = async () =>
    (await pool.query('SELECT 1 FROM keiko_archived_events WHERE user_id = $1', [userId])).rowCount
  expect(await kinds()).toEqual(['replaced'])
  expect(await archived()).toBeGreaterThan(0)

  const start = Date.now()
  for (let day = 1; day <= 31; day++) {
    await server.backups.create(userId, new Date(start + day * DAY))
  }

  expect(await kinds()).toEqual(Array(30).fill('manual'))
  expect(await archived()).toBe(0)
})
