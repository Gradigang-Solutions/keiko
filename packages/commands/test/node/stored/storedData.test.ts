import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import type { SyncRow } from '@keiko/core'
import { createTestSyncServer } from '@keiko/data'
import { openSqliteStore, type SqliteDriver } from '@keiko/store-sqlite'
import { openNodeSqlite } from '@keiko/store-sqlite/node'
import { createSqliteLibraries, type SqliteLibraries } from '@keiko/store-sqlite/server'
import { prepareStore } from '../../../src/device.ts'
import { createTestApp } from '../../../src/testing/index.ts'
import { DAY } from '../../study.ts'
import { syncedRows } from './freeze.ts'

const fixtures = join(import.meta.dirname, 'fixtures')
const releases = readdirSync(fixtures, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
const opened: { dir: string; libraries: SqliteLibraries; databases: SqliteDriver[] }[] = []

function open(release: string) {
  const dir = mkdtempSync(join(tmpdir(), 'keiko-stored-'))
  cpSync(join(fixtures, release), dir, { recursive: true })
  const libraries = createSqliteLibraries({ dir: join(dir, 'server') })
  const databases: SqliteDriver[] = []
  opened.push({ dir, libraries, databases })
  const read = (name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as SyncRow[]
  return {
    dir,
    device() {
      const db = openNodeSqlite(join(dir, 'device.sqlite'))
      databases.push(db)
      return openSqliteStore(db)
    },
    server: createTestSyncServer(libraries.storage),
    libraries,
    deviceRows: read('device-rows.json'),
    serverRows: read('server-rows.json'),
  }
}

afterEach(async () => {
  for (const { dir, libraries, databases } of opened.splice(0)) {
    for (const db of databases) db.close()
    await libraries.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

const later = Date.UTC(2026, 0, 9, 9)

async function storedNotes(libraries: SqliteLibraries) {
  const rows = await libraries.storage.read('user-test', (stored) => stored.rows(0, 1000))
  return rows.flatMap((row) => (row.table === 'notes' && row.row ? [row.row] : []))
}

describe.each(releases)('stored by %s', (release) => {
  test('the device’s library opens with its rows, studies, and pushes what it hadn’t', async () => {
    const frozen = open(release)
    const store = frozen.device()
    const { lastHlc } = await prepareStore(store)
    const app = createTestApp({
      store,
      server: frozen.server,
      deviceId: 'frozen',
      idPrefix: 'reopened-',
      start: later,
      ...(lastHlc ? { lastHlc } : {}),
    })

    expect(await syncedRows(store)).toEqual(frozen.deviceRows)
    expect(await app.bus.execute('review.start', { scope: { kind: 'all' } })).toMatchObject({
      total: expect.any(Number),
    })
    const current = await app.bus.query('review.current.get')
    const card = { sessionId: current!.sessionId, cardId: current!.cardId! }
    await app.bus.execute('review.reveal', card)
    await app.bus.execute('review.grade', {
      ...card,
      rating: 'good',
      durationMs: 4000,
      revealMs: 2000,
      reviewId: '00000000-0000-7000-8000-0000000a0001',
    })
    await app.bus.execute('review.end', { sessionId: card.sessionId })
    expect(await app.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
    expect(await storedNotes(frozen.libraries)).toContainEqual(
      expect.objectContaining({ fields: expect.objectContaining({ front: 'Made offline' }) }),
    )
  })

  test('the server’s library gives a new device every row, and takes its changes', async () => {
    const frozen = open(release)
    const app = createTestApp({ server: frozen.server, deviceId: 'new', start: later })

    expect(await app.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
    expect(await syncedRows(app.store)).toEqual(frozen.serverRows.filter((row) => row.row !== null))
    const { deckId } = await app.bus.execute('deck.create', { name: 'After', color: 'blue' })
    app.clock.advance(DAY)
    expect(await app.bus.execute('sync.run')).toMatchObject({ status: 'synced' })
    const rows = await frozen.libraries.storage.read('user-test', (stored) => stored.rows(0, 1000))
    expect(rows.map((row) => row.id)).toContain(deckId)
  })
})
