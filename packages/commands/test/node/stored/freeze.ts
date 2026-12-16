import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Store, SyncRow } from '@keiko/core'
import { createTestSyncServer } from '@keiko/data'
import { createSqliteLibraries } from '@keiko/store-sqlite/server'
import { createTestApp, type TestApp } from '../../../src/testing/index.ts'
import { seed } from '../../fixture.ts'
import { DAY, endSession, grade } from '../../study.ts'

export async function syncedRows(store: Pick<Store, 'syncedRows'>): Promise<SyncRow[]> {
  const rows: SyncRow[] = []
  for (;;) {
    const last = rows.at(-1)
    const page = await store.syncedRows({
      ...(last ? { after: { table: last.table, id: last.id } } : {}),
      maxBytes: 1 << 20,
    })
    if (page.length === 0) return rows
    rows.push(...page)
  }
}

async function study(app: TestApp, ratings: readonly ('again' | 'good' | 'easy')[]) {
  await app.bus.execute('review.start', { scope: { kind: 'all' } })
  for (const rating of ratings) {
    await grade(app, rating)
    app.clock.advance(60_000)
  }
  await endSession(app)
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`

async function freeze(dir: string) {
  mkdirSync(join(dir, 'server'), { recursive: true })
  const libraries = createSqliteLibraries({ dir: join(dir, 'server') })
  const app = createTestApp({
    server: createTestSyncServer(libraries.storage),
    deviceId: 'frozen',
    confirm: async () => true,
  })
  const { bus } = app
  const ids = await seed(app)
  await bus.execute('topic.material.add', {
    topicId: ids.topics.krebs,
    kind: 'note',
    markdown: '# Yield\n\n3 NADH, 1 FADH2, 1 GTP per turn.',
  })
  await bus.execute('deck.create', { name: 'Undone', color: 'grey' })
  await bus.execute('app.undo')
  await bus.execute('settings.review.retention.set', { value: 0.92 })
  const extra = await bus.execute('note.create', {
    deckId: ids.decks.chemistry,
    noteTypeId: 'basic',
    fields: { Front: 'Deleted before syncing', Back: 'Kept as a tombstone' },
    tags: [],
  })
  await bus.execute('note.delete', { noteIds: [extra.noteId] })
  await study(app, ['good', 'again', 'easy'])
  app.clock.advance(DAY)
  await study(app, ['good', 'good'])
  const synced = await bus.execute('sync.run')
  if (synced.status !== 'synced') throw new Error(`Sync ended ${synced.status}`)
  writeFileSync(join(dir, 'server-rows.json'), json(await syncedRows(app.store)))

  await bus.execute('note.create', {
    deckId: ids.decks.biology,
    noteTypeId: 'basic',
    fields: { Front: 'Made offline', Back: 'Not pushed yet' },
    tags: ['biology'],
  })
  app.clock.advance(DAY)
  await study(app, ['good'])
  writeFileSync(join(dir, 'device-rows.json'), json(await syncedRows(app.store)))
  await app.store.copyInto(join(dir, 'device.sqlite'))
  await libraries.close()
}

if (import.meta.main) {
  const dir = process.argv[2]
  if (!dir) throw new Error('Usage: node --conditions=@keiko/source freeze.ts <directory>')
  await freeze(dir)
}
