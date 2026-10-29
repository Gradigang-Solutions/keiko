import { randomUUID } from 'node:crypto'
import { expect, test } from 'vitest'
import type { ReminderPush } from '../src/reminders/push.ts'
import { pool } from './syncBackend.ts'
import { testServer } from './testServer.ts'

const sent: { endpoint: string; push: ReminderPush }[] = []
const server = testServer({
  push: {
    publicKey: 'test-public-key',
    async send(subscription, push) {
      if (subscription.endpoint.endsWith('/gone')) return 'gone'
      sent.push({ endpoint: subscription.endpoint, push })
      return 'sent'
    },
  },
})

const ZONE = 'Pacific/Auckland'
const MINUTE = 60_000

const localTime = (at: number) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at)

async function withCards(userId: string, count: number) {
  await server.mcpLibraries.use(userId, async (library) => {
    const { bus } = library.device
    const { deckId } = await bus.execute('deck.create', { name: 'Deck', color: 'blue' })
    for (let i = 0; i < count; i++) {
      await bus.execute('note.create', {
        deckId,
        noteTypeId: 'basic',
        fields: { Front: `Q${i}`, Back: 'A' },
        tags: [],
      })
    }
    await library.sync()
  })
}

async function remindedDevice(
  userId: string,
  reminders: {
    daily?: string
    streak?: string
    language?: 'en' | 'fr'
    endpoint?: string
    timeZone?: string
  },
) {
  const session = await server.signIn(userId)
  const deviceId = randomUUID()
  await session.account.registerDevice({ deviceId, name: 'Phone', platform: 'web' })
  await session.account.setReminders({
    deviceId,
    subscription: {
      endpoint: reminders.endpoint ?? `https://push.test/${deviceId}`,
      keys: { p256dh: 'key', auth: 'secret' },
    },
    timeZone: reminders.timeZone ?? ZONE,
    language: reminders.language ?? 'en',
    daily: reminders.daily ?? null,
    streak: reminders.streak ?? null,
  })
  return { ...session, deviceId, endpoint: reminders.endpoint ?? `https://push.test/${deviceId}` }
}

const sentTo = (endpoint: string) => sent.filter((s) => s.endpoint === endpoint)

test('the daily reminder says what is due, once, in its time zone and language', async () => {
  const now = Date.now()
  const userId = await server.newUser()
  await withCards(userId, 2)
  const due = await remindedDevice(userId, { daily: localTime(now), language: 'fr' })
  const late = await remindedDevice(userId, { daily: localTime(now - 61 * MINUTE) })
  const idle = await server.newUser()
  const empty = await remindedDevice(idle, { daily: localTime(now) })

  await server.reminders.tick(now)
  await server.reminders.tick(now + MINUTE)

  expect(sentTo(due.endpoint)).toEqual([
    {
      endpoint: due.endpoint,
      push: expect.objectContaining({ kind: 'daily', userId, body: '2 révisions aujourd’hui' }),
    },
  ])
  expect(sentTo(late.endpoint)).toEqual([])
  expect(sentTo(empty.endpoint)).toEqual([])
})

test('the daily reminder keeps its wall-clock time on the day clocks change', async () => {
  const userId = await server.newUser()
  await withCards(userId, 1)
  const paris = await remindedDevice(userId, { daily: '09:00', timeZone: 'Europe/Paris' })

  // 2027-03-28, clocks forward at 02:00: 09:00 in Paris is 07:00 UTC.
  await server.reminders.tick(Date.UTC(2027, 2, 28, 6, 30))
  expect(sentTo(paris.endpoint)).toEqual([])
  await server.reminders.tick(Date.UTC(2027, 2, 28, 7, 0))
  expect(sentTo(paris.endpoint)).toHaveLength(1)
})

test('the streak reminder is sent only before any review that day', async () => {
  const now = Date.now()
  const idle = await server.newUser()
  await withCards(idle, 1)
  const reminded = await remindedDevice(idle, { streak: localTime(now) })
  const studied = await server.newUser()
  await withCards(studied, 1)
  await server.mcpLibraries.use(studied, async (library) => {
    const { bus } = library.device
    const started = await bus.execute('review.start', { scope: { kind: 'all' } })
    if ('empty' in started) throw new Error('Nothing to review')
    const current = await bus.query('review.current.get')
    const card = { sessionId: started.sessionId, cardId: current!.cardId! }
    await bus.execute('review.reveal', card)
    await bus.execute('review.grade', {
      ...card,
      rating: 'good',
      durationMs: 4000,
      revealMs: 2000,
      reviewId: randomUUID(),
    })
    await library.sync()
  })
  const quiet = await remindedDevice(studied, { streak: localTime(now) })

  await server.reminders.tick(now)

  expect(sentTo(reminded.endpoint)).toEqual([
    {
      endpoint: reminded.endpoint,
      push: expect.objectContaining({ kind: 'streak', userId: idle }),
    },
  ])
  expect(sentTo(quiet.endpoint)).toEqual([])
})

test('a signed-out device or a gone subscription stops its reminders', async () => {
  const now = Date.now()
  const userId = await server.newUser()
  await withCards(userId, 1)
  const signedOut = await remindedDevice(userId, { daily: localTime(now) })
  await remindedDevice(userId, { daily: localTime(now), endpoint: 'https://push.test/gone' })
  const context = await server.auth.$context
  await context.internalAdapter.deleteSession(signedOut.authorization.replace('Bearer ', ''))

  await server.reminders.tick(now)

  expect(sentTo(signedOut.endpoint)).toEqual([])
  const left = await pool.query('SELECT 1 FROM keiko_reminders WHERE user_id = $1', [userId])
  expect(left.rowCount).toBe(0)
})
