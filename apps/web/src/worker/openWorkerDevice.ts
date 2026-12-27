import { createAnswers } from '@keiko/commands'
import { createDevice, prepareStore } from '@keiko/commands/device'
import { createUuidV7Ids, picturePath } from '@keiko/core'
import { createHttpAccountService, createHttpAdminService, createHttpSyncServer } from '@keiko/data'
import { openSqliteChats, openSqliteStore } from '@keiko/store-sqlite'
import { openOpfsSqlite } from '@keiko/store-sqlite/web'
import { APP_VERSION } from '@/shared/lib/sync/versions'
import { afterRuns } from './afterRuns'
import { deviceApi } from './deviceApi'
import { openDeviceFiles } from './files/deviceFiles'
import { callPage, post, ui } from './pageCalls'
import { deleteLibrary } from './registry/deleteLibrary'
import { libraryDatabases } from './registry/libraryDatabases'
import { openRegistry } from './registry/openRegistry'
import { runCalls } from './runCalls'
import { ankiService } from './services/anki'
import { openDeviceAi } from './services/deviceAi'
import { exportService } from './services/exports'
import { libraryFileService } from './services/libraryFile'
import { watchServerVersion } from './serverVersion'

const now = () => Date.now()

export async function openWorkerDevice() {
  const registry = openRegistry(await openOpfsSqlite('/registry.sqlite'))
  const { deviceId, open: library } = registry
  // react-doctor-disable-next-line react-doctor/async-await-in-loop -- there is rarely more than one
  for (const libraryId of registry.removing) await deleteLibrary(registry, libraryId)
  const names = libraryDatabases(library)
  const store = openSqliteStore(await openOpfsSqlite(names.store))
  const { lastHlc, undoHistory } = await prepareStore(store, {
    onProgress: (progress) => post({ type: 'startProgress', progress }),
  })
  const api = {
    url: '/api',
    headers: (): Record<string, string> =>
      library.accountId ? { 'x-keiko-account': library.accountId } : {},
  }
  const serverVersion = watchServerVersion()
  const server = createHttpSyncServer({ ...api, fetch: serverVersion.fetch })
  const files = await openDeviceFiles(names.files, await openOpfsSqlite(names.filesDb), api)
  const exports = exportService(files)
  const libraryFiles = libraryFileService(store, files, exports, library)
  const aiDatabase = await openOpfsSqlite(names.ai)
  const chats = openSqliteChats(aiDatabase)
  const answers = createAnswers()
  const { bus } = createDevice({
    store,
    server,
    deviceId,
    ids: createUuidV7Ids({ now }),
    runIds: createUuidV7Ids({ now }),
    syncIds: createUuidV7Ids({ now }),
    now,
    timeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(lastHlc ? { lastHlc } : {}),
    undoHistory,
    services: {
      ui,
      auth: { signOut: (userId) => callPage(['auth', 'signOut'], [userId]) as Promise<void> },
      account: {
        ...createHttpAccountService(api),
        async pictureUrl(userId, hash) {
          await files.upload([hash])
          return new URL(`${api.url}${picturePath(userId, hash)}`, location.origin).href
        },
      },
      admin: createHttpAdminService(api),
      blobs: {
        ...files.blobs,
        async bytes(hash) {
          const blob = await files.get(hash)
          return blob ? new Uint8Array(await blob.arrayBuffer()) : null
        },
      },
      // Read on the page, which has pdf.js and the window it needs.
      documents: { pages: (blobId) => callPage(['documents', 'pages'], [blobId]) as never },
      anki: ankiService(files),
      exports,
      libraryFiles,
      ai: openDeviceAi(aiDatabase),
      chats,
      answers,
      languages: () => navigator.languages,
      versions: () => ({ app: APP_VERSION, server: serverVersion.version() }),
    },
    sync: {
      files,
      // Pushed as it goes: the worker is busy applying, so a status read would wait till the end.
      onProgress: (progress) => post({ type: 'event', topic: 'sync', payload: progress }),
      backup: (reason) => libraryFiles.keepVersion(reason),
    },
  })
  if (library.startOffline) {
    await bus.execute('account.useOffline')
    await registry.started(library.id)
  }
  afterRuns({ bus, store, files, chats, answers })
  const calls = runCalls(
    bus,
    deviceApi({
      bus,
      store,
      server,
      serverVersion: serverVersion.version,
      files,
      exports,
      libraryFiles,
      registry,
    }),
  )
  return { info: { deviceId, library }, ...calls }
}
