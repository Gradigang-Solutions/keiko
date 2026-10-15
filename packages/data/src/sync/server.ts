import type { Store, StoredEvent, Transaction } from '@keiko/core'
import {
  createTestSyncServer,
  type StreamPoint,
  type StreamWrite,
  type SyncServiceOptions,
  type SyncStorage,
} from './service.ts'
import type { PushedRun, TestSyncServer } from './types.ts'

/** Events are plain JSON: a round-trip is a full copy (no shared references with the client). */
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

interface Stream {
  epoch: string
  /** The backup point the epoch was restored from (see `StreamWrite.origin`). */
  origin: StreamPoint | null
  /** As written: a server never rewrites history. */
  events: StoredEvent[]
  /** The command runs pushed with the events, by run id (for re-execution, sync.md §9). */
  runs: Map<string, PushedRun>
  /** A force push arriving in parts. */
  upload: { uploadId: string; parts: { events: StoredEvent[]; runs: PushedRun[] }[] } | null
  /** Server-side projection, used to validate pushed events. */
  projection: Store
}

/**
 * A transaction on `store` held open until `commit` or `rollback` (a write's appends are one
 * transaction, whatever it does between them).
 */
async function openTransaction(store: Store) {
  let decide!: (commit: boolean) => void
  const decided = new Promise<boolean>((resolve) => (decide = resolve))
  let opened!: (tx: Transaction) => void
  const ready = new Promise<Transaction>((resolve) => (opened = resolve))
  const done = store.transaction(async (tx) => {
    opened(tx)
    if (!(await decided)) throw new Error('Rolled back')
  })
  const tx = await Promise.race([ready, done.then(() => ready)])
  return {
    tx,
    async commit() {
      decide(true)
      await done
    },
    async rollback() {
      decide(false)
      await done.catch(() => undefined)
    },
  }
}

/**
 * Sync streams in memory, one per user, each with its projection in a store `openStore` makes
 * (a new one for each epoch).
 */
export function createMemorySyncStorage(openStore: () => Store): SyncStorage {
  const streams = new Map<string, Stream>()
  const queues = new Map<string, Promise<unknown>>()
  let epochs = 0
  const newEpoch = () => `epoch-${++epochs}`

  function stream(userId: string): Stream {
    let s = streams.get(userId)
    if (!s) {
      s = {
        epoch: newEpoch(),
        origin: null,
        events: [],
        runs: new Map(),
        upload: null,
        projection: openStore(),
      }
      streams.set(userId, s)
    }
    return s
  }

  /** One write at a time per user, as the Postgres store's lock does. */
  function serial<T>(userId: string, op: () => Promise<T>): Promise<T> {
    const next = (queues.get(userId) ?? Promise.resolve()).then(op)
    queues.set(
      userId,
      next.catch(() => undefined),
    )
    return next
  }

  return {
    async read(userId, fn) {
      const s = stream(userId)
      const head = s.events.length
      return fn({
        epoch: s.epoch,
        head,
        // `seq` n is at index n - 1.
        events: async (after, limit) => clone(s.events.slice(after, Math.min(after + limit, head))),
        run: async (runId) => {
          const run = s.runs.get(runId)
          return run && clone(run)
        },
      })
    },
    write(userId, fn) {
      return serial(userId, async () => {
        const live = stream(userId)
        // Changes go to a draft, which replaces the stream only when the write succeeds.
        let draft: Stream = {
          ...live,
          events: [...live.events],
          runs: new Map(live.runs),
          upload: live.upload && { ...live.upload, parts: [...live.upload.parts] },
        }
        // Assigned by the write's methods (an assertion: TypeScript would narrow it to null).
        let open = null as Awaited<ReturnType<typeof openTransaction>> | null
        const write: StreamWrite = {
          get epoch() {
            return draft.epoch
          },
          get head() {
            return draft.events.length
          },
          get origin() {
            return draft.origin
          },
          async hasRun(runId) {
            return draft.runs.has(runId)
          },
          async append(event) {
            open ??= await openTransaction(draft.projection)
            await open.tx.append(clone(event))
            draft.events.push(clone(event))
          },
          async appendUnchecked(event) {
            draft.events.push(clone(event))
          },
          async addRuns(runs) {
            for (const run of runs) draft.runs.set(run.runId, clone(run))
          },
          async replace(_note, origin) {
            await open?.rollback()
            open = null
            draft = {
              epoch: newEpoch(),
              origin: origin ?? null,
              events: [],
              runs: new Map(),
              upload: draft.upload,
              projection: openStore(),
            }
            return draft.epoch
          },
          async upload() {
            const upload = draft.upload
            return upload && { uploadId: upload.uploadId, next: upload.parts.length }
          },
          async addPart(uploadId, part, events, runs) {
            if (part === 0 || !draft.upload) draft.upload = { uploadId, parts: [] }
            draft.upload.parts.push({ events: clone([...events]), runs: clone([...runs]) })
          },
          async takeUpload() {
            const parts = draft.upload?.parts ?? []
            draft.upload = null
            return {
              events: parts.flatMap((part) => part.events),
              runs: parts.flatMap((part) => part.runs),
            }
          },
          async dropUpload() {
            draft.upload = null
          },
        }
        try {
          const result = await fn(write)
          await open?.commit()
          streams.set(userId, draft)
          return result
        } catch (error) {
          await open?.rollback()
          throw error
        }
      })
    },
    async projection(userId) {
      return stream(userId).projection
    },
  }
}

/**
 * In-memory stand-in for the sync server: the server's rules (`createSyncService`) over memory
 * storage, with hooks for tests.
 */
export type MemorySyncServerOptions = SyncServiceOptions

export function createMemorySyncServer(
  openStore: () => Store,
  options: MemorySyncServerOptions = {},
): TestSyncServer {
  return createTestSyncServer(createMemorySyncStorage(openStore), options)
}

export type MemorySyncServer = TestSyncServer
