import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createSettingsReader, type SignedInAccount } from '@keiko/commands'
import { createDevice, prepareStore, type Device } from '@keiko/commands/device'
import { createUuidV7Ids, knownTimeZone } from '@keiko/core'
import type { SyncServerHost } from '@keiko/data'
import { LayoutError, openSqliteStore, type SqliteDriver } from '@keiko/store-sqlite'
import { createFilePool, openNodeSqlite } from '@keiko/store-sqlite/node'

export interface McpLibrariesOptions {
  dir: string | null
  server: SyncServerHost
  keepOpen?: number
  now?: () => number
}

/** @public Named in the declarations emitted for what returns it. */
export interface McpLibrary {
  device: Device
  /** A library the user replaced comes down again: nothing here is the user's only copy. */
  sync(): Promise<void>
  recordAccount(account: SignedInAccount): Promise<void>
}

interface Open {
  library: McpLibrary
  driver: SqliteDriver
}

const DEVICE_META = 'mcpDevice'
const SUFFIX = '.sqlite'

export function createMcpLibraries(options: McpLibrariesOptions) {
  const now = options.now ?? (() => Date.now())
  const keepOpen = options.keepOpen ?? 8
  if (options.dir) mkdirSync(options.dir, { recursive: true })

  const pathOf = (userId: string) =>
    options.dir ? join(options.dir, `${encodeURIComponent(userId)}${SUFFIX}`) : ':memory:'

  function removeFiles(userId: string) {
    if (!options.dir) return
    for (const suffix of ['', '-wal', '-shm']) rmSync(`${pathOf(userId)}${suffix}`, { force: true })
  }

  // A file of another layout is made again from the server; any other failure keeps the file, as
  // what it hasn't pushed yet (proposals) is only there.
  function openStore(userId: string) {
    const driver = openNodeSqlite(pathOf(userId))
    try {
      return { driver, store: openSqliteStore(driver) }
    } catch (error) {
      driver.close()
      if (!options.dir || !(error instanceof LayoutError)) throw error
      removeFiles(userId)
      const fresh = openNodeSqlite(pathOf(userId))
      return { driver: fresh, store: openSqliteStore(fresh) }
    }
  }

  async function open(userId: string): Promise<Open> {
    const { driver, store } = openStore(userId)
    try {
      const { lastHlc, undoHistory } = await prepareStore(store)
      let deviceId = await store.meta(DEVICE_META)
      if (typeof deviceId !== 'string') {
        deviceId = `mcp-${randomUUID()}`
        await store.setMeta(DEVICE_META, deviceId)
      }
      // Read again after each sync, as the setting syncs.
      let zone = 'UTC'
      const device = createDevice({
        store,
        server: options.server.forUser(userId),
        deviceId,
        ids: createUuidV7Ids({ now }),
        runIds: createUuidV7Ids({ now }),
        syncIds: createUuidV7Ids({ now }),
        now,
        timeZone: () => zone,
        ...(lastHlc ? { lastHlc } : {}),
        undoHistory,
      })
      const settings = createSettingsReader(store)
      const library: McpLibrary = {
        device,
        async sync() {
          const result = await device.sync.run()
          if (result.status === 'replaced') await device.sync.download()
          zone = knownTimeZone((await settings.get('connectedApps.timeZone')) ?? 'UTC')
        },
        async recordAccount(account) {
          // Recorded again only when the server's name, email or picture changed.
          await device.bus.execute('account.signIn', { account })
        },
      }
      return { library, driver }
    } catch (error) {
      driver.close()
      throw error
    }
  }

  const pool = createFilePool<Open>({
    keepOpen,
    open,
    close: (entry) => entry.driver.close(),
    refused: () => new Error('This account is being deleted'),
  })

  return {
    use<T>(userId: string, fn: (library: McpLibrary) => Promise<T>): Promise<T> {
      return pool.use(userId, (entry) => fn(entry.library))
    },

    deleteUser(userId: string) {
      return pool.delete(userId, () => removeFiles(userId))
    },

    sizeOf(userId: string): number {
      if (!options.dir) return 0
      return ['', '-wal'].reduce(
        (total, suffix) =>
          total + (statSync(`${pathOf(userId)}${suffix}`, { throwIfNoEntry: false })?.size ?? 0),
        0,
      )
    },

    pathOf,

    async removeUnused(unusedMs: number): Promise<number> {
      if (!options.dir) return 0
      const before = now() - unusedMs
      let removed = 0
      for (const name of readdirSync(options.dir)) {
        if (!name.endsWith(SUFFIX)) continue
        const userId = decodeURIComponent(name.slice(0, -SUFFIX.length))
        const used = Math.max(
          ...['', '-wal'].map(
            (suffix) =>
              statSync(`${pathOf(userId)}${suffix}`, { throwIfNoEntry: false })?.mtimeMs ?? 0,
          ),
        )
        if (used >= before) continue
        try {
          await pool.use(userId, (entry) => entry.library.sync())
        } catch (error) {
          console.error(`Keeping the connected apps copy of ${userId}: it didn't sync`, error)
          continue
        }
        await pool.delete(userId, () => removeFiles(userId))
        removed += 1
      }
      return removed
    },

    close: pool.close,
  }
}

export type McpLibraries = ReturnType<typeof createMcpLibraries>
