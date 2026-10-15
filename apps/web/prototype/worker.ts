/// <reference lib="webworker" />
// The prototype's device (storage.md §15, step 5): the bus and both stores on SQLite in this
// worker, a phone-sized library generated as the bench does, then the screens' operations timed.
import { openAnkiPackage } from '@keiko/anki'
import { blobSource, sqlJsOpener } from '@keiko/anki/browser'
import { runImport, type AnkiService } from '@keiko/commands'
import { createTestApp, type TestApp } from '@keiko/commands/testing'
import type { StoredEvent } from '@keiko/core'
import { openDexieStore } from '@keiko/store-dexie'
import { openSqliteStore } from '@keiko/store-sqlite'
import { openMemorySqlite, openOpfsSqlite } from '@keiko/store-sqlite/web'
// oxlint-disable-next-line import/default -- Vite's `?url` import
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'

const CARDS = 2000
const PER_CARD = 5
const DAY = 86_400_000

const log = (line: string) => postMessage({ log: line })
const reply = (value: unknown = null) => postMessage({ reply: value })
const timed = async <T>(label: string, work: () => Promise<T>) => {
  const start = performance.now()
  const result = await work()
  log(`${label}: ${(performance.now() - start).toFixed(0)} ms`)
  return result
}

const id = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`

const hlc = (ms: number, n: number) =>
  `${String(ms).padStart(15, '0')}:${String(n % 100_000).padStart(5, '0')}:bench`

let app: TestApp
let deckId = ''
let apkg: File | null = null
let session: { sessionId: string; cardId: string } | null = null

async function setup(file: File | null, memory: boolean | 'dexie') {
  apkg = file
  const run = Date.now()
  // `memory`: SQLite in memory (the storage's cost apart); `dexie`: today's IndexedDB store.
  const kind =
    memory === 'dexie' ? 'IndexedDB (Dexie)' : memory ? 'SQLite in memory' : 'SQLite (OPFS)'
  const open = async (path: string) =>
    memory === 'dexie'
      ? openDexieStore({ name: path })
      : openSqliteStore(
          await (memory
            ? openMemorySqlite()
            : openOpfsSqlite(path, { pool: 'keiko-prototype', clear: true })),
        )
  const opened = await timed(`open ${kind}`, async () => ({
    store: await open(`/proto-${run}.sqlite`),
    localStore: await open(`/proto-${run}-local.sqlite`),
  }))
  const files = new Map<string, Blob>()
  const anki: AnkiService = {
    open: async (blobId) =>
      openAnkiPackage(blobSource(files.get(blobId)!), sqlJsOpener({ url: wasmUrl })),
    storeMedia: async (data) => {
      const hash = Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(data))),
      )
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
      files.set(hash, new Blob([new Uint8Array(data)]))
      return hash
    },
    release: async () => {},
  }
  app = createTestApp({ stores: opened, anki })
  if (file) files.set('pkg', file)
  await seed()
  await screens()
  await app.bus.execute('review.start', { scope: { kind: 'all' } })
  session = (await app.bus.query('review.current.get')) as never
  reply()
}

/** A library like the bench's: notes, cards and reviews generated from one real run's events. */
async function seed() {
  const { bus, store } = app
  deckId = (await bus.execute('deck.create', { name: 'Big', color: 'blue' })).deckId
  const { cardIds } = await bus.execute('note.create', {
    deckId,
    noteTypeId: 'basic',
    fields: { Front: 'Q', Back: 'A' },
    tags: ['lang::verbs'],
  })
  await bus.execute('review.grade', {
    sessionId: id(1),
    cardId: cardIds[0]!,
    rating: 'good',
    durationMs: 5000,
    revealMs: 2000,
    reviewId: id(2),
  })
  const templates = await store.events()
  const noted = templates.find((event) => event.type === 'NoteCreated')!
  const created = templates.find((event) => event.type === 'CardCreated')!
  const reviewed = templates.find((event) => event.type === 'ReviewRecorded')!
  const now = app.clock.now()
  const events: StoredEvent[] = []
  for (let i = 0; i < CARDS; i++) {
    const createdAt = now - 800 * DAY + i
    const note = (noted.data as { note: { tags: string[] } }).note
    events.push({
      ...noted,
      id: `p-n-${i}`,
      entity: { kind: 'note', id: `p-note-${i}` },
      meta: { ...noted.meta, hlc: hlc(createdAt, i) },
      data: { note: { ...note, createdAt, tags: i % 5 ? [] : note.tags } },
    } as StoredEvent)
    events.push({
      ...created,
      id: `p-c-${i}`,
      entity: { kind: 'card', id: `p-card-${i}` },
      meta: { ...created.meta, hlc: hlc(createdAt, i) },
      data: {
        position: 0,
        card: { ...(created.data as { card: object }).card, noteId: `p-note-${i}`, createdAt },
      },
    } as StoredEvent)
    const last = now - (2 + (i % 700)) * DAY
    for (let r = 0; r < PER_CARD; r++) {
      let back = 0
      for (let k = r; k < PER_CARD - 1; k++) back += Math.round(1.3 ** k)
      const at = Math.floor((last - back * DAY) / DAY) * DAY + 9 * 3_600_000 + (i % 1800) * 1000
      events.push({
        ...reviewed,
        id: `p-r-${i}-${r}`,
        entity: { kind: 'card', id: `p-card-${i}` },
        meta: { ...reviewed.meta, hlc: hlc(at, i) },
        data: {
          ...(reviewed.data as object),
          reviewId: `p-rev-${i}-${r}`,
          sessionId: `p-s-${r}`,
          at,
          rating: r === PER_CARD - 1 && i % 100 === 0 ? 'again' : 'good',
          previousState: r === 0 ? 'new' : 'review',
        },
      } as StoredEvent)
    }
  }
  log(`${CARDS} cards, ${CARDS * PER_CARD} reviews generated`)
  await timed('rebuild (the whole library)', () =>
    store.rebuild((current) => ({ ...current, events: [...current.events, ...events] })),
  )
}

/** What opening Home, a topic and Stats reads. */
async function screens() {
  const { bus } = app
  await timed('Home: queue and deck list', async () => {
    await bus.query('review.queue.get', {})
    await bus.query('deck.list')
  })
  const topic = (await bus.query('topic.list', { sort: 'name' })).find(
    (t) => t.path === 'lang::verbs',
  )
  if (topic) {
    await timed('a topic (400 cards): topic.get and its stats', async () => {
      await bus.query('topic.get', { topicId: topic.id })
      await bus.query('stats.summary.get', { range: '1m', scope: { topicId: topic.id } })
      await bus.query('topic.weakSpots.get', { topicId: topic.id })
    })
  }
  await timed('Stats (all time)', () => bus.query('stats.summary.get', { range: 'all' }))
}

async function reveal() {
  if (session)
    await app.bus.execute('review.reveal', { sessionId: session.sessionId, cardId: session.cardId })
  reply()
}

let n = 100
async function grade() {
  if (!session) return reply()
  const result = (await app.bus.execute('review.grade', {
    sessionId: session.sessionId,
    cardId: session.cardId,
    rating: 'good',
    durationMs: 4000,
    revealMs: 2000,
    reviewId: `00000000-0000-7000-9000-${String(++n).padStart(12, '0')}`,
  })) as { nextCardId?: string }
  session = result.nextCardId ? { ...session, cardId: result.nextCardId } : null
  reply()
}

/** The preset change and the import, after the taps. */
async function rest() {
  const { bus } = app
  const { presetId } = await bus.execute('preset.create', { name: 'Exam' })
  await timed('assign a preset with the same values', () =>
    bus.execute('deck.preset.set', { deckId, presetId }),
  )
  await timed('new cards/day on the preset', () =>
    bus.execute('preset.update', { presetId, newPerDay: 30 }),
  )
  await timed('learning steps on the preset (every card recalculated)', () =>
    bus.execute('preset.update', { presetId, learningSteps: ['2m', '10m'] }),
  )
  if (apkg) {
    await timed(`import ${apkg.name} (${(apkg.size / 1e6).toFixed(1)} MB)`, () =>
      runImport(bus, {
        importId: '0199e000-0000-7000-8000-0000000000ab',
        blobId: 'pkg',
        name: apkg!.name,
      }),
    )
  }
  reply()
}

onmessage = (
  event: MessageEvent<{ type: string; file?: File | null; memory?: boolean | 'dexie' }>,
) => {
  const work = {
    setup: () => setup(event.data.file ?? null, event.data.memory ?? false),
    reveal,
    grade,
    rest,
  }[event.data.type]
  work?.().catch((error: unknown) => {
    log(`failed: ${error instanceof Error ? error.stack : String(error)}`)
    reply()
  })
}
