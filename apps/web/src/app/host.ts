/// <reference lib="webworker" />
import {
  commands,
  createAnswers,
  queries,
  type Bus,
  type ExecuteOptions,
  type Progress,
  type QueryOptions,
  type UiService,
} from '@keiko/commands'
import { createDevice, prepareStore } from '@keiko/commands/device'
import {
  createUuidV7Ids,
  pictureFileOf,
  picturePath,
  type ReadTables,
  type TableName,
} from '@keiko/core'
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

const post = (message: FromWorker) => postMessage(message)
const now = () => Date.now()

let pageCalls = 0
const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (e: Error) => void }>()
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

// Kept from the page's last message: `ui.canGoBack` is synchronous.
let canGoBack = false
const ui: UiService = {
  navigate: (route) => void callPage(['ui', 'navigate'], [route], true),
  canGoBack: () => canGoBack,
  back: () => void callPage(['ui', 'back'], [], true),
  setView: (name, value) => void callPage(['ui', 'setView'], [name, value], true),
  act: (action) => void callPage(['ui', 'act'], [action], true),
}

const forward = (change: { tables: ReadonlySet<TableName>; reset?: boolean }) =>
  post({ type: 'changed', tables: [...change.tables], reset: change.reset === true })

const BUSY_CHANGES_MS = 2000
// A chat's answer is long, but changes made meanwhile (a proposal) show at once.
const longCommands = new Set(
  commands.filter((command) => command.long && !command.liveChanges).map((command) => command.id),
)
const querySources = new Map(
  queries.flatMap((query) => (query.sources ? [[query.id, query.sources] as const] : [])),
)

// During a long run (and just after) changes are batched every two seconds: reading again after
// each step would take the worker from the run. Otherwise they go at once, as a review needs.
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

async function start() {
  const registry = openRegistry(await openOpfsSqlite('/registry.sqlite'))
  const { deviceId, open: library } = registry
  for (const libraryId of registry.removing) await deleteLibrary(libraryId)
  async function deleteLibrary(libraryId: string) {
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
  // The worker's requests carry the session cookie; each names the library's account.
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
        // Shown through the server's public picture address, which redirects to a signed download.
        async pictureUrl(userId, hash) {
          await files.upload([hash])
          return new URL(`${api.url}${picturePath(userId, hash)}`, location.origin).href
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
  if (library.startOffline) {
    await bus.execute('account.useOffline')
    await registry.started(library.id)
  }

  store.subscribe(changeForwarder(bus))
  bus.onRun((record) => post({ type: 'event', topic: 'run', payload: record }))
  // The account's picture stays: only its account row names it.
  bus.onRun((record) => {
    if (record.status !== 'ok' || !record.effects.includes('freesFiles')) return
    void (async () => {
      const picture = pictureFileOf((await store.get('account', 'device'))?.image)
      await files.prune(store, [...(picture ? [picture] : []), ...(await chats.files())])
    })().catch((error: unknown) => console.error('Letting go of unused files failed', error))
  })
  // An aborted import's notes are removed by their import's id, so its package can go.
  bus.onRun((record) => {
    if (record.status !== 'ok' || !record.effects.includes('endsImport')) return
    files
      .dropPackages(store)
      .catch((error: unknown) => console.error('Letting go of an import’s package failed', error))
  })
  bus.onRun((record) => {
    if (record.status !== 'ok') return
    if (
      record.tables.length > 0 ||
      record.effects.includes('undo') ||
      record.effects.includes('redo')
    )
      post({ type: 'changed', tables: ['history'], reset: false })
  })
  bus.onActivity((activity) => post({ type: 'event', topic: 'activity', payload: activity }))
  chats.subscribe(() => post({ type: 'changed', tables: ['chats'], reset: false }))
  answers.subscribe((chatId, seq, event) =>
    post({ type: 'event', topic: 'answer', payload: { chatId, seq, event } }),
  )

  const device$ = {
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
    releaseRows: () => store.release(),
    meta: (key: string) => store.meta(key),
    setMeta: (key: string, value: never) => store.setMeta(key, value),
  }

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
