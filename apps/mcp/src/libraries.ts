import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { createSettingsReader, type SignedInAccount } from '@keiko/commands'
import { createDevice, prepareStore, type Device } from '@keiko/commands/device'
import { createUuidV7Ids, knownTimeZone } from '@keiko/core'
import type { SyncServerHost } from '@keiko/data'
import { LayoutError, openSqliteStore, type SqliteDriver } from '@keiko/store-sqlite'
import { openNodeSqlite } from '@keiko/store-sqlite/node'

export interface McpLibrariesOptions {
  /** Where each user's MCP library is (`<dir>/<userId>.sqlite`); null keeps them in memory (tests). */
  dir: string | null
  /** The users' libraries on the server, which each MCP library syncs with in process. */
  server: SyncServerHost
  /** How many users' libraries stay open, the most recently used. Defaults to 8. */
  keepOpen?: number
  now?: () => number
}

/** One user's MCP library, opened: a device of theirs, as an app brings one up. */
export interface McpLibrary {
  device: Device
  /**
   * Brings the library up to date with the server's, pushing what it proposed. A library the
   * user replaced (Upload, a library file) comes down again: nothing here is the user's only copy.
   */
  sync(): Promise<void>
  /** Records whose library it is, as a device does once signed in (`account.signIn`). */
  recordAccount(account: SignedInAccount): Promise<void>
}

interface Open {
  library: McpLibrary
  driver: SqliteDriver
  /** Calls under way: a library in use isn't closed. */
  busy: number
  usedAt: number
}

/** Where this library's device id is kept (its HLCs' node: architecture/sync.md). */
const DEVICE_META = 'mcpDevice'

/**
 * The libraries MCP clients read and propose in (architecture/server.md §3.3): one per user, a
 * device of theirs held by the server, on a file of its own beside the server's copy of their
 * rows. It computes what every device computes (schedules, counts), and syncs as devices do, so
 * what it proposes reaches the user's devices as rows; it's never the only copy of anything.
 */
export function createMcpLibraries(options: McpLibrariesOptions) {
  const now = options.now ?? (() => Date.now())
  const keepOpen = options.keepOpen ?? 8
  const opened = new Map<string, Promise<Open>>()
  // Users whose library is being deleted (their account): not opened again meanwhile.
  const deleting = new Set<string>()
  if (options.dir) mkdirSync(options.dir, { recursive: true })

  const pathOf = (userId: string) =>
    options.dir ? join(options.dir, `${encodeURIComponent(userId)}.sqlite`) : ':memory:'

  function removeFiles(userId: string) {
    if (!options.dir) return
    for (const suffix of ['', '-wal', '-shm']) rmSync(`${pathOf(userId)}${suffix}`, { force: true })
  }

  /**
   * A file of another layout (an older app's) is refused: the copy is made again from the server.
   * Any other failure to open it (a full disk, a lock) is thrown, the file kept: what it hasn't
   * pushed yet (proposals) is only there.
   */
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
      // The zone its study days follow: the user's setting for connected apps, else UTC (read
      // again after each sync, as the setting syncs).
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
      return { library, driver, busy: 0, usedAt: now() }
    } catch (error) {
      driver.close()
      throw error
    }
  }

  /** Closes the least recently used libraries past `keepOpen`, those not in use. */
  async function trim() {
    if (opened.size <= keepOpen) return
    const idle: [string, Open][] = []
    for (const [userId, pending] of opened) {
      const entry = await pending.catch(() => null)
      if (entry && entry.busy === 0) idle.push([userId, entry])
    }
    idle.sort((a, b) => a[1].usedAt - b[1].usedAt)
    for (const [userId, entry] of idle.slice(0, opened.size - keepOpen)) {
      opened.delete(userId)
      entry.driver.close()
    }
  }

  return {
    /** Runs `fn` on the user's library, opened (and made) as needed, kept open while it runs. */
    async use<T>(userId: string, fn: (library: McpLibrary) => Promise<T>): Promise<T> {
      if (deleting.has(userId)) throw new Error('This account is being deleted')
      let pending = opened.get(userId)
      if (!pending) {
        pending = open(userId)
        opened.set(userId, pending)
        pending.catch(() => opened.delete(userId))
      }
      const entry = await pending
      entry.busy++
      entry.usedAt = now()
      try {
        return await fn(entry.library)
      } finally {
        entry.busy--
        await trim()
      }
    },

    /** Deletes the user's MCP library (their account's deletion): closed, then its file. */
    async deleteUser(userId: string) {
      deleting.add(userId)
      try {
        const entry = await opened.get(userId)?.catch(() => null)
        opened.delete(userId)
        entry?.driver.close()
        removeFiles(userId)
      } finally {
        deleting.delete(userId)
      }
    },

    async close() {
      for (const pending of opened.values()) (await pending.catch(() => null))?.driver.close()
      opened.clear()
    },
  }
}

export type McpLibraries = ReturnType<typeof createMcpLibraries>
