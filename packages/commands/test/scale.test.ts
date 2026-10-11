import { describe, expect, test } from 'vitest'
import type { DeviceStore, ReadTables } from '@keiko/core'
import { createMemoryStore } from '@keiko/data'
import { createTestApp, type TestApp } from '../src/testing/index.ts'
import { DAY, nextReviewId } from './study.ts'

const reads = ['get', 'all', 'where', 'range'] as const

/** Counts the rows a store hands out, transactions included: the cost that carries over to any backend. */
function counting(store: DeviceStore) {
  let rows = 0
  const count = (result: unknown) => {
    rows += Array.isArray(result) ? result.length : result ? 1 : 0
    return result
  }
  const wrap = <T extends ReadTables>(target: T): T =>
    new Proxy(target, {
      get(object, key) {
        const value = Reflect.get(object, key) as unknown
        if (typeof value !== 'function') return value
        if ((reads as readonly unknown[]).includes(key)) {
          return async (...args: unknown[]) => count(await value.apply(object, args))
        }
        if (key === 'transaction') {
          return (fn: (tx: never) => Promise<unknown>, options: unknown) =>
            store.transaction((tx) => fn(wrap(tx) as never), options as never)
        }
        return value.bind(object)
      },
    })
  return { store: wrap(store), rows: () => rows, reset: () => (rows = 0) }
}

const grade = (app: TestApp, cardId: string, rating: 'good' | 'easy', sessionId = nextReviewId()) =>
  app.bus.execute('review.grade', {
    sessionId,
    cardId,
    rating,
    durationMs: 1000,
    revealMs: 500,
    reviewId: nextReviewId(),
  })

async function card(app: TestApp, deckId: string, front: string) {
  const { cardIds } = await app.bus.execute('note.create', {
    deckId,
    noteTypeId: 'basic',
    fields: { Front: front, Back: 'A' },
    tags: [],
  })
  return cardIds[0]!
}

/**
 * A collection with a few cards due today, overdue cards that are suspended or deleted (with
 * `withGone`), and `extra` cards that aren't due: half reviewed for later, half new beyond the
 * daily limit.
 */
async function collection(extra: number, withGone: boolean) {
  const counted = counting(createMemoryStore())
  const app = createTestApp({ stores: { store: counted.store, localStore: createMemoryStore() } })
  const { deckId: today } = await app.bus.execute('deck.create', { name: 'Today', color: 'blue' })
  const { deckId: archive } = await app.bus.execute('deck.create', {
    name: 'Archive',
    color: 'teal',
  })
  const due: string[] = []
  for (let i = 0; i < 5; i++) due.push(await card(app, today, `due ${i}`))
  const gone: string[] = []
  if (withGone) for (let i = 0; i < 4; i++) gone.push(await card(app, today, `gone ${i}`))
  for (const id of [...due, ...gone]) await grade(app, id, 'good')
  app.clock.advance(60 * DAY)
  if (withGone) {
    await app.bus.execute('card.suspend', { cardIds: gone.slice(0, 2) })
    await app.bus.execute('card.delete', { cardIds: gone.slice(2) }, { confirmed: true })
  }
  for (let i = 0; i < extra; i++) {
    const id = await card(app, archive, `archive ${i}`)
    if (i % 2 === 0) await grade(app, id, 'easy')
  }
  // A day later: those reviews aren't today's, and the cards aren't due yet.
  app.clock.advance(DAY)
  return { app, counted, due }
}

/** Rows read by each interactive operation. */
async function costs(extra: number, withGone: boolean) {
  const { app, counted, due } = await collection(extra, withGone)
  const cost = async (run: () => Promise<unknown>) => {
    counted.reset()
    await run()
    return counted.rows()
  }
  const start = await cost(() => app.bus.execute('review.start', { scope: { kind: 'all' } }))
  const current = await cost(() => app.bus.query('review.current.get'))
  const session = (await app.bus.query('review.current.get'))!
  return {
    start,
    current,
    home: await cost(() => app.bus.query('review.queue.get', {})),
    grade: await cost(() => grade(app, session.cardId!, 'good', session.sessionId)),
    cardGet: await cost(() => app.bus.query('card.get', { cardId: due[0]! })),
  }
}

describe('scale', () => {
  test('interactive operations read rows for what’s due, never for the size of the collection', async () => {
    // Overdue cards that are suspended or deleted must cost nothing either: only the small
    // collection has them.
    const small = await costs(60, true)
    const large = await costs(120, false)

    expect(large).toEqual(small)
  })

  test('each deck’s new cards are read up to its own limit, whatever other decks hold', async () => {
    const counted = counting(createMemoryStore())
    const app = createTestApp({ stores: { store: counted.store, localStore: createMemoryStore() } })
    const { deckId: big } = await app.bus.execute('deck.create', { name: 'Big', color: 'blue' })
    const { deckId: small } = await app.bus.execute('deck.create', { name: 'Small', color: 'teal' })
    // The big deck's new cards come first in creation order, one import sharing a time.
    const { cardIds: imported } = await app.bus.execute('note.create', {
      deckId: big,
      noteTypeId: 'cloze',
      fields: {
        Text: Array.from({ length: 150 }, (_, i) => `{{c${i + 1}::part ${i}}}`).join(' '),
        'Back Extra': '',
      },
      tags: [],
    })
    const mine = [await card(app, small, 'small 1'), await card(app, small, 'small 2')]
    // One card per note would leave a single card of the import.
    await app.bus.execute('settings.review.buryRelated.set', { value: false })
    // With its first cards buried, the first page can't fill the limit: the next one resumes
    // inside the import's shared time, so the cursor must be (time, id).
    await app.bus.execute('card.bury', { cardIds: imported.slice(0, 15) })

    counted.reset()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    const rowsRead = counted.rows()
    const session = (await app.bus.query('review.current.get'))!
    const queue = (await app.localStore.get('sessions', session.sessionId))!.queue

    expect(queue.filter((id) => mine.includes(id))).toEqual(mine)
    expect(queue.filter((id) => imported.includes(id))).toEqual(imported.slice(15, 35))
    expect(queue).toHaveLength(20 + mine.length)
    expect(rowsRead).toBeLessThan(150)
  })
})
