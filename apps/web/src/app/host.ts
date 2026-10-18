/// <reference lib="webworker" />
import {
  commands,
  createAnswers,
  type Bus,
  type ExecuteOptions,
  type Progress,
  type QueryOptions,
  type UiService,
} from '@keiko/commands'
import { createDevice, prepareStore } from '@keiko/commands/device'
import { createUuidV7Ids, type ReadTables, type TableName } from '@keiko/core'
import {
  createDeviceChats,
  createHttpAccountService,
  createHttpChatServer,
  createHttpSyncServer,
} from '@keiko/data'
import { openSqliteChats, openSqliteStore } from '@keiko/store-sqlite'
import { openOpfsSqlite, opfsFiles } from '@keiko/store-sqlite/web'
import { openDeviceAi } from '@/lib/ai'
import { libraryFileService } from '@/lib/libraryFile'
import { ankiService, exportService } from '@/lib/anki'
import { authService } from '@/lib/auth'
import { openDeviceFiles } from '@/lib/files'
import { libraryDatabases, openRegistry } from '@/lib/libraries'
import {
  receiveError,
  sendError,
  type Call,
  type FromWorker,
  type PageAnswer,
  type ReadSource,
  type ToWorker,
} from '@/lib/remote'

/**
 * The device, in a worker (storage.md §4): the library's stores, the bus, the sync engine and the
 * services that need no window. The page reaches it by messages (`lib/remote.ts`); it reaches the
 * page for what needs the window (navigation, a PDF's text).
 */

const post = (message: FromWorker) => postMessage(message)
const now = () => Date.now()

let pageCalls = 0
const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (e: Error) => void }>()
/** Asks the page; `oneWay` when nothing comes back (navigation, a `ui.*` action). */
function callPage(path: string[], args: unknown[], oneWay = false): Promise<unknown> {
  const id = ++pageCalls
  post({ type: 'pageCall', id, path, args, ...(oneWay ? { oneWay } : {}) })
  if (oneWay) return Promise.resolve()
  return new Promise((resolve, reject) => waiting.set(id, { resolve, reject }))
}
function answered({ id, value, error }: PageAnswer) {
  const call = waiting.get(id)
  waiting.delete(id)
  if (error) call?.reject(receiveError(error))
  else call?.resolve(value)
}

/** Whether there's a screen to go back to, as the page last said (`ui.canGoBack` is synchronous). */
let canGoBack = false
const ui: UiService = {
  navigate: (route) => void callPage(['ui', 'navigate'], [route], true),
  canGoBack: () => canGoBack,
  back: () => void callPage(['ui', 'back'], [], true),
  setView: (name, value) => void callPage(['ui', 'setView'], [name, value], true),
  act: (action) => void callPage(['ui', 'act'], [action], true),
}

/** Forwards the library's changes to the page, for its reads and listeners. */
const forward = (change: { tables: ReadonlySet<TableName>; reset?: boolean }) =>
  post({ type: 'changed', tables: [...change.tables], reset: change.reset === true })

/** How often the page hears of changes while a long run goes on (an import, a sync). */
const BUSY_CHANGES_MS = 2000
// A chat's answer is long (it can be stopped), but changes made meanwhile (a proposal) show at once.
const longCommands = new Set(
  commands
    .filter((command) => command.long && !command.id.startsWith('ai.chat.'))
    .map((command) => command.id),
)

/**
 * Store changes for the page, which reads again what they touch. While a long run goes on (and
 * just after one, as an import's steps follow each other), they're gathered and sent at most every
 * two seconds: reading again after each step would take the worker from the run, more so as the
 * library grows. Otherwise they go at once, as a review needs.
 */
function changeForwarder(bus: Bus) {
  const running = new Set<number>()
  let endedAt = 0
  let sentAt = 0
  let gathered: { tables: Set<TableName>; reset: boolean } | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  const send = () => {
    timer = null
    if (!gathered) return
    forward(gathered)
    gathered = null
    sentAt = Date.now()
  }
  bus.onActivity((activity) => {
    if (!longCommands.has(activity.commandId)) return
    if (activity.done) {
      running.delete(activity.key)
      endedAt = Date.now()
    } else running.add(activity.key)
  })
  return (change: { tables: ReadonlySet<TableName>; reset?: boolean }) => {
    const busy = running.size > 0 || Date.now() - endedAt < BUSY_CHANGES_MS
    if (!busy && !gathered) {
      forward(change)
      return
    }
    gathered ??= { tables: new Set(), reset: false }
    for (const table of change.tables) gathered.tables.add(table)
    gathered.reset ||= change.reset === true
    timer ??= setTimeout(send, Math.max(0, BUSY_CHANGES_MS - (Date.now() - sentAt)))
  }
}

