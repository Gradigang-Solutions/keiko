import type {
  Activity,
  AnswerEvent,
  Bus,
  CommandListItem,
  Progress,
  RunEffect,
  RunRecord,
  UiService,
} from '@keiko/commands'
import type { RebuildProgress } from '@keiko/core'
import type { ServerStatus, SyncProgress } from '@keiko/data'
import type { Library, Profile } from '@/lib/libraries'
import { noticeUndo } from '@/lib/undoNotice'
import {
  receiveError,
  sendError,
  type DeviceInfo,
  type FromWorker,
  type ReadSource,
  type ToWorker,
} from '@/lib/remote'
import { documentService } from '@/features/material'

/** What a query read, so a screen reads again when one of those tables (or the chats) changes. */
export type QueryReads = ReadSource[]

/** A commit's (or a rebuild's) changed tables in the library, or the chats changing. */
export interface DeviceChange {
  tables: ReadonlySet<ReadSource>
  reset: boolean
}

/** The library's files on this device, as the page reaches them (they're kept by the worker). */
export interface PageFiles {
  put(file: Blob): Promise<string>
  get(hash: string): Promise<Blob | null>
  blobs: { has(hash: string): Promise<boolean> }
  /** Fetches the files the library refers to that this device doesn't hold yet. */
  download(): Promise<void>
  /** How far a download is: how many of the files it fetches have come. */
  onDownload(listener: (progress: { done: number; total: number }) => void): () => void
  /** A media file by the name a card's field gives it. */
  byName(name: string): Promise<Blob | null>
}

/** The registry of this browser's libraries (`lib/libraries.ts`), kept by the worker. */
export interface PageRegistry {
  get(libraryId: string): Promise<Library | undefined>
  list(): Promise<Library[]>
  setProfile(accountId: string, profile: Profile): Promise<void>
  forAccount(accountId: string): Promise<Library | undefined>
  libraryFor(accountId: string): Promise<Library>
  attach(libraryId: string, accountId: string): Promise<void>
  switchTo(libraryId: string): Promise<void>
  detach(libraryId: string): Promise<void>
  remove(libraryId: string): Promise<void>
  create(name: string): Promise<Library>
  rename(libraryId: string, name: string): Promise<void>
}

/**
 * The device as the page has it (storage.md §4): the bus, files, registry and sync state of a
 * device that runs in a worker, reached by messages. Commands and queries take and give plain
 * data, as everywhere.
 */
export interface WebDevice {
  bus: Bus
  /** How many cards a command would add and remove, run in a rolled-back transaction. */
  previewCards(id: string, params: unknown): Promise<{ added: number; removed: number }>
  /** A query, with the tables it read (`useQueries` reads again when one changes). */
  query(id: string, params: unknown): Promise<{ value: unknown; tables: QueryReads }>
  /** Called after each commit, rebuild or rebase in the device's stores. */
  onChange(listener: (change: DeviceChange) => void): () => void
  /** Each piece of an answer being written, as it comes, numbered in its chat (`seq`). */
  onAnswer(listener: (chatId: string, seq: number, event: AnswerEvent) => void): () => void
  /** A sync's steps as it goes, as the engine reports them; null once it's over. */
  onSyncProgress(listener: (progress: SyncProgress | null) => void): () => void
  files: PageFiles
  /** Exports made, until handed over as downloads. */
  exports: { take(blobId: string): Promise<Blob | undefined> }
  /** A library file the user picked, held by the worker until `library.import` opens it. */
  libraryFiles: { pick(file: Blob): Promise<string>; drop(id: string): Promise<void> }
  deviceId: string
  /** The library open (see `libraries.ts`), and the registry of this browser's libraries. */
  library: Library
  registry: PageRegistry
  /** Where the account's library is on the server (attaching a library: server.md §3.4). */
  serverStatus(): Promise<ServerStatus>
  /** Small values the device keeps for this library, never synced (the library's meta). */
  meta(key: string): Promise<unknown>
  setMeta(key: string, value: unknown): Promise<void>
}

/**
 * Starts the device in its worker and gives the page its side: the worker opens the library the
 * registry names, rebuilding what an app update changed (`onProgress`), and asks the page for
 * navigation and PDFs' text as it runs.
 */
