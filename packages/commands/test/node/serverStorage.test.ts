import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from 'vitest'
import { createTestSyncServer } from '@keiko/data'
import { createSqliteLibraries, type SqliteLibraries } from '@keiko/store-sqlite/server'
import { createTestApp } from '../../src/testing/index.ts'
import { convergenceSuite, syncSuite } from '../sync/index.ts'

// The sync tests the test server passes, on the server's storage: users' SQLite files (storage.md §7).
const made: { dir: string; libraries: SqliteLibraries }[] = []
const backend = {
  create(options = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'keiko-server-'))
    const libraries = createSqliteLibraries({ dir })
    made.push({ dir, libraries })
    return createTestSyncServer(libraries.storage, options)
  },
  async cleanup() {
    for (const { dir, libraries } of made.splice(0)) {
      await libraries.close()
      rmSync(dir, { recursive: true, force: true })
    }
  },
  // Each sync writes files here: fewer runs keep the suite within a minute.
  convergenceRuns: 100,
}

syncSuite(backend)
convergenceSuite(backend)

test('a snapshot copies each user’s file whole, and a deleted user’s copy goes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'keiko-server-'))
  const snapshots = join(dir, 'snapshots')
  const libraries = createSqliteLibraries({ dir, snapshotDir: snapshots })
  try {
    const server = createTestSyncServer(libraries.storage)
    const mac = createTestApp({ server, deviceId: 'mac' })
    await mac.bus.execute('deck.create', { name: 'Kept', color: 'blue' })
    expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'synced' })

    await libraries.snapshot()
    const copied = join(snapshots, basename(libraries.pathOf('user-test')))
    const copy = new DatabaseSync(copied, { readOnly: true })
    const decks = copy.prepare("SELECT body FROM rows WHERE tbl = 'decks'").all()
    copy.close()
    expect(decks.map((row) => JSON.parse(row['body'] as string).name)).toEqual(['Kept'])

    // Deleted, the user's copy goes too; their file isn't made again by a later request, and the
    // next snapshot keeps nothing of them.
    await libraries.deleteUser('user-test')
    expect(existsSync(copied)).toBe(false)
    await expect(server.forUser('user-test').pull(0, null)).rejects.toThrow(
      'User user-test is deleted',
    )
    await libraries.snapshot()
    expect(readdirSync(snapshots)).toEqual([])
  } finally {
    await libraries.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a user whose account remains after their file went syncs again, from an empty library', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'keiko-server-'))
  // The account's deletion failed after the file went: the account is still there.
  const libraries = createSqliteLibraries({ dir, userExists: async () => true })
  try {
    const server = createTestSyncServer(libraries.storage)
    const mac = createTestApp({ server, deviceId: 'mac' })
    await mac.bus.execute('deck.create', { name: 'Gone', color: 'blue' })
    expect(await mac.bus.execute('sync.run')).toMatchObject({ status: 'synced' })

    await libraries.deleteUser('user-test')
    expect(await server.forUser('user-test').pull(0, null)).toMatchObject({ head: 0, rows: [] })
  } finally {
    await libraries.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
