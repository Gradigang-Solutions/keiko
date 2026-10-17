import { createUuidV7Ids } from '@keiko/core'
import type { SqliteDriver } from '@keiko/store-sqlite'

/**
 * The libraries this browser holds, one per account that signed in here, and those without an
 * account (made by the user, or kept after their account was deleted): each its own SQLite databases (its synced store, its device-only store, its AI's
 * keys and log) and folder of files, `libraryDatabases`, so nothing is ever merged across
 * accounts. The registry, a small database of its own, lists them, says which one is open, and
 * keeps the device's id (one per browser, whichever account uses it).
 *
 * Databases are named by a random library id, not by account: a library made without an
 * account becomes an account's when it's attached, without renaming anything.
 */
export interface Library {
  id: string
  /** The account it belongs to; null for one made without an account, until it's attached. */
  accountId: string | null
  createdAt: number
  /** When the app last opened it. */
  openedAt: number
  /** Its account's name, email and avatar, for the account switcher (null until signed in). */
  profile: Profile | null
  /** A library without an account: its name, as the user gave it (absent: none given). */
  name?: string | null
  /** Made to be used without an account: its first start records that (`account.useOffline`). */
  startOffline?: boolean
}

/** What a library is called on screen: its account's name, or for one without, its own. */
export function libraryLabel(library: Library, unnamed: string): string {
  if (library.accountId !== null) return library.profile?.name || unnamed
  return library.name || library.profile?.name || unnamed
}

export interface Profile {
  name: string
  email: string | null
  image: string | null
}

/**
 * A library's databases (paths in the origin's private file system, storage.md §2): its rows,
 * the copies kept before it was replaced, its AI keys and request log (never synced:
 * architecture/ai.md §2), its files' database (every file listed, the small ones' bytes) and the
 * folder of its larger files.
 */
export const libraryDatabases = (library: Pick<Library, 'id'>) => ({
  /**
   * Its rows (synced, this device's, derived). Named apart from the event-log database earlier
   * versions kept (`/library-<id>.sqlite`), which this version leaves alone.
   */
  store: `/library-${library.id}-rows.sqlite`,
  /** A copy kept before the library was replaced (`id`: when). */
  backup: (id: string) => `/library-${library.id}-backup-${id}.sqlite`,
  ai: `/library-${library.id}-ai.sqlite`,
  /** The list of its files, with the small ones' bytes; larger ones are in `files`. */
  filesDb: `/library-${library.id}-files.sqlite`,
  files: `files-${library.id}`,
})

const ids = createUuidV7Ids()

export interface Registry {
  /** This browser's device id, made on its first start. */
  deviceId: string
  /** The open library: the one to start on (a library made without an account, the first time). */
  open: Library
  /** A library, as the registry has it now. */
  get(libraryId: string): Promise<Library | undefined>
  /** This browser's libraries, the last opened first. */
  list(): Promise<Library[]>
  /** Records the name, email and avatar of an account's library. */
  setProfile(accountId: string, profile: Profile): Promise<void>
  /** The library of an account on this browser, if it has one. */
  forAccount(accountId: string): Promise<Library | undefined>
  /** The library of an account on this browser, made if it has none (one per account). */
  libraryFor(accountId: string): Promise<Library>
  /**
   * A library made without an account becomes `accountId`'s (attaching it: server.md §3.4).
   * Refused for a library that belongs to an account, or an account that has one here.
   */
  attach(libraryId: string, accountId: string): Promise<void>
  /** Opens another library at the next start (the caller reloads the page); it must exist. */
  switchTo(libraryId: string): Promise<void>
  /** A new library without an account, named `name`, used without one from its first start. */
  create(name: string): Promise<Library>
  /** Names a library without an account. */
  rename(libraryId: string, name: string): Promise<void>
  /** A library made to be used without an account has started (and recorded it). */
  started(libraryId: string): Promise<void>
  /**
   * The library leaves its account (deleted): it's this device's alone, still showing the
   * account's name. A later sign-in may attach it, as any library without an account.
   */
  detach(libraryId: string): Promise<void>
  /**
   * Removes a library from this browser: the next start opens the one opened last (or a new one)
   * and deletes its databases and files first (`removing`), as nothing has them open then.
   */
  remove(libraryId: string): Promise<void>
  /** The libraries removed whose databases and files are still to delete. */
  removing: string[]
  /** A removed library's databases and files are gone. */
  removed(libraryId: string): Promise<void>
}

/** A library from its stored row. */
const parse = (row: Record<string, unknown> | undefined) =>
  row ? (JSON.parse(row['body'] as string) as Library) : undefined

/** Opens the registry, making the device id and a first library on this browser's first start. */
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
  /** Runs `work` in one transaction: synchronous, so nothing comes in between. */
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
    // The library the pointer names; if it names none that exists, the one opened last, so a
    // library on disk is never passed over for an empty one.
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
      // Looked up and made in one transaction, as `attach` checks: never two for one account.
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
      // Only a library made without an account, for an account with none here: anything else
      // would move one account's data under another's, or give an account two libraries.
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
        // The name only: the account's email and picture went with it.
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