export async function startDevice(options: {
  ui: Omit<UiService, 'canGoBack'> & { canGoBack(): boolean }
  /** Called as the page's history changes, so the worker knows whether going back is possible. */
  onHistory(listener: () => void): void
  onProgress: (progress: RebuildProgress) => void
}): Promise<WebDevice> {
  const worker = new Worker(new URL('./host.ts', import.meta.url), { type: 'module' })
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a Worker's postMessage takes no target origin
  const send = (message: ToWorker) => worker.postMessage(message)

  let calls = 0
  const pending = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: Error) => void; progress?: (p: Progress) => void }
  >()
  const changeListeners = new Set<(change: DeviceChange) => void>()
  const runListeners = new Set<(record: RunRecord) => void>()
  const activityListeners = new Set<(activity: Activity) => void>()
  const downloadListeners = new Set<(progress: { done: number; total: number }) => void>()
  const syncListeners = new Set<(progress: SyncProgress | null) => void>()
  const answerListeners = new Set<(chatId: string, seq: number, event: AnswerEvent) => void>()
  /**
   * Queries under way, by id and params: the same one asked meanwhile shares their answer (Home
   * asks for today's queue three times as it opens). A change starts afresh, so a read after it
   * never gets an answer from before it.
   */
  const asking = new Map<string, Promise<{ value: unknown; tables: QueryReads }>>()

  /** Calls the device at `path`; `long`: a command that reports progress and can be cancelled. */
  function call(
    path: string[],
    args: unknown[],
    long?: { progress?: (p: Progress) => void; signal?: AbortSignal },
  ): Promise<unknown> {
    const id = ++calls
    send({ type: 'call', id, path, args, ...(long ? { long: true } : {}) })
    long?.signal?.addEventListener('abort', () => send({ type: 'abort', id }), { once: true })
    return new Promise((resolve, reject) =>
      pending.set(id, { resolve, reject, ...(long?.progress ? { progress: long.progress } : {}) }),
    )
  }

  // The worker's calls to the page: what needs the window.
  let filesRef: PageFiles | null = null
  const documents = documentService((hash) => filesRef!.get(hash))
  const pageServices: Record<string, Record<string, (...args: never[]) => unknown>> = {
    ui: options.ui as never,
    documents: { pages: (blobId: string) => documents.pages(blobId) },
  }

  let info: { resolve: (d: DeviceInfo) => void; reject: (e: Error) => void } | null = null
  const started = new Promise<DeviceInfo>((resolve, reject) => (info = { resolve, reject }))

  worker.addEventListener('message', (event: MessageEvent<FromWorker>) => {
    const message = event.data
    switch (message.type) {
      case 'startProgress':
        options.onProgress(message.progress)
        return
      case 'started':
        if (message.device) info!.resolve(message.device)
        else info!.reject(receiveError(message.error!))
        return
      case 'answer': {
        const waiting = pending.get(message.id)
        pending.delete(message.id)
        if (message.error) waiting?.reject(receiveError(message.error))
        else waiting?.resolve(message.value)
        return
      }
      case 'progress':
        pending.get(message.id)?.progress?.(message.progress)
        return
      case 'changed': {
        const change = {
          tables: new Set(message.tables),
          reset: message.reset,
        }
        asking.clear()
        for (const listener of changeListeners) listener(change)
        return
      }
      case 'event':
        if (message.topic === 'run') {
          for (const listener of runListeners) listener(message.payload as RunRecord)
        } else if (message.topic === 'sync') {
          for (const listener of syncListeners) listener(message.payload as SyncProgress | null)
        } else if (message.topic === 'answer') {
          const answer = message.payload as { chatId: string; seq: number; event: AnswerEvent }
          for (const listener of answerListeners) listener(answer.chatId, answer.seq, answer.event)
        } else if (message.topic === 'download') {
          for (const listener of downloadListeners) {
            listener(message.payload as { done: number; total: number })
          }
        } else {
          for (const listener of activityListeners) listener(message.payload as Activity)
        }
        return
      case 'pageCall': {
        const [service, method] = message.path as [string, string]
        Promise.resolve()
          .then(() => pageServices[service]![method]!(...(message.args as never[])))
          .then(
            (value) => !message.oneWay && send({ type: 'pageAnswer', id: message.id, value }),
            (error: unknown) =>
              !message.oneWay &&
              send({ type: 'pageAnswer', id: message.id, error: sendError(error) }),
          )
        return
      }
    }
  })
  worker.addEventListener('error', (event) => info?.reject(new Error(event.message)))

  const pageState = () => send({ type: 'pageState', canGoBack: options.ui.canGoBack() })
  options.onHistory(pageState)
  pageState()
  // In the background, the worker lets go of the rows its store keeps decoded (storage.md §2): a
  // phone reclaims a hidden tab's memory first, and they're read again once it's back.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') call(['releaseRows'], []).catch(console.error)
  })
  send({ type: 'start' })
  const { deviceId, library } = await started

  /** Each command's declared effects (`command.list`), read once, when a command first runs. */
  let effects: Promise<Map<string, readonly RunEffect[]>> | null = null
  const effectsOf = async (id: string): Promise<readonly RunEffect[]> => {
    effects ??= (
      call(['bus', 'query'], ['command.list', { meta: true }]) as Promise<{ value: unknown }>
    )
      .then(
        ({ value }) =>
          new Map((value as CommandListItem[]).map((item) => [item.id, item.effects ?? []])),
      )
      // Not read (the worker busy restarting): no notice this time, asked again next time.
      .catch((error: unknown) => {
        console.error(error)
        effects = null
        return new Map<string, readonly RunEffect[]>()
      })
    return (await effects).get(id) ?? []
  }

  const bus = {
    async execute(id: string, params?: unknown, execute: Record<string, unknown> = {}) {
      const { signal, onProgress, ...plain } = execute as {
        signal?: AbortSignal
        onProgress?: (p: Progress) => void
      }
      const long = signal || onProgress ? { signal, progress: onProgress } : undefined
      const result = await call(['bus', 'execute'], [id, params, plain], long as never)
      // An undo or redo, from anywhere on the page (a shortcut, the palette, a menu): said so.
      const declared = await effectsOf(id)
      if (declared.includes('undo') || declared.includes('redo')) {
        const { status, commandId, at } = result as {
          status: string
          commandId: string
          at?: number
        }
        noticeUndo({
          kind: declared.includes('undo') ? 'undo' : 'redo',
          status: status === 'old' || status === 'changed' ? status : 'done',
          commandId,
          ...(at === undefined ? {} : { at }),
        })
      }
      return result
    },
    async query(id: string, params?: unknown) {
      return ((await call(['bus', 'query'], [id, params])) as { value: unknown }).value
    },
    call: (...args: unknown[]) => call(['bus', 'call'], args),
    onRun(listener: (record: RunRecord) => void) {
      runListeners.add(listener)
      return () => runListeners.delete(listener)
    },
    onActivity(listener: (activity: Activity) => void) {
      activityListeners.add(listener)
      return () => activityListeners.delete(listener)
    },
  } as unknown as Bus

  const files: PageFiles = {
    put: (file) => call(['files', 'put'], [file]) as Promise<string>,
    get: (hash) => call(['files', 'get'], [hash]) as Promise<Blob | null>,
    blobs: { has: (hash) => call(['files', 'has'], [hash]) as Promise<boolean> },
    download: () => call(['files', 'download'], []) as Promise<void>,
    onDownload(listener) {
      downloadListeners.add(listener)
      return () => downloadListeners.delete(listener)
    },
    byName: (name) => call(['files', 'byName'], [name]) as Promise<Blob | null>,
  }
  filesRef = files
  const registry = Object.fromEntries(
    [
      'get',
      'list',
      'setProfile',
      'forAccount',
      'libraryFor',
      'attach',
      'switchTo',
      'detach',
      'remove',
      'create',
      'rename',
    ].map((method) => [method, (...args: unknown[]) => call(['registry', method], args)]),
  ) as unknown as PageRegistry

  return {
    bus,
    query(id, params) {
      const key = `${id}\u0000${JSON.stringify(params ?? null)}`
      let answer = asking.get(key)
      if (!answer) {
        answer = call(['bus', 'query'], [id, params]) as Promise<{
          value: unknown
          tables: QueryReads
        }>
        asking.set(key, answer)
        const done = () => {
          if (asking.get(key) === answer) asking.delete(key)
        }
        answer.then(done, done)
      }
      return answer
    },
    async previewCards(id, params) {
      const { cards } = (await call(['bus', 'preview'], [id, params])) as {
        cards: { added: number; removed: number }
      }
      return cards
    },
    onChange(listener) {
      changeListeners.add(listener)
      return () => changeListeners.delete(listener)
    },
    onAnswer(listener) {
      answerListeners.add(listener)
      return () => answerListeners.delete(listener)
    },
    onSyncProgress(listener) {
      syncListeners.add(listener)
      return () => syncListeners.delete(listener)
    },
    files,
    exports: { take: (blobId) => call(['exports', 'take'], [blobId]) as Promise<Blob | undefined> },
    libraryFiles: {
      pick: (file) => call(['libraryFiles', 'pick'], [file]) as Promise<string>,
      drop: (id) => call(['libraryFiles', 'drop'], [id]) as Promise<void>,
    },
    deviceId,
    library,
    registry,
    serverStatus: () => call(['serverStatus'], []) as Promise<ServerStatus>,
    meta: (key) => call(['meta'], [key]),
    setMeta: (key, value) => call(['setMeta'], [key, value]) as Promise<void>,
  }
}
