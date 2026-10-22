import { createUuidV7Ids } from '@keiko/core'
import type { SqliteDriver } from '@keiko/store-sqlite'
import type { Library, Profile } from '@/lib/account/library'
import { registryDb } from './registryDb'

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

export function openRegistry(database: SqliteDriver): Registry {
  const db = registryDb(database)
  const { get, forAccount, put, atomically } = db

  const { deviceId, open } = atomically(() => {
    let device = db.systemValue('deviceId')
    if (!device) {
      device = ids.next()
      db.setSystem('deviceId', device)
    }
    // Falls back to the one opened last, so a library on disk is never passed over for an empty one.
    const openId = db.systemValue('open')
    let library = (openId ? get(openId) : undefined) ?? db.lastOpened()
    const now = Date.now()
    library = library
      ? { ...library, openedAt: now }
      : { id: ids.next(), accountId: null, createdAt: now, openedAt: now, profile: null }
    put(library)
    db.setSystem('open', library.id)
    return { deviceId: device, open: library }
  })

  return {
    deviceId,
    open,
    get: async (libraryId) => get(libraryId),
    list: async () => db.list(),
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
      db.setSystem('open', libraryId)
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
      atomically(() => db.remove(libraryId))
    },
    removing: db.removing(),
    async removed(libraryId) {
      db.removed(libraryId)
    },
  }
}
