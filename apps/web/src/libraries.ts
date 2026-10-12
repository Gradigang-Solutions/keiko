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
}

/** A library's two databases: its synced store, and its device-only store. */
export const libraryDatabases = (library: Pick<Library, 'id'>) => ({
  store: `keiko-library-${library.id}`,
  local: `keiko-library-${library.id}-local`,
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
    this.version(1).stores({ libraries: 'id, accountId', system: 'key' })
  }
}

const ids = createUuidV7Ids()

export interface Registry {
  /** This browser's device id, made on its first start. */
  deviceId: string
  /** The open library: the one to start on (a library made without an account, the first time). */
  open: Library
  /** The library of an account on this browser, if it has one. */
  forAccount(accountId: string): Promise<Library | undefined>
  /** A new library for an account. */
  create(accountId: string): Promise<Library>
  /** A library made without an account becomes `accountId`'s (attaching it: server.md §3.4). */
  attach(libraryId: string, accountId: string): Promise<void>
  /** Opens another library at the next start (the caller reloads the page). */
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
    const openId = (await db.system.get('open'))?.value
    let library = openId ? await db.libraries.get(openId) : undefined
    if (!library) {
      library = { id: ids.next(), accountId: null, createdAt: Date.now() }
      await db.libraries.put(library)
      await db.system.put({ key: 'open', value: library.id })
    }
    return { deviceId: device, open: library }
  })

  return {
    deviceId,
    open,
    forAccount: (accountId) => db.libraries.where('accountId').equals(accountId).first(),
    async create(accountId) {
      const library = { id: ids.next(), accountId, createdAt: Date.now() }
      await db.libraries.put(library)
      return library
    },
    async attach(libraryId, accountId) {
      await db.libraries.update(libraryId, { accountId })
    },
    async switchTo(libraryId) {
      await db.system.put({ key: 'open', value: libraryId })
    },
  }
}
