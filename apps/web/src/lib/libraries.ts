import { createUuidV7Ids } from '@keiko/core'
import type { SqliteDriver } from '@keiko/store-sqlite'

// Named by a random id, not by account: a library made without an account becomes an account's
// when attached, without renaming anything.
export interface Library {
  id: string
  accountId: string | null
  createdAt: number
  openedAt: number
  profile: Profile | null
  name?: string | null
  startOffline?: boolean
}

export function libraryLabel(library: Library, unnamed: string): string {
  if (library.accountId !== null) return library.profile?.name || unnamed
  return library.name || library.profile?.name || unnamed
}

export interface Profile {
  name: string
  email: string | null
  image: string | null
}

export const libraryDatabases = (library: Pick<Library, 'id'>) => ({
  // Named apart from the event-log database earlier versions kept, which is left alone.
  store: `/library-${library.id}-rows.sqlite`,
  backup: (id: string) => `/library-${library.id}-backup-${id}.sqlite`,
  ai: `/library-${library.id}-ai.sqlite`,
  filesDb: `/library-${library.id}-files.sqlite`,
  files: `files-${library.id}`,
})

const ids = createUuidV7Ids()

export interface Registry {
  deviceId: string
  open: Library
  get(libraryId: string): Promise<Library | undefined>
  list(): Promise<Library[]>
  setProfile(accountId: string, profile: Profile): Promise<void>
  forAccount(accountId: string): Promise<Library | undefined>
  libraryFor(accountId: string): Promise<Library>
  attach(libraryId: string, accountId: string): Promise<void>
  switchTo(libraryId: string): Promise<void>
  create(name: string): Promise<Library>
  rename(libraryId: string, name: string): Promise<void>
  started(libraryId: string): Promise<void>
  detach(libraryId: string): Promise<void>
  // Its files are deleted at the next start (`removing`), when nothing has them open.
  remove(libraryId: string): Promise<void>
  removing: string[]
  removed(libraryId: string): Promise<void>
}

const parse = (row: Record<string, unknown> | undefined) =>
  row ? (JSON.parse(row['body'] as string) as Library) : undefined

export function openRegistry(db: SqliteDriver): Registry {
  db.exec('CREATE TABLE IF NOT EXISTS system (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  db.exec(
    'CREATE TABLE IF NOT EXISTS libraries (id TEXT PRIMARY KEY, accountId TEXT, openedAt INTEGER NOT NULL, body TEXT NOT NULL)',
  )
  db.exec('CREATE INDEX IF NOT EXISTS libraries_account ON libraries (accountId)')
  db.exec('CREATE TABLE IF NOT EXISTS removing (id TEXT PRIMARY KEY)')
  const systemValue = (key: string) =>
    db.prepare('SELECT value FROM system WHERE key = ?').get(key)?.['value'] as string | undefined
  const setSystem = (key: string, value: string) =>
    db.prepare('INSERT OR REPLACE INTO system (key, value) VALUES (?, ?)').run(key, value)
  const get = (libraryId: string) =>
    parse(db.prepare('SELECT body FROM libraries WHERE id = ?').get(libraryId))
  const forAccount = (accountId: string) =>
    parse(db.prepare('SELECT body FROM libraries WHERE accountId = ? LIMIT 1').get(accountId))
  const put = (library: Library) =>
    db
      .prepare(
        'INSERT OR REPLACE INTO libraries (id, accountId, openedAt, body) VALUES (?, ?, ?, ?)',
      )
      .run(library.id, library.accountId, library.openedAt, JSON.stringify(library))
  const atomically = <T>(work: () => T): T => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  const { deviceId, open } = atomically(() => {
    let device = systemValue('deviceId')
    if (!device) {
      device = ids.next()
      setSystem('deviceId', device)
    }
    // Falls back to the one opened last, so a library on disk is never passed over for an empty one.
    const openId = systemValue('open')
    const last = parse(
      db.prepare('SELECT body FROM libraries ORDER BY openedAt DESC LIMIT 1').get(),
    )
    let library = (openId ? get(openId) : undefined) ?? last
    const now = Date.now()
    library = library
      ? { ...library, openedAt: now }
      : { id: ids.next(), accountId: null, createdAt: now, openedAt: now, profile: null }
    put(library)
    setSystem('open', library.id)
    return { deviceId: device, open: library }
  })

  return {
    deviceId,
    open,
    get: async (libraryId) => get(libraryId),
    list: async () =>
      db
        .prepare('SELECT body FROM libraries ORDER BY openedAt DESC')
        .all()
        .map((row) => parse(row)!),
    async setProfile(accountId, profile) {
      const library = forAccount(accountId)
      if (library) put({ ...library, profile })
    },
    forAccount: async (accountId) => forAccount(accountId),
    async libraryFor(accountId) {
      // In one transaction, as `attach` checks: never two for one account.
      return atomically(() => {
        const existing = forAccount(accountId)
        if (existing) return existing
        const library = {
          id: ids.next(),
          accountId,
          createdAt: Date.now(),
          openedAt: 0,
          profile: null,
        }
        put(library)
        return library
      })
    },
    async attach(libraryId, accountId) {
      atomically(() => {
        const library = get(libraryId)
        if (!library) throw new Error(`No library ${libraryId} on this device`)
        if (library.accountId === accountId) return
        if (library.accountId !== null) {
          throw new Error(`Library ${libraryId} already belongs to another account`)
        }
        if (forAccount(accountId)) {
          throw new Error(`Account ${accountId} already has a library on this device`)
        }
        put({ ...library, accountId })
      })
    },
    async switchTo(libraryId) {
      if (!get(libraryId)) throw new Error(`No library ${libraryId} on this device`)
      setSystem('open', libraryId)
    },
    async create(name) {
      const library: Library = {
        id: ids.next(),
        accountId: null,
        createdAt: Date.now(),
        openedAt: 0,
        profile: null,
        name,
        startOffline: true,
      }
      put(library)
      return library
    },
    async rename(libraryId, name) {
      atomically(() => {
        const library = get(libraryId)
        if (!library) throw new Error(`No library ${libraryId} on this device`)
        if (library.accountId !== null) throw new Error('An account’s library has its name')
        put({ ...library, name })
      })
    },
    async started(libraryId) {
      atomically(() => {
        const library = get(libraryId)
        if (library?.startOffline) put({ ...library, startOffline: false })
      })
    },
    async detach(libraryId) {
      atomically(() => {
        const library = get(libraryId)
        if (!library) throw new Error(`No library ${libraryId} on this device`)
        const profile = library.profile && { name: library.profile.name, email: null, image: null }
        put({ ...library, accountId: null, profile })
      })
    },
    async remove(libraryId) {
      atomically(() => {
        db.prepare('DELETE FROM libraries WHERE id = ?').run(libraryId)
        db.prepare('INSERT OR IGNORE INTO removing (id) VALUES (?)').run(libraryId)
        if (systemValue('open') === libraryId)
          db.prepare("DELETE FROM system WHERE key = 'open'").run()
      })
    },
    removing: db
      .prepare('SELECT id FROM removing')
      .all()
      .map((row) => row['id'] as string),
    async removed(libraryId) {
      db.prepare('DELETE FROM removing WHERE id = ?').run(libraryId)
    },
  }
}
