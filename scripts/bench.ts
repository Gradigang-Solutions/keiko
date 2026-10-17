// A heavy collection (10k cards, 100k reviews by default) and the rows each interactive operation reads.
// Fails when one reads more than its budget: the cost must follow what's due today and the
// session, never the size of the collection. Not part of CI; run it before each milestone.
// Runs on the SQLite store (`node:sqlite`, in memory), as every platform's.
// Usage: pnpm bench [cards] [reviewsPerCard]
import type { ReadTables, SyncRow } from '@keiko/core'
import type { SqliteStore } from '@keiko/store-sqlite'
import { createTestApp, createTestStore } from '@keiko/commands/testing'

const CARDS = Number(process.argv[2] ?? 10_000)
const PER_CARD = Number(process.argv[3] ?? 10)
const DAY = 24 * 60 * 60 * 1000

let rows = 0
const reads = new Set(['get', 'all', 'where', 'range'])
function counted<T extends ReadTables>(target: T, store: SqliteStore): T {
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

async function bench(label: string, inner: SqliteStore) {
  console.log(`\n${label}`)
  const app = createTestApp({ store: counted(inner, inner) })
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
  const note = (await inner.all('notes'))[0]!
  const card = (await inner.all('cards'))[0]!
  const review = (await inner.all('reviews'))[0]!
  let t = performance.now()
  const generated: SyncRow[] = []
  const ids: string[] = []
  for (let i = 0; i < CARDS; i++) {
    const cardId = `bench-card-${i}`
    const noteId = `bench-note-${i}`
    ids.push(cardId)
    const createdAt = now - 800 * DAY + i
    // Every note in one topic: the topic page reads the whole collection's history.
    generated.push({
      table: 'notes',
      id: noteId,
      hlc: hlc(createdAt, i),
      row: { ...note, id: noteId, createdAt, tags: ['bench'] },
    })
    generated.push({
      table: 'cards',
      id: cardId,
      hlc: hlc(createdAt, i),
      row: {
        ...card,
        id: cardId,
        noteId,
        createdAt,
        createdHlc: hlc(createdAt, i),
        createdPosition: 0,
        tags: ['bench'],
      },
    })
    // Reviews spread over two years, the last within the past two; 1 card in 100 lapsed last time.
    const last = now - (2 + (i % 700)) * DAY
    for (let r = 0; r < PER_CARD; r++) {
      // Gaps grow 1.3 times per review, as intervals do; each day's reviews in one half-hour
      // session (09:00), as a learner studies.
      let back = 0
      for (let k = r; k < PER_CARD - 1; k++) back += Math.round(1.3 ** k)
      const day = Math.floor((last - back * DAY) / DAY) * DAY
      const at = day + 9 * 60 * 60 * 1000 + (i % 1800) * 1000
      const reviewId = `bench-rev-${i}-${r}`
      generated.push({
        table: 'reviews',
        id: reviewId,
        hlc: hlc(at, i),
        row: {
          ...review,
          id: reviewId,
          cardId,
          hlc: hlc(at, i),
          index: r,
          sessionId: `bench-s-${r}`,
          at,
          rating: r === PER_CARD - 1 && i % 100 === 0 ? 'again' : 'good',
          previousState: r === 0 ? 'new' : 'review',
        },
      })
    }
  }
  console.log(
    `${CARDS} cards, ${CARDS * PER_CARD} reviews generated in ${Math.round(performance.now() - t)} ms`,
  )
  t = performance.now()
  // As a sync brings them: a page at a time.
  for (let i = 0; i < generated.length; i += 5000) await inner.merge(generated.slice(i, i + 5000))
  console.log(`merged as a sync would: ${Math.round(performance.now() - t)} ms`)
  t = performance.now()
  await inner.rebuildDerived()
  console.log(`derived tables rebuilt: ${Math.round(performance.now() - t)} ms`)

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

  // Each screen's queries as it opens them (storage.md §1: 150 ms to its content on the phone,
  // about 4.5 times these): timed and counted, not budgeted.
  const { topicId } = await app.bus.execute('topic.create', { path: 'bench' })
  const q = app.bus.query as (id: string, params?: unknown) => Promise<unknown>
  const screens: [string, [string, unknown?][]][] = [
    [
      'Home',
      [
        ['deck.list'],
        ['review.current.get'],
        ['review.forecast.get', { days: 7 }],
        ['review.queue.get', {}],
        ['review.streak.get'],
        ['stats.retention.get', { range: '1m', bucket: 'week' }],
        ['topic.list', { sort: 'studied' }],
      ],
    ],
    [
      'Topics',
      [
        ['topic.list', {}],
        ['topic.tree.get', {}],
        ['review.forecast.get', { days: 7 }],
      ],
    ],
    ['Deck', [['deck.list'], ['deck.get', { deckId }], ['preset.list'], ['topic.list', {}]]],
    [
      'Topic (every card)',
      [
        ['topic.get', { topicId }],
        ['stats.summary.get', { range: '1m', scope: { topicId } }],
        ['stats.summary.get', { range: 'all', scope: { topicId } }],
        ['card.search', { query: 'tag:bench', limit: 5, sort: { by: 'due' } }],
        ['topic.weakSpots.get', { topicId }],
        ['stats.heatmap.get', { range: '1m', scope: { topicId } }],
      ],
    ],
    [
      'Browse',
      [
        ['card.count', { query: '' }],
        ['card.search', { query: '', limit: 50 }],
      ],
    ],
    [
      'Stats (all time)',
      [
        ['stats.summary.get', { range: 'all' }],
        ['stats.heatmap.get', { range: 'all' }],
        ['stats.retention.get', { range: 'all', bucket: 'month' }],
        ['stats.answers.get', { range: 'all' }],
        ['stats.time.get', { days: 30 }],
        ['stats.byDeck.get', { range: 'all' }],
        ['stats.byTopic.get', { range: 'all', sort: 'weakest' }],
        ['review.forecast.get', { days: 30 }],
      ],
    ],
  ]
  for (const [screen, queries] of screens) {
    rows = 0
    const start = performance.now()
    for (const [query, params] of queries) await q(query, params)
    const ms = Math.round(performance.now() - start)
    console.log(`     screen ${screen}: ${queries.length} queries, ${rows} rows read, ${ms} ms`)
  }
}

await bench('sqlite', createTestStore())
process.exit(failed ? 1 : 0)
