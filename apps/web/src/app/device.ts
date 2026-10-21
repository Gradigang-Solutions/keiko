import type {
  Activity,
  AnswerEvent,
  Bus,
  CommandId,
  CommandListItem,
  CommandMap,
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

export type QueryReads = ReadSource[]

export interface DeviceChange {
  tables: ReadonlySet<ReadSource>
  reset: boolean
}

export interface PageFiles {
  put(file: Blob): Promise<string>
  get(hash: string): Promise<Blob | null>
  blobs: { has(hash: string): Promise<boolean> }
  download(): Promise<void>
  onDownload(listener: (progress: { done: number; total: number }) => void): () => void
  byName(name: string): Promise<Blob | null>
}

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

export interface WebDevice {
  bus: Bus
  /** What a run would return, and the cards it would add and remove, changing nothing. */
  preview<K extends CommandId>(
    id: K,
    params: CommandMap[K]['params'],
  ): Promise<{ result: CommandMap[K]['result']; cards: { added: number; removed: number } }>
  query(id: string, params: unknown): Promise<{ value: unknown; tables: QueryReads }>
  onChange(listener: (change: DeviceChange) => void): () => void
  onAnswer(listener: (chatId: string, seq: number, event: AnswerEvent) => void): () => void
  onSyncProgress(listener: (progress: SyncProgress | null) => void): () => void
  files: PageFiles
  exports: { take(blobId: string): Promise<Blob | undefined> }
  libraryFiles: { pick(file: Blob): Promise<string>; drop(id: string): Promise<void> }
  deviceId: string
  library: Library
  registry: PageRegistry
  serverStatus(): Promise<ServerStatus>
  meta(key: string): Promise<unknown>
  setMeta(key: string, value: unknown): Promise<void>
}

export async function startDevice(options: {
  ui: Omit<UiService, 'canGoBack'> & { canGoBack(): boolean }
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
  // The same query asked meanwhile shares the answer (Home asks for today's queue three times); a
  // change clears this so a read after it never gets an answer from before it.
  const asking = new Map<string, Promise<{ value: unknown; tables: QueryReads }>>()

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
  // A phone reclaims a hidden tab's memory first: the worker drops its decoded rows.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') call(['releaseRows'], []).catch(console.error)
  })
  send({ type: 'start' })
  const { deviceId, library } = await started

  let effects: Promise<Map<string, readonly RunEffect[]>> | null = null
  const effectsOf = async (id: string): Promise<readonly RunEffect[]> => {
    effects ??= (
      call(['bus', 'query'], ['command.list', { meta: true }]) as Promise<{ value: unknown }>
    )
      .then(
        ({ value }) =>
          new Map((value as CommandListItem[]).map((item) => [item.id, item.effects ?? []])),
      )
      // Not read (the worker busy restarting): asked again next time.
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
    async preview(id, params) {
      return (await call(['bus', 'preview'], [id, params])) as never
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
