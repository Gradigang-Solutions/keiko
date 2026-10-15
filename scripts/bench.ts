// A heavy collection (10k cards, 100k reviews by default) and the rows each interactive operation reads.
// Fails when one reads more than its budget: the cost must follow what's due today and the
// session, never the size of the collection. Not part of CI; run it before each milestone.
// Runs on the in-memory store and on SQLite (`node:sqlite`, in memory), one after the other.
// Usage: pnpm bench [cards] [reviewsPerCard]
import type { DeviceStore, ReadTables, StoredEvent } from '@keiko/core'
import { createMemoryStore } from '@keiko/data'
import { openSqliteStore } from '@keiko/store-sqlite'
import { openNodeSqlite } from '@keiko/store-sqlite/node'
import { createTestApp } from '@keiko/commands/testing'

const CARDS = Number(process.argv[2] ?? 10_000)
const PER_CARD = Number(process.argv[3] ?? 10)
const DAY = 24 * 60 * 60 * 1000

let rows = 0
const reads = new Set(['get', 'all', 'where', 'range'])
function counted<T extends ReadTables>(target: T, store: DeviceStore): T {
  return new Proxy(target, {
    get(object, key) {
      const value = Reflect.get(object, key) as unknown
      if (typeof value !== 'function') return value
      if (reads.has(String(key))) {
        return async (...args: unknown[]) => {
          const result = await value.apply(object, args)
          rows += Array.isArray(result) ? result.length : result ? 1 : 0
          return result
        }
      }
      if (key === 'transaction') {
        return (fn: (tx: never) => Promise<unknown>, options: never) =>
          store.transaction((tx) => fn(counted(tx, store) as never), options)
      }
      return value.bind(object)
    },
  })
}

