import { createAi, createFakeProvider, memoryAiStorage } from '@keiko/ai'
import { writeAnkiPackage, type CreateSqlite } from '@keiko/anki'
import {
  createSequentialIds,
  filesOfLibrary,
  hex,
  sha256,
  utf8,
  type Chats,
  type IdGenerator,
  type SyncRow,
} from '@keiko/core'
import {
  createTestSyncServer,
  type SyncEngine,
  type SyncEngineOptions,
  type SyncServerHost,
  type SyncServiceOptions,
  type TestSyncServer,
} from '@keiko/data'
import {
  LibraryFileError,
  openSqliteStore,
  type SqliteStore,
  type SqliteStoreOptions,
} from '@keiko/store-sqlite'
import { openNodeLibraryFile, openNodeSqlite, writeNodeLibraryFile } from '@keiko/store-sqlite/node'
import { openSqliteChats } from '@keiko/store-sqlite'
import { createSqliteLibraries } from '@keiko/store-sqlite/server'
import type { Bus, ConfirmationRequest, RunRecord } from '../bus.ts'
import type { DeviceReminders } from '../account/reminders.ts'
import type { KeptHistory } from '../history.ts'
import type {
  AnkiService,
  ExportService,
  LibraryFileService,
  LibraryVersion,
  ReplaceReason,
} from '../services.ts'
import type { Route } from '../ui/types.ts'
import type { UiAction } from '../ui/actions.ts'
import { createDevice, prepareStore } from '../device.ts'
import { createAnswers, type Answers } from '../ai/answers.ts'

function createFakeFiles() {
  const documents = new Map<string, string[]>()
  const contents = new Map<string, Uint8Array>()
  return {
    upload(blobId: string, pages: string[] = [], bytes?: Uint8Array) {
      documents.set(blobId, pages)
      if (bytes) contents.set(blobId, bytes)
    },
    blobs: {
      has: async (blobId: string) => documents.has(blobId),
      bytes: async (blobId: string) => contents.get(blobId) ?? null,
    },
    documents: { pages: async (blobId: string) => documents.get(blobId) ?? [] },
  }
}

const refuse = (message: string, reason: string | null = null) =>
  Object.assign(new Error(message), { name: 'AccountError', reason })

// `freshSignIn: false` makes deletion refuse, as a server does for an old session.
function createFakeAccount(
  devices: readonly string[] = [],
  holds: (hash: string) => Promise<boolean> = async () => true,
) {
  const state = {
    deleted: false,
    freshSignIn: true,
    devices: new Set(devices),
    names: new Map<string, string>(),
    connections: new Map<string, { name: string; connectedAt: number }>(),
    signInMethods: new Map<string, { kind: string; name: string | null; addedAt: number }>([
      ['passkey-1', { kind: 'passkey', name: 'Keiko', addedAt: 0 }],
    ]),
    name: null as string | null,
    signOuts: 0,
    image: null as string | null,
    pictures: [] as string[],
    reminders: new Map<string, DeviceReminders>(),
  }
  return {
    state,
    auth: {
      async signOut(_userId: string) {
        state.signOuts++
      },
    },
    service: {
      async deleteAccount() {
        if (state.deleted) throw refuse('Sign in first')
        if (!state.freshSignIn) throw refuse('Sign in again to delete your account', 'freshSignIn')
        state.deleted = true
        state.devices.clear()
      },
      async removeDevice(deviceId: string) {
        if (state.deleted) throw refuse('Sign in first')
        state.devices.delete(deviceId)
      },
      async listDevices() {
        return [...state.devices].map((deviceId) => ({
          deviceId,
          name: state.names.get(deviceId) ?? deviceId,
          platform: 'web',
          lastSyncAt: null,
        }))
      },
      async listConnections() {
        return {
          endpoint: 'https://keiko.test/api/mcp',
          connections: [...state.connections].map(([clientId, connection]) => ({
            clientId,
            ...connection,
          })),
        }
      },
      async removeConnection(clientId: string) {
        if (state.deleted) throw refuse('Sign in first')
        state.connections.delete(clientId)
      },
      async storage() {
        return { libraryBytes: 0, fileBytes: 0, usedBytes: 0, limit: null }
      },
      async listSignInMethods() {
        return [...state.signInMethods].map(([id, method]) => ({ id, ...method }))
      },
      async removeSignInMethod(id: string) {
        if (state.deleted) throw refuse('Sign in first')
        if (!state.freshSignIn) throw refuse('Sign in again to remove it', 'freshSignIn')
        if (state.signInMethods.has(id) && state.signInMethods.size === 1) {
          throw refuse('It’s the only way to sign in to this account', 'lastSignInMethod')
        }
        state.signInMethods.delete(id)
      },
      async renamePasskey(id: string, name: string) {
        if (state.deleted) throw refuse('Sign in first')
        const method = state.signInMethods.get(id)
        if (method?.kind !== 'passkey') throw refuse('Passkey not found')
        state.signInMethods.set(id, { ...method, name })
      },
      async registerDevice(device: { deviceId: string; name: string; platform: string }) {
        if (state.deleted) throw refuse('Sign in first')
        state.devices.add(device.deviceId)
        state.names.set(device.deviceId, device.name)
      },
      async setReminders(reminders: DeviceReminders) {
        if (state.deleted) throw refuse('Sign in first')
        state.reminders.set(reminders.deviceId, reminders)
      },
      async pushKey() {
        return 'test-push-key'
      },
      async updateProfile(profile: { name?: string; image?: string | null }) {
        if (state.deleted) throw refuse('Sign in first')
        if (profile.name !== undefined) state.name = profile.name
        if (profile.image !== undefined) state.image = profile.image
      },
      async pictureUrl(userId: string, hash: string) {
        if (!(await holds(hash))) throw refuse('No such file on this device')
        state.pictures.push(hash)
        return `https://keiko.test/pictures/${userId}/${hash}`
      },
    },
  }
}

