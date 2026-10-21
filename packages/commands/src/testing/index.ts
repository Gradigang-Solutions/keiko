import { createAi, createFakeProvider, memoryAiStorage } from '@keiko/ai'
import { writeAnkiPackage, type CreateSqlite } from '@keiko/anki'
import { createSequentialIds, filesOfLibrary, hex, sha256, utf8, type SyncRow } from '@keiko/core'
import {
  createChatService,
  createDeviceChats,
  createTestSyncServer,
  type ChatLocalStorage,
  type ChatServerHost,
  type DeviceChats,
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
import type { Bus, ConfirmationRequest, KeptHistory, RunRecord } from '../bus.ts'
import type {
  AnkiService,
  DeckSort,
  ExportService,
  LibraryFileService,
  LibraryVersion,
  ReplaceReason,
  Route,
  UiAction,
} from '../define.ts'
import { createDevice, prepareStore } from '../device.ts'
import { createAnswers, type Answers } from '../ai/answers.ts'

/** In-memory stand-ins for blob storage and PDF text extraction. */
export function createFakeFiles() {
  const documents = new Map<string, string[]>()
  const contents = new Map<string, Uint8Array>()
  return {
    /** "Uploads" a document: its blob id, the text of each page, and its bytes. */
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

/** A refusal as the account service makes it. */
const refuse = (message: string, reason: string | null = null) =>
  Object.assign(new Error(message), { name: 'AccountError', reason })

/**
 * An in-memory account on the server: its devices, and whether it's deleted. `freshSignIn: false`
 * makes deletion refuse, as a server does for an old session.
 */
export function createFakeAccount(
  devices: readonly string[] = [],
  /** Whether this device holds a file: a picture is uploaded from it. */
  holds: (hash: string) => Promise<boolean> = async () => true,
) {
  const state = {
    deleted: false,
    freshSignIn: true,
    devices: new Set(devices),
    names: new Map<string, string>(),
    /** The apps connected to the account, by client id. */
    connections: new Map<string, { name: string; connectedAt: number }>(),
    /** The account's name on the server. */
    name: null as string | null,
    /** Server sign-outs. */
    signOuts: 0,
    /** The account's picture on the server, and the files uploaded for pictures. */
    image: null as string | null,
    pictures: [] as string[],
  }
  return {
    state,
    /** The session on the server, signed out by `auth.signOut`. */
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
      async registerDevice(device: { deviceId: string; name: string; platform: string }) {
        if (state.deleted) throw refuse('Sign in first')
        state.devices.add(device.deviceId)
        state.names.set(device.deviceId, device.name)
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

/**
 * Exports written as a device writes them, kept by their id: packages with the SQLite given
 * (Node's, in tests that run there). A media file's bytes are its name: the fakes hold none.
 */
export function createFakeExports(sqlite?: CreateSqlite) {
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

/**
 * Library files on a test device (Node's SQLite, on temporary files): `put` stores a file the
 * user picked and returns its id, `held` is what the device holds by id (media too); exports are
 * kept by id until read again.
 */
export function createFakeLibraryFiles(store: SqliteStore) {
  const held = new Map<string, Uint8Array>()
  /** The earlier versions kept (`keep`), newest last. */
  const versions: { version: LibraryVersion; rows: SyncRow[] }[] = []
  const exports = new Map<string, { name: string; bytes: Uint8Array }>()
  const service: LibraryFileService = {
    async write({ media, name }) {
      const ids = media ? await filesOfLibrary(store) : []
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
    /** Keeps the library's synced rows as an earlier version (a device's copy before a replace). */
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

/**
 * The AI over fake providers (`createFakeProvider`): Anthropic takes `sk-ant-good`, OpenAI
 * `sk-good`; keys and log in memory, on the test clock.
 */
export function createFakeAi(now: () => number) {
  const providers = {
    anthropic: createFakeProvider('anthropic', { keys: ['sk-ant-good'] }),
    openai: createFakeProvider('openai', { keys: ['sk-good'] }),
  }
  return { providers, service: createAi({ storage: memoryAiStorage(), providers, now }) }
}

/** An in-memory interface: the screens shown, newest last, starting at Home. */
export function createFakeUi() {
  const history: Route[] = [{ screen: 'home' }]
  /** How screens show their content. */
  const views: { 'home.deckSort'?: DeckSort } = {}
  /** What `ui.*` commands asked for, in order. */
  const actions: UiAction[] = []
  return {
    history,
    views,
    actions,
    /** The screen on show. */
    current: () => history.at(-1)!,
    service: {
      navigate(route: Route) {
        history.push(route)
      },
      canGoBack: () => history.length > 1,
      back() {
        if (history.length > 1) history.pop()
      },
      setView(name: 'home.deckSort', value: DeckSort) {
        views[name] = value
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
  /** Every run reported by the bus, in order. */
  runs: RunRecord[]
  files: ReturnType<typeof createFakeFiles>
  account: ReturnType<typeof createFakeAccount>
  exports: ReturnType<typeof createFakeExports>
  libraryFiles: ReturnType<typeof createFakeLibraryFiles>
  ui: ReturnType<typeof createFakeUi>
  ai: ReturnType<typeof createFakeAi>
  sync: SyncEngine
  server: SyncServerHost & { chats?: ChatServerHost }
  chats: DeviceChats
  /** The answers being written, as the screens follow them. */
  answers: Answers
  /** The library copies kept before it was replaced (a download, a library file), by id. */
  deviceBackups: string[]
  /** How to bring the same device back up (used by `restart`). */
  restartOptions: TestAppOptions & {
    deviceId: string
    server: SyncServerHost & { chats?: ChatServerHost }
    store: SqliteStore
    chatStore: ChatLocalStorage
    restarts: number
  }
}

let databases = 0
/** Each test store's database. */
const databaseOf = new WeakMap<SqliteStore, string>()

function openTestStore(name: string, options: SqliteStoreOptions): SqliteStore {
  // A read of the store from inside its own transaction fails the test instead of hanging it.
  const store = openSqliteStore(openNodeSqlite(name), { strictReads: true, ...options })
  databaseOf.set(store, name)
  return store
}

/**
 * A store on a new SQLite database in memory (`node:sqlite`): the store every platform runs, so
 * tests run the same SQL (data.md §3). It refuses a read while a transaction is open
 * (`strictReads`), so a read from inside a transaction fails its test instead of hanging it; a
 * test that reads beside a transaction on purpose passes `{ strictReads: false }`.
 */
export function createTestStore(options: SqliteStoreOptions = {}): SqliteStore {
  return openTestStore(`file:keiko-test-${++databases}?mode=memory&cache=shared`, options)
}

/**
 * The same database on a connection of its own, as an app restart opens it: only what it holds
 * carries over. The old connection stays open (a test may compare the app before and after).
 */
export function reopenTestStore(store: SqliteStore, options: SqliteStoreOptions = {}): SqliteStore {
  const name = databaseOf.get(store)
  if (!name) throw new Error('Not a test store')
  return openTestStore(name, options)
}

/** The sync server and the chat store, as one server for each user's devices. */
export type TestServer = TestSyncServer & { chats: ChatServerHost }

/** The server, its users' libraries and chats in memory (SQLite, as on the server). */
export function createTestServer(options: SyncServiceOptions = {}): TestServer {
  const { storage, chats } = createSqliteLibraries({ dir: '', memory: true })
  return {
    ...createTestSyncServer(storage, options),
    chats: createChatService(chats, options.now ? { now: options.now } : {}),
  }
}

export interface TestAppOptions {
  /** Sync batch sizes (small ones exercise paging), and the files uploaded before a push. */
  sync?: Pick<
    SyncEngineOptions,
    'pushBytes' | 'uploadBytes' | 'mergeRows' | 'largeDownload' | 'files' | 'onProgress'
  >
  /** A new SQLite database, for exporting Anki packages (Node's in tests that run there). */
  sqlite?: CreateSqlite
  /** Wall-clock start, ms. Defaults to Monday 5 January 2026, 09:00 UTC. */
  start?: number
  confirm?: (request: ConfirmationRequest) => Promise<boolean>
  /** Defaults to Europe/Paris. */
  timeZone?: string
  /** Share one server between several test apps to simulate devices of one user. */
  server?: SyncServerHost & { chats?: ChatServerHost }
  /** The device's chats (see `restart`). */
  chatStore?: ChatLocalStorage
  /** Also prefixes generated ids, so devices never mint the same id. */
  deviceId?: string
  userId?: string
  /** Reuse a device's library (see `restart`). */
  store?: SqliteStore
  /** Prefix for generated ids; defaults to the device id. */
  idPrefix?: string
  /** Last HLC timestamp the device stored, so its clock carries on after it. */
  lastHlc?: string
  /** The undo history the device kept. */
  undoHistory?: KeptHistory
  /** How many times this device has restarted (numbers the ids of each restart). */
  restarts?: number
  /** Where a failing `onRun` listener's error goes. */
  onListenerError?: (error: unknown) => void
  /** Anki packages for `import.*` (the import tests bring a Node one). */
  anki?: AnkiService
}

/**
 * A device as the apps bring one up (`createDevice`), on an in-memory library, with a manual
 * clock, sequential ids and an in-memory sync server.
 */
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
  const chatStore = options.chatStore ?? openSqliteChats(openNodeSqlite(':memory:'))
  const chatServer = server.chats?.forUser(userId) ?? null
  const chats = createDeviceChats({ local: chatStore, server: () => chatServer })
  const answers = createAnswers()
  const { bus, sync } = createDevice({
    store,
    server: server.forUser(userId),
    deviceId,
    ids: createSequentialIds(`${prefix}id`),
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
      chatStore,
      deviceId,
      server,
      restarts: options.restarts ?? 0,
    },
  }
}

/**
 * The same device after the app restarts (`createDevice` on the library it left; nothing kept in
 * memory). Each restart's fresh ids get their own prefix; real devices use UUIDs.
 */
export async function restart(app: TestApp): Promise<TestApp> {
  const { restartOptions } = app
  // Opened again, like a database after a restart: only what it holds carries over.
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
