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
  dir: string | null
  server: SyncServerHost
  keepOpen?: number
  now?: () => number
}

export interface McpLibrary {
  device: Device
  /** A library the user replaced comes down again: nothing here is the user's only copy. */
  sync(): Promise<void>
  recordAccount(account: SignedInAccount): Promise<void>
}

interface Open {
  library: McpLibrary
  driver: SqliteDriver
  busy: number
  usedAt: number
}

const DEVICE_META = 'mcpDevice'

export function createMcpLibraries(options: McpLibrariesOptions) {
  const now = options.now ?? (() => Date.now())
  const keepOpen = options.keepOpen ?? 8
  const opened = new Map<string, Promise<Open>>()
  const deleting = new Set<string>()
  if (options.dir) mkdirSync(options.dir, { recursive: true })

  const pathOf = (userId: string) =>
    options.dir ? join(options.dir, `${encodeURIComponent(userId)}.sqlite`) : ':memory:'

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
      return { library, driver, busy: 0, usedAt: now() }
    } catch (error) {
      driver.close()
      throw error
    }
  }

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