// A media file's bytes are its name: the fakes hold none.
function createFakeExports(sqlite?: CreateSqlite) {
  const files = new Map<string, { name: string; type: string; bytes: Uint8Array }>()
  const keep = (bytes: Uint8Array, name: string, type: string) => {
    const blobId = hex(sha256(bytes))
    files.set(blobId, { name, type, bytes })
    return { blobId, name, type, size: bytes.length }
  }
  const service: ExportService = {
    async ankiPackage(data, media, name) {
      if (!sqlite) throw new Error('Pass `sqlite` to createTestApp to export packages')
      const named = media.map((file) => ({ name: file.name, data: utf8(file.name) }))
      const bytes = await writeAnkiPackage({ ...data, media: named }, sqlite)
      return keep(bytes, name, 'application/octet-stream')
    },
    async text(content, name, type) {
      return keep(utf8(content), name, type)
    },
  }
  return { files, service }
}

function createFakeLibraryFiles(store: SqliteStore) {
  const held = new Map<string, Uint8Array>()
  const versions: { version: LibraryVersion; rows: SyncRow[] }[] = []
  const exports = new Map<string, { name: string; bytes: Uint8Array }>()
  const service: LibraryFileService = {
    async write({ media, name }) {
      const ids = media ? await filesOfLibrary(store, Date.now()) : []
      const bytes = await writeNodeLibraryFile(
        store,
        (async function* () {
          // A file this device doesn't hold is left out, not the export.
          for (const id of ids) {
            const data = held.get(id)
            if (data) yield { id, data }
          }
        })(),
      )
      const blobId = hex(sha256(bytes))
      exports.set(blobId, { name, bytes })
      return { blobId, name, type: 'application/zip', size: bytes.length }
    },
    async open(blobId) {
      const bytes = held.get(blobId) ?? exports.get(blobId)?.bytes
      if (!bytes) throw new Error(`No file ${blobId} on this device`)
      const opened = await openNodeLibraryFile(bytes)
      return {
        rows: opened.rows,
        async keepFiles() {
          // Each checked before any is kept: a damaged one stores nothing.
          const files = await Promise.all(
            opened.files.map(async (id) => [id, await opened.file(id)] as const),
          )
          for (const [id, data] of files) {
            if (hex(sha256(data)) !== id) {
              throw new LibraryFileError('A file in this library is damaged')
            }
          }
          for (const [id, data] of files) held.set(id, data)
        },
      }
    },
    async versions() {
      return versions.map(({ version }) => version).toReversed()
    },
    async openVersion(versionId) {
      const kept = versions.find(({ version }) => version.id === versionId)
      if (!kept) throw new LibraryFileError('That earlier version isn’t on this device anymore')
      return { rows: kept.rows }
    },
  }
  return {
    held,
    exports,
    service,
    async keep(id: string, at: number, reason: ReplaceReason) {
      const rows: SyncRow[] = []
      for (let page = await store.syncedRows({ maxBytes: 1 << 20 }); page.length > 0;) {
        rows.push(...page.filter((row) => row.row !== null))
        const last = page.at(-1)!
        page = await store.syncedRows({
          after: { table: last.table, id: last.id },
          maxBytes: 1 << 20,
        })
      }
      versions.push({ version: { id, at, reason }, rows })
    },
    put(bytes: Uint8Array) {
      const id = hex(sha256(bytes))
      held.set(id, bytes)
      return id
    },
  }
}

