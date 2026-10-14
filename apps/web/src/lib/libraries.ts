import { createUuidV7Ids } from '@keiko/core'
import { Dexie, type Table } from 'dexie'

/**
 * The libraries this browser holds, one per account that signed in here, and one made without
 * an account: each its own pair of IndexedDB databases (its synced store and its device-only
 * store, `libraryDatabases`), so nothing is ever merged across accounts. The registry, a small
 * database of its own, lists them, says which one is open, and keeps the device's id (one per
 * browser, whichever account uses it).
 *
 * Databases are named by a random library id, not by account: a library made without an
 * account becomes an account's when it's attached, and IndexedDB can't rename a database.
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
}

export interface Profile {
  name: string
  email: string | null
  image: string | null
}

/**
 * A library's databases: its synced store, its device-only store, its files, and its AI keys and
 * request log (never synced: architecture/ai.md §2).
 */
export const libraryDatabases = (library: Pick<Library, 'id'>) => ({
  store: `keiko-library-${library.id}`,
  local: `keiko-library-${library.id}-local`,
  files: `keiko-library-${library.id}-files`,
  ai: `keiko-library-${library.id}-ai`,
})

interface System {
  key: 'deviceId' | 'open'
  value: string
}

class RegistryDatabase extends Dexie {
  libraries!: Table<Library, string>
  system!: Table<System, string>
  constructor() {
    super('keiko-registry', { cache: 'disabled' })
    this.version(1).stores({ libraries: 'id, accountId, openedAt', system: 'key' })
  }
}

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
}

/** Opens the registry, making the device id and a first library on this browser's first start. */
export async function openRegistry(): Promise<Registry> {
  const db = new RegistryDatabase()
  // One transaction: two tabs starting together make one device id and one first library.
  const { deviceId, open } = await db.transaction('rw', db.libraries, db.system, async () => {
    let device = (await db.system.get('deviceId'))?.value
    if (!device) {
      device = ids.next()
      await db.system.put({ key: 'deviceId', value: device })
    }
    // The library the pointer names; if it names none that exists, the one opened last, so a
    // library on disk is never passed over for an empty one.
    const openId = (await db.system.get('open'))?.value
    let library =
      (openId ? await db.libraries.get(openId) : undefined) ??
      (await db.libraries.orderBy('openedAt').last())
    const now = Date.now()
    library = library
      ? { ...library, openedAt: now }
      : { id: ids.next(), accountId: null, createdAt: now, openedAt: now, profile: null }
    await db.libraries.put(library)
    await db.system.put({ key: 'open', value: library.id })
    return { deviceId: device, open: library }
  })

  return {
    deviceId,
    open,
    get: (libraryId) => db.libraries.get(libraryId),
    // oxlint-disable-next-line unicorn/no-array-reverse -- Dexie's collection order, not Array#reverse
    list: async () => await db.libraries.orderBy('openedAt').reverse().toArray(),
    async setProfile(accountId, profile) {
      await db.libraries.where('accountId').equals(accountId).modify({ profile })
    },
    forAccount: (accountId) => db.libraries.where('accountId').equals(accountId).first(),
    libraryFor(accountId) {
      // Looked up and made in one transaction, as `attach` checks: never two for one account.
      return db.transaction('rw', db.libraries, async () => {
        const existing = await db.libraries.where('accountId').equals(accountId).first()
        if (existing) return existing
        const library = {
          id: ids.next(),
          accountId,
          createdAt: Date.now(),
          openedAt: 0,
          profile: null,
        }
        await db.libraries.put(library)
        return library
      })
    },
    attach(libraryId, accountId) {
      // Only a library made without an account, for an account with none here: anything else
      // would move one account's data under another's, or give an account two libraries.
      return db.transaction('rw', db.libraries, async () => {
        const library = await db.libraries.get(libraryId)
        if (!library) throw new Error(`No library ${libraryId} on this device`)
        if (library.accountId === accountId) return
        if (library.accountId !== null) {
          throw new Error(`Library ${libraryId} already belongs to another account`)
        }
        if (await db.libraries.where('accountId').equals(accountId).first()) {
          throw new Error(`Account ${accountId} already has a library on this device`)
        }
        await db.libraries.update(libraryId, { accountId })
      })
    },
    switchTo(libraryId) {
      return db.transaction('rw', db.libraries, db.system, async () => {
        if (!(await db.libraries.get(libraryId))) {
          throw new Error(`No library ${libraryId} on this device`)
        }
        await db.system.put({ key: 'open', value: libraryId })
      })
    },
  }
}