/** The server's backups, their times as ms. */
/** `tables`, recording which ones are read (a query's reads: the page reads again on change). */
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

/** Opens the library the registry names, rebuilds what an app update changed, starts the bus. */
async function start() {
  const registry = openRegistry(await openOpfsSqlite('/registry.sqlite'))
  const { deviceId, open: library } = registry
  for (const libraryId of registry.removing) await deleteLibrary(libraryId)
  async function deleteLibrary(libraryId: string) {
    // Not open (removing one opens another): its databases, its folder of files, then its entry.
    const pool = await opfsFiles()
    for (const path of pool.names()) {
      if (path.startsWith(`/library-${libraryId}-`) || path === `/library-${libraryId}.sqlite`) {
        pool.remove(path)
      }
    }
    const root = await navigator.storage.getDirectory()
    await root
      .removeEntry(libraryDatabases({ id: libraryId }).files, { recursive: true })
      .catch(() => {})
    await registry.removed(libraryId)
  }
  const names = libraryDatabases(library)
  const store = openSqliteStore(await openOpfsSqlite(names.store))
  const { lastHlc, undoHistory } = await prepareStore(store, {
    onProgress: (progress) => post({ type: 'startProgress', progress }),
  })
  // The API on this origin, as the signed-in user (the session cookie, which this worker's
  // requests carry: server.md §3.3). Each request names the library's account.
  const api = {
    url: '/api',
    headers: (): Record<string, string> =>
      library.accountId ? { 'x-keiko-account': library.accountId } : {},
  }
  const server = createHttpSyncServer(api)
  const files = await openDeviceFiles(names.files, await openOpfsSqlite(names.filesDb), api)
  const exports = exportService(files)
  const libraryFiles = libraryFileService(store, files, exports, library)
  const aiDatabase = await openOpfsSqlite(names.ai)
  // Chats sync with the account's chat store; without an account they stay here (ai.md §7).
  const chatServer = createHttpChatServer(api)
  const chats = createDeviceChats({
    local: openSqliteChats(aiDatabase),
    server: () => (library.accountId ? chatServer : null),
    uploadFiles: (hashes) => files.upload(hashes),
    onRefused: (chatId, error) =>
      console.warn(`The account's chat store refused a change to chat ${chatId}:`, error.message),
  })
  const answers = createAnswers()
  const device = createDevice({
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
      // The worker sees the browser's preferred languages, as the page does.
      languages: () => navigator.languages,
    },
    sync: {
      files,
      // Pushed as it goes: the worker is busy applying, so a status read would wait till the end.
      onProgress: (progress) => post({ type: 'event', topic: 'sync', payload: progress }),
      backup: (reason) => libraryFiles.keepVersion(reason),
    },
  })
  const { bus } = device
  // A library made to be used without an account: recorded at its first start, so it opens on
  // How to start, not the sign-in page.
  if (library.startOffline) {
    await bus.execute('account.useOffline')
    await registry.started(library.id)
  }

  // What changes, for the page's reads and listeners.
  store.subscribe(changeForwarder(bus))
  bus.onRun((record) => post({ type: 'event', topic: 'run', payload: record }))
  // After a deletion for good, the files nothing refers to any more go too (the account's picture
  // stays: only its account row names it).
  bus.onRun((record) => {
    if (record.status !== 'ok') return
    if (record.commandId !== 'library.deleted.purge' && record.commandId !== 'deck.purge') return
    void (async () => {
      const picture = (await store.get('account', 'device'))?.image?.split('/').at(-1)
      // Files attached in chats stay too.
      await files.prune(store, [...(picture ? [picture] : []), ...(await chats.files())])
    })().catch((error: unknown) => console.error('Letting go of unused files failed', error))
  })
  // An import that ended lets go of its package: everything came out of it (an aborted one's
  // notes are removed by their import's id).
  bus.onRun((record) => {
    if (record.status !== 'ok') return
    const finished =
      record.commandId === 'import.run' &&
      (record.params as { step: { kind: string } }).step.kind === 'finish'
    if (!finished && record.commandId !== 'import.abort') return
    files
      .dropPackages(store)
      .catch((error: unknown) => console.error('Letting go of an import’s package failed', error))
  })
  // The undo history changes with each change made, undone or done again (Settings → History).
  bus.onRun((record) => {
    if (record.status !== 'ok') return
    if (
      record.tables.length > 0 ||
      record.commandId === 'app.undo' ||
      record.commandId === 'app.redo'
    )
      post({ type: 'changed', tables: ['history'], reset: false })
  })
  bus.onActivity((activity) => post({ type: 'event', topic: 'activity', payload: activity }))
  // Chats change outside the library: their screens read again. An answer's pieces go as they come.
  chats.subscribe(() => post({ type: 'changed', tables: ['chats'], reset: false }))
  answers.subscribe((chatId, seq, event) =>
    post({ type: 'event', topic: 'answer', payload: { chatId, seq, event } }),
  )

  /** What the page may call, by path. */
  const device$ = {
    bus: {
      /** A query, with the tables it read (the page reads again when one of them changes). */
      async query(id: string, params: unknown) {
        const read = new Set<TableName>()
        const reads = tracking(store, read)
        const query = bus.query as (id: string, p: unknown, o: QueryOptions) => Promise<unknown>
        // Chat queries read the chats, kept outside the library; the history, the undo history.
        const tables = (): ReadSource[] => [
          ...read,
          ...(id.startsWith('ai.chat.') ? ['chats' as const] : []),
          ...(id === 'app.history.list' ? ['history' as const] : []),
        ]
        try {
          return { value: await query(id, params, { reads }), tables: tables() }
        } catch (error) {
          // What it read before failing goes with the error: the page reads again on a change
          // there (the deck it asked about arriving).
          throw Object.assign(error instanceof Error ? error : new Error(String(error)), {
            tables: tables(),
          })
        }
      },
      call: (...args: Parameters<Bus['call']>) => bus.call(...args),
      /**
       * What a command would do, run in a rolled-back transaction: how many cards it would add and
       * remove (a note type's Save says so first).
       */
      async preview(id: string, params: unknown) {
        const preview = bus.preview as (id: string, p: unknown) => ReturnType<Bus['preview']>
        const { changes } = await preview(id, params)
        let added = 0
        let removed = 0
        for (const { table, before, after } of changes) {
          if (table !== 'cards') continue
          const was = before !== null && !(before as { deleted: boolean }).deleted
          const is = after !== null && !(after as { deleted: boolean }).deleted
          if (!was && is) added++
          if (was && !is) removed++
        }
        return { cards: { added, removed } }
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
      /** A media file by the name a card's field gives it (`media`: an import's or the editor's). */
      async byName(name: string) {
        const row = (await store.where('media', 'name', name)).find((m) => !m.deleted)
        return row ? files.get(row.blobId) : null
      },
    },
    exports: { take: (blobId: string) => exports.take(blobId) },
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
    /** The page is hidden: the rows the store keeps decoded go (storage.md §2). */
    releaseRows: () => store.release(),
    meta: (key: string) => store.meta(key),
    setMeta: (key: string, value: never) => store.setMeta(key, value),
  }

  /** Long calls (`bus.execute`) by id, with the signal the page can abort. */
  const signals = new Map<number, { aborted: boolean }>()

  async function run({ id, path, args, long }: Call) {
    try {
      let value: unknown
      if (path.join('.') === 'bus.execute') {
        const [commandId, params, options = {}] = args as [string, unknown, ExecuteOptions?]
        const signal = { aborted: false }
        signals.set(id, signal)
        const execute = bus.execute as (
          id: string,
          p: unknown,
          o: ExecuteOptions,
        ) => Promise<unknown>
        value = await execute(commandId, params, {
          ...options,
          ...(long
            ? {
                signal,
                onProgress: (progress: Progress) => post({ type: 'progress', id, progress }),
              }
            : {}),
        })
      } else {
        let target: unknown = device$
        for (const key of path.slice(0, -1)) target = (target as Record<string, unknown>)[key]
        const method = (target as Record<string, (...a: unknown[]) => unknown>)[path.at(-1)!]
        if (typeof method !== 'function') throw new Error(`No ${path.join('.')} on the device`)
        value = await method(...args)
      }
      post({ type: 'answer', id, value })
    } catch (error) {
      post({ type: 'answer', id, error: sendError(error) })
    } finally {
      signals.delete(id)
    }
  }

  return {
    info: { deviceId, library },
    run,
    abort: (id: number) => {
      const signal = signals.get(id)
      if (signal) signal.aborted = true
    },
  }
}

let started: Awaited<ReturnType<typeof start>> | null = null
/** Calls that came before the device was up wait for it. */
const early: Call[] = []

addEventListener('message', (event: MessageEvent<ToWorker>) => {
  const message = event.data
  switch (message.type) {
    case 'start':
      start()
        .then((device) => {
          started = device
          post({ type: 'started', device: device.info })
          for (const call of early.splice(0)) void device.run(call)
        })
        .catch((error: unknown) => post({ type: 'started', error: sendError(error) }))
      return
    case 'call':
      if (started) void started.run(message)
      else early.push(message)
      return
    case 'abort':
      started?.abort(message.id)
      return
    case 'pageAnswer':
      answered(message)
      return
    case 'pageState':
      canGoBack = message.canGoBack
      return
  }
})