// Anthropic takes `sk-ant-good`, OpenAI `sk-good`.
function createFakeAi(now: () => number) {
  const providers = {
    anthropic: createFakeProvider('anthropic', { keys: ['sk-ant-good'] }),
    openai: createFakeProvider('openai', { keys: ['sk-good'] }),
  }
  return { providers, service: createAi({ storage: memoryAiStorage(), providers, now }) }
}

function createFakeUi() {
  const history: Route[] = [{ screen: 'home' }]
  const actions: UiAction[] = []
  return {
    history,
    actions,
    current: () => history.at(-1)!,
    service: {
      navigate(route: Route) {
        history.push(route)
      },
      canGoBack: () => history.length > 1,
      back() {
        if (history.length > 1) history.pop()
      },
      act(action: UiAction) {
        actions.push(action)
      },
    },
  }
}

export interface TestApp {
  bus: Bus
  store: SqliteStore
  clock: { now(): number; advance(ms: number): void }
  runs: RunRecord[]
  files: ReturnType<typeof createFakeFiles>
  account: ReturnType<typeof createFakeAccount>
  exports: ReturnType<typeof createFakeExports>
  libraryFiles: ReturnType<typeof createFakeLibraryFiles>
  ui: ReturnType<typeof createFakeUi>
  ai: ReturnType<typeof createFakeAi>
  sync: SyncEngine
  server: SyncServerHost
  chats: Chats
  answers: Answers
  deviceBackups: string[]
  restartOptions: TestAppOptions & {
    deviceId: string
    server: SyncServerHost
    store: SqliteStore
    chats: Chats
    restarts: number
  }
}

let databases = 0
const databaseOf = new WeakMap<SqliteStore, string>()

function openTestStore(name: string, options: SqliteStoreOptions): SqliteStore {
  // A read of the store from inside its own transaction fails the test instead of hanging it.
  const store = openSqliteStore(openNodeSqlite(name), { strictReads: true, ...options })
  databaseOf.set(store, name)
  return store
}

// The store every platform runs, so tests run the same SQL. `{ strictReads: false }` for a test
// that reads beside a transaction on purpose.
export function createTestStore(options: SqliteStoreOptions = {}): SqliteStore {
  return openTestStore(`file:keiko-test-${++databases}?mode=memory&cache=shared`, options)
}

// The old connection stays open, so a test may compare the app before and after.
export function reopenTestStore(store: SqliteStore, options: SqliteStoreOptions = {}): SqliteStore {
  const name = databaseOf.get(store)
  if (!name) throw new Error('Not a test store')
  return openTestStore(name, options)
}

export function createTestServer(options: SyncServiceOptions = {}): TestSyncServer {
  return createTestSyncServer(createSqliteLibraries({ dir: '', memory: true }).storage, options)
}