const id = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`
const hlc = (ms: number, n: number) =>
  `${String(ms).padStart(15, '0')}:${String(n % 100_000).padStart(5, '0')}:bench`
let failed = false

async function bench(label: string, inner: DeviceStore) {
  console.log(`\n${label}`)
  const app = createTestApp({
    stores: { store: counted(inner, inner), localStore: createMemoryStore() },
  })
  const now = app.clock.now()
  const { deckId } = await app.bus.execute('deck.create', { name: 'Big', color: 'blue' })
  const { cardIds } = await app.bus.execute('note.create', {
    deckId,
    noteTypeId: 'basic',
    fields: { Front: 'Q', Back: 'A' },
    tags: [],
  })
  await app.bus.execute('review.grade', {
    sessionId: id(1),
    cardId: cardIds[0]!,
    rating: 'good',
    durationMs: 5000,
    revealMs: 2000,
    reviewId: id(2),
  })
  const templates = await inner.events()
  const noted = templates.find((event) => event.type === 'NoteCreated')!
  const created = templates.find((event) => event.type === 'CardCreated')!
  const reviewed = templates.find((event) => event.type === 'ReviewRecorded')!
  let t = performance.now()
  const events: StoredEvent[] = []
  const ids: string[] = []
  for (let i = 0; i < CARDS; i++) {
    const cardId = `bench-card-${i}`
    ids.push(cardId)
    const createdAt = now - 800 * DAY + i
    events.push({
      ...noted,
      id: `bench-n-${i}`,
      entity: { kind: 'note', id: `bench-note-${i}` },
      meta: { ...noted.meta, hlc: hlc(createdAt, i) },
      data: { note: { ...(noted.data as { note: object }).note, createdAt } },
    } as StoredEvent)
    events.push({
      ...created,
      id: `bench-c-${i}`,
      entity: { kind: 'card', id: cardId },
      meta: { ...created.meta, hlc: hlc(createdAt, i) },
      data: {
        position: 0,
        card: { ...(created.data as { card: object }).card, noteId: `bench-note-${i}`, createdAt },
      },
    } as StoredEvent)
    // Reviews spread over two years, the last within the past two; 1 card in 100 lapsed last time.
    const last = now - (2 + (i % 700)) * DAY
    for (let r = 0; r < PER_CARD; r++) {
      // Gaps grow 1.3 times per review, as intervals do; each day's reviews in one half-hour
      // session (09:00), as a learner studies.
      let back = 0
      for (let k = r; k < PER_CARD - 1; k++) back += Math.round(1.3 ** k)
      const day = Math.floor((last - back * DAY) / DAY) * DAY
      const at = day + 9 * 60 * 60 * 1000 + (i % 1800) * 1000
      const rating = r === PER_CARD - 1 && i % 100 === 0 ? 'again' : 'good'
      events.push({
        ...reviewed,
        id: `bench-r-${i}-${r}`,
        entity: { kind: 'card', id: cardId },
        meta: { ...reviewed.meta, hlc: hlc(at, i) },
        data: {
          ...(reviewed.data as object),
          reviewId: `bench-rev-${i}-${r}`,
          sessionId: `bench-s-${r}`,
          at,
          rating,
          previousState: r === 0 ? 'new' : 'review',
        },
      } as StoredEvent)
    }
  }
  console.log(
    `${CARDS} cards, ${CARDS * PER_CARD} reviews generated in ${Math.round(performance.now() - t)} ms`,
  )
  t = performance.now()
  await inner.rebuild((current) => ({ ...current, events: [...current.events, ...events] }))
  console.log(`rebuild: ${Math.round(performance.now() - t)} ms`)

  // The rule: an interactive operation reads what today's queue can take (every learning card
  // due today, reviews and new cards up to the daily limits) and the session, with a margin for
  // decks and settings: a backlog of overdue reviews doesn't count, nor does the collection.
  const due = (await inner.range('schedules', 'due', { to: now + DAY })).length
  const learning = (
    await inner.range('schedules', 'deckLearning', { prefix: deckId, to: now + DAY })
  ).length
  const queueable = learning + 200 + 20
  const today = 2 * (queueable + 20) + 100
  console.log(`${due} cards due today (${learning} learning): the queue can take ${queueable}`)
  const BUDGET: Record<string, number> = {
    'review.start': today,
    'review.current.get': today,
    'review.queue.get': today,
    'review.grade': today,
    'card.get': 100,
  }

  async function measure(name: string, run: () => Promise<unknown>) {
    rows = 0
    const start = performance.now()
    await run()
    const ms = Math.round(performance.now() - start)
    const budget = BUDGET[name]
    const over = budget !== undefined && rows > budget
    failed ||= over
    console.log(
      `${over ? 'FAIL' : 'ok  '} ${name}: ${rows} rows read${budget ? ` (budget ${budget})` : ''}, ${ms} ms`,
    )
  }

  await measure('review.start', () => app.bus.execute('review.start', { scope: { kind: 'all' } }))
  await measure('review.current.get', () => app.bus.query('review.current.get'))
  await measure('review.queue.get', () => app.bus.query('review.queue.get', {}))
  const session = (await app.bus.query('review.current.get'))!
  await measure('review.grade', () =>
    app.bus.execute('review.grade', {
      sessionId: session.sessionId,
      cardId: session.cardId!,
      rating: 'good',
      durationMs: 4000,
      revealMs: 2000,
      reviewId: id(3),
    }),
  )
  await measure('card.get', () => app.bus.query('card.get', { cardId: ids[7]! }))
  await measure('stats.heatmap.get (all time)', () =>
    app.bus.query('stats.heatmap.get', { range: 'all' }),
  )
  await measure('stats.summary.get (all time)', () =>
    app.bus.query('stats.summary.get', { range: 'all' }),
  )
  await measure('stats.summary.get (1 month)', () =>
    app.bus.query('stats.summary.get', { range: '1m' }),
  )
  // Changes to decks and presets, timed: rows read count the command's reads, not its projections',
  // so the time shows whether every card was recalculated.
  await measure('deck.settings.update (new cards/day)', () =>
    app.bus.execute('deck.settings.update', { deckId, newPerDay: 30 }),
  )
  const { presetId } = await app.bus.execute('preset.create', { name: 'Same' })
  await measure('deck.preset.set (a preset with the same values)', () =>
    app.bus.execute('deck.preset.set', { deckId, presetId }),
  )
  await measure('deck.settings.update (learning steps: every card)', () =>
    app.bus.execute('deck.settings.update', { deckId, learningSteps: ['2m', '10m'] }),
  )
}

await bench('memory', createMemoryStore())
await bench('sqlite', openSqliteStore(openNodeSqlite(':memory:')))
process.exit(failed ? 1 : 0)
