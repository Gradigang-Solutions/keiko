import type { Bus, UiService } from '@keiko/commands'
import { createDevice, prepareStores, type Device } from '@keiko/commands/device'
import { createUuidV7Ids, type RebuildProgress } from '@keiko/core'
import {
  createHttpAccountService,
  createHttpBackups,
  createHttpFiles,
  createHttpSyncServer,
  type HttpSyncServerOptions,
  type ServerStatus,
} from '@keiko/data'
import type { BackupService } from '@keiko/commands'
import { openDeviceAi } from '@/lib/ai'
import { authService } from '@/lib/auth'
import { openDexieStore, type DexieStore } from '@keiko/store-dexie'
import { documentService } from '@/features/material'
import { ankiService, exportService, type WebExports } from '@/features/import'
import { openDeviceFiles, type DeviceFiles } from '@/lib/files'
import { viewsFor } from '@/lib/views'
import { libraryDatabases, openRegistry, type Library, type Registry } from '@/lib/libraries'

/** The device as the app runs it: the bus and sync engine over the open library's stores. */
export interface WebDevice extends Device {
  bus: Bus
  /** Synced data and the sync outbox. */
  store: DexieStore
  /** Device-only data (sessions, local settings). */
  localStore: DexieStore
  /** The library's documents and images on this device. */
  files: DeviceFiles
  /** Exports made, until handed over as downloads. */
  exports: WebExports
  deviceId: string
  /** The library open (see `libraries.ts`), and the registry of this browser's libraries. */
  library: Library
  registry: Registry
  /** Where the account's library is on the server (attaching a library: server.md §3.4). */
  serverStatus(): Promise<ServerStatus>
}

const now = () => Date.now()

/** The server's backups, their times as ms. */
function webBackups(api: HttpSyncServerOptions): BackupService {
  const backups = createHttpBackups(api)
  return {
    async list() {
      return (await backups.list()).map((backup) => ({
        id: backup.id,
        kind: backup.kind,
        createdAt: Date.parse(backup.createdAt),
        note: backup.note,
      }))
    },
    create: () => backups.create(),
    restore: (backupId) => backups.restore(backupId),
    delete: (backupId) => backups.delete(backupId),
  }
}

/**
 * Opens the open library's stores (see `libraries.ts`), rebuilds what an app update changed
 * (reporting progress), and brings up the bus.
 */
export async function startDevice(options: {
  ui: UiService
  onProgress: (progress: RebuildProgress) => void
}): Promise<WebDevice> {
  const registry = await openRegistry()
  const { deviceId, open: library } = registry
  viewsFor(library.id)
  const names = libraryDatabases(library)
  const store = await openDexieStore({ name: names.store })
  const localStore = await openDexieStore({ name: names.local })
  const { lastHlc, undoHistory } = await prepareStores(store, localStore, {
    onProgress: options.onProgress,
  })
  // The API on this origin, as the signed-in user (the session cookie: server.md §3.3). Each
  // request names the library's account, and the server refuses it when the browser's active
  // session is another account's (server.md §3.4).
  const api = {
    url: '/api',
    headers: (): Record<string, string> =>
      library.accountId ? { 'x-keiko-account': library.accountId } : {},
  }
  const server = createHttpSyncServer(api)
  const files = openDeviceFiles(names.files, api)
  const exports = exportService(files)
  const device = createDevice({
    store,
    localStore,
    server,
    deviceId,
    ids: createUuidV7Ids({ now }),
    eventIds: createUuidV7Ids({ now }),
    syncIds: createUuidV7Ids({ now }),
    now,
    timeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(lastHlc ? { lastHlc } : {}),
    ...(undoHistory ? { undoHistory } : {}),
    services: {
      ui: options.ui,
      auth: authService,
      account: {
        ...createHttpAccountService(api),
        // A picture is a file of the user's: uploaded, then shown through the server's public
        // picture address, which redirects to a signed download (server.md §5).
        async pictureUrl(userId, hash) {
          await files.upload([hash])
          return new URL(`${api.url}/pictures/${userId}/${hash}`, location.origin).href
        },
      },
      blobs: files.blobs,
      documents: documentService(files.get),
      anki: ankiService(files),
      exports,
      backups: webBackups(api),
      ai: openDeviceAi(names.ai),
      storage: createHttpFiles(api),
    },
    sync: { files },
  })
  return {
    ...device,
    store,
    localStore,
    files,
    exports,
    deviceId,
    library,
    registry,
    serverStatus: () => server.status(),
  }
}