export interface TestAppOptions {
  ids?: IdGenerator
  sync?: Pick<
    SyncEngineOptions,
    'pushBytes' | 'uploadBytes' | 'mergeRows' | 'largeDownload' | 'files' | 'onProgress'
  >
  sqlite?: CreateSqlite
  /** Ms; defaults to Monday 5 January 2026, 09:00 UTC. */
  start?: number
  confirm?: (request: ConfirmationRequest) => Promise<boolean>
  /** Defaults to Europe/Paris. */
  timeZone?: string
  /** Shared between test apps, they are devices of one user. */
  server?: SyncServerHost
  /** Defaults to a new device's: none. */
  chats?: Chats
  /** Also prefixes generated ids, so devices never mint the same id. */
  deviceId?: string
  userId?: string
  store?: SqliteStore
  /** Defaults to the device id. */
  idPrefix?: string
  lastHlc?: string
  undoHistory?: KeptHistory
  restarts?: number
  onListenerError?: (error: unknown) => void
  anki?: AnkiService
}

export function createTestApp(options: TestAppOptions = {}): TestApp {
  let time = options.start ?? Date.UTC(2026, 0, 5, 9)
  const now = () => time
  const deviceId = options.deviceId ?? 'device-test'
  const prefix = options.idPrefix ?? (options.deviceId ? `${options.deviceId}-` : '')
  const store = options.store ?? createTestStore()
  const files = createFakeFiles()
  const account = createFakeAccount(['device-test', 'phone'], (hash) => files.blobs.has(hash))
  const exports = createFakeExports(options.sqlite)
  const libraryFiles = createFakeLibraryFiles(store)
  const ui = createFakeUi()
  const ai = createFakeAi(now)
  const server = options.server ?? createTestServer()
  const deviceBackups: string[] = []
  const userId = options.userId ?? 'user-test'
  const chats = options.chats ?? openSqliteChats(openNodeSqlite(':memory:'))
  const answers = createAnswers()
  const { bus, sync } = createDevice({
    store,
    server: server.forUser(userId),
    deviceId,
    ids: options.ids ?? createSequentialIds(`${prefix}id`),
    runIds: createSequentialIds(`${prefix}run`),
    syncIds: createSequentialIds(`${prefix}sync`),
    now,
    timeZone: () => options.timeZone ?? 'Europe/Paris',
    services: {
      blobs: files.blobs,
      documents: files.documents,
      account: account.service,
      auth: account.auth,
      exports: exports.service,
      libraryFiles: libraryFiles.service,
      ui: ui.service,
      ai: ai.service,
      chats,
      answers,
      versions: () => ({ app: '1.2.0', server: '1.3.0' }),
      ...(options.anki ? { anki: options.anki } : {}),
    },
    ...(options.lastHlc ? { lastHlc: options.lastHlc } : {}),
    ...(options.undoHistory ? { undoHistory: options.undoHistory } : {}),
    ...(options.confirm ? { confirm: options.confirm } : {}),
    ...(options.onListenerError ? { onListenerError: options.onListenerError } : {}),
    sync: {
      ...options.sync,
      async backup(reason) {
        const id = `${prefix}backup-${deviceBackups.length + 1}`
        deviceBackups.push(id)
        await libraryFiles.keep(id, now(), reason)
        return id
      },
    },
  })
  const runs: RunRecord[] = []
  bus.onRun((record) => runs.push(record))
  const { start: _start, ...lasting } = options
  return {
    bus,
    store,
    clock: {
      now,
      advance(ms) {
        time += ms
      },
    },
    runs,
    files,
    libraryFiles,
    account,
    exports,
    ui,
    ai,
    sync,
    server,
    chats,
    answers,
    deviceBackups,
    restartOptions: {
      ...lasting,
      store,
      chats,
      deviceId,
      server,
      restarts: options.restarts ?? 0,
    },
  }
}

// Each restart's fresh ids get their own prefix; real devices use UUIDs.
export async function restart(app: TestApp): Promise<TestApp> {
  const { restartOptions } = app
  const store = reopenTestStore(restartOptions.store)
  const { lastHlc, undoHistory } = await prepareStore(store)
  const restarts = restartOptions.restarts + 1
  return createTestApp({
    ...restartOptions,
    store,
    start: app.clock.now(),
    restarts,
    idPrefix: `${restartOptions.deviceId}-r${restarts}-`,
    ...(lastHlc ? { lastHlc } : {}),
    undoHistory,
  })
}
