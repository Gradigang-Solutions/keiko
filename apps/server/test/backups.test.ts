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
  const { session, device, decks } = await library()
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
})

test('the daily round backs up changed libraries once a day, keeps 30, and lets replaced epochs go after 30 days', async () => {
  const { userId, device } = await library()
  const idle = await newUser()
  await device.bus.execute('deck.create', { name: 'Day 0', color: 'blue', deckId })
  await device.bus.execute('sync.run')
  await device.bus.execute(
    'sync.remote.overwrite',
    { confirmation: 'overwrite' },
    { confirmed: true },
  )
  const kinds = async (user: string) =>
    (await server.backups.list(user)).map((backup) => backup.kind).toSorted()
  const archived = async () =>
    (await pool.query('SELECT 1 FROM keiko_archived_events WHERE user_id = $1', [userId])).rowCount

  const start = Date.now()
  await server.backups.runDaily(new Date(start))
  await server.backups.runDaily(new Date(start + DAY / 2))
  expect(await kinds(userId)).toEqual(['daily', 'replaced'])
  expect(await kinds(idle)).toEqual([])
  expect(await archived()).toBeGreaterThan(0)

  for (let day = 1; day <= 31; day++) {
    await device.bus.execute('deck.rename', { deckId, name: `Day ${day}` })
    await device.bus.execute('sync.run')
    await server.backups.runDaily(new Date(start + day * DAY))
  }
  expect(await kinds(userId)).toEqual(Array(30).fill('daily'))
  expect(await archived()).toBe(0)

  // Unchanged since its last backup: nothing new, whatever the day.
  const before = await server.backups.list(userId)
  await server.backups.runDaily(new Date(start + 33 * DAY))
  expect(await server.backups.list(userId)).toEqual(before)
})
