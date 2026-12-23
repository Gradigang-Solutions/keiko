import { queries, type Bus, type QueryOptions } from '@keiko/commands'
import type { ReadTables, TableName } from '@keiko/core'
import type { createHttpSyncServer } from '@keiko/data'
import type { SqliteStore } from '@keiko/store-sqlite'
import type { ReadSource } from '@/shared/lib/device'
import type { DeviceFiles } from './files/deviceFiles'
import { fileKind } from './files/fileKind'
import { post } from './pageCalls'
import type { Registry } from './registry/openRegistry'
import type { WebExports } from './services/exports'
import type { libraryFileService } from './services/libraryFile'

const querySources = new Map(
  queries.flatMap((query) => (query.sources ? [[query.id, query.sources] as const] : [])),
)

function tracking(tables: ReadTables, read: Set<TableName>): ReadTables {
  return {
    get: (name, id) => (read.add(name), tables.get(name, id)),
    getMany: (name, ids) => (read.add(name), tables.getMany(name, ids)),
    all: (name) => (read.add(name), tables.all(name)),
    where: (name, field, value) => (read.add(name), tables.where(name, field, value)),
    whereMany: (name, field, values) => (read.add(name), tables.whereMany(name, field, values)),
    range: (name, index, options) => (read.add(name), tables.range(name, index, options)),
  }
}

export function deviceApi({
  bus,
  store,
  server,
  serverVersion,
  files,
  exports,
  libraryFiles,
  registry,
}: {
  bus: Bus
  store: SqliteStore
  server: ReturnType<typeof createHttpSyncServer>
  serverVersion: () => string | null
  files: DeviceFiles
  exports: WebExports
  libraryFiles: ReturnType<typeof libraryFileService>
  registry: Registry
}) {
  return {
    bus: {
      async query(id: string, params: unknown) {
        const read = new Set<TableName>()
        const reads = tracking(store, read)
        const query = bus.query as (id: string, p: unknown, o: QueryOptions) => Promise<unknown>
        const tables = (): ReadSource[] => [...read, ...(querySources.get(id) ?? [])]
        try {
          return { value: await query(id, params, { reads }), tables: tables() }
        } catch (error) {
          // What it read before failing goes with the error: the page reads again on a change there.
          throw Object.assign(error instanceof Error ? error : new Error(String(error)), {
            tables: tables(),
          })
        }
      },
      call: (...args: Parameters<Bus['call']>) => bus.call(...args),
      async preview(id: string, params: unknown) {
        const preview = bus.preview as (id: string, p: unknown) => ReturnType<Bus['preview']>
        const { result, changes } = await preview(id, params)
        let added = 0
        let removed = 0
        for (const { table, before, after } of changes) {
          if (table !== 'cards') continue
          const was = before !== null && !(before as { deleted: boolean }).deleted
          const is = after !== null && !(after as { deleted: boolean }).deleted
          if (!was && is) added++
          if (was && !is) removed++
        }
        return { result, cards: { added, removed } }
      },
    },
    files: {
      put: (file: Blob) => files.put(file),
      get: (hash: string) => files.get(hash),
      has: (hash: string) => files.blobs.has(hash),
      download: () =>
        files.download(store, (progress) =>
          post({ type: 'event', topic: 'download', payload: progress }),
        ),
      async byName(name: string) {
        const row = (await store.where('media', 'name', name)).find((m) => !m.deleted)
        return row ? files.get(row.blobId) : null
      },
    },
    exports: { take: (blobId: string) => exports.take(blobId) },
    fileKind,
    libraryFiles: {
      pick: (file: Blob) => libraryFiles.pick(file),
      drop: (id: string) => libraryFiles.drop(id),
    },
    registry: {
      get: (libraryId: string) => registry.get(libraryId),
      list: () => registry.list(),
      setProfile: (...args: Parameters<typeof registry.setProfile>) => registry.setProfile(...args),
      forAccount: (accountId: string) => registry.forAccount(accountId),
      libraryFor: (accountId: string) => registry.libraryFor(accountId),
      attach: (libraryId: string, accountId: string) => registry.attach(libraryId, accountId),
      switchTo: (libraryId: string) => registry.switchTo(libraryId),
      detach: (libraryId: string) => registry.detach(libraryId),
      remove: (libraryId: string) => registry.remove(libraryId),
      create: (name: string) => registry.create(name),
      rename: (libraryId: string, name: string) => registry.rename(libraryId, name),
    },
    serverStatus: () => server.status(),
    serverVersion,
    releaseRows: () => store.release(),
    meta: (key: string) => store.meta(key),
    setMeta: (key: string, value: never) => store.setMeta(key, value),
  }
}

export type DeviceApi = ReturnType<typeof deviceApi>
