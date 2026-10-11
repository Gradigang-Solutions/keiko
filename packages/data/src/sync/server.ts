import { parseHlc, type KeikoEvent, type Store, type StoredEvent } from '@keiko/core'
import { createMemoryStore } from '../memory/memoryStore.ts'
import type { OverwriteResult, PullResult, PushedRun, PushResult, SyncServer } from './types.ts'

/** Events are plain JSON: a round-trip is a full copy (no shared references with the client). */
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

interface Stream {
  epoch: string
  /** As written: a server never rewrites history. */
  events: StoredEvent[]
  /** Every stored event id, to refuse an event stored already. */
  ids: Set<string>
  /** The command runs pushed with the events, by run id (for re-execution, sync.md §9). */
  runs: Map<string, PushedRun>
  /** Server-side projection, used to validate pushed events. */
  projection: Store
}

/**
 * In-memory stand-in for the sync server: one linear stream per user, server-assigned `seq`,
 * epochs, and fast-forward-only pushes validated against the server projection (sync.md §9).
 */
export interface MemorySyncServerOptions {
  /**
   * Extra server-side checks (sync.md §9): a message refuses the event. Stands in for rules a
   * real server enforces beyond what the device checks.
   */
  refuse?: (event: KeikoEvent) => string | null
  /** The server's clock, for refusing events timed too far in the future. Defaults to `Date.now`. */
  now?: () => number
  /** Events per pull page. Defaults to 1000. */
  pageSize?: number
}

/** How far ahead of the server's clock an event's time may be (device clocks drift). */
const MAX_AHEAD_MS = 24 * 60 * 60 * 1000

export function createMemorySyncServer(serverOptions: MemorySyncServerOptions = {}) {
  const streams = new Map<string, Stream>()
  const pageSize = serverOptions.pageSize ?? 1000
  /** A force push arriving in parts, per user (`overwrite`). */
  const uploads = new Map<
    string,
    { uploadId: string; next: number; events: StoredEvent[]; runs: PushedRun[] }
  >()
  let epochs = 0
  const newEpoch = () => `epoch-${++epochs}`
  const now = serverOptions.now ?? (() => Date.now())

  const emptyStream = (): Stream => ({
    epoch: newEpoch(),
    events: [],
    ids: new Set(),
    runs: new Map(),
    projection: createMemoryStore(),
  })

  function store(s: Stream, events: readonly StoredEvent[]) {
    for (const event of events) {
      s.ids.add(event.id)
      s.events.push(event)
    }
  }

  /** Why the server refuses an event before projecting it, if it does (`batch`: ids sent with it). */
  function refusal(event: StoredEvent, s: Stream, batch: Set<string>): string | null {
    if (s.ids.has(event.id) || batch.has(event.id)) return `Event ${event.id} is already stored`
    batch.add(event.id)
    if (parseHlc(event.meta.hlc).ms - now() > MAX_AHEAD_MS) {
      return 'Its time is more than a day ahead of the server: check the device clock'
    }
    return serverOptions.refuse?.(event as KeikoEvent) ?? null
  }

  /**
   * Projects `events` onto the stream's projection, all or nothing; or why it refuses them, and
   * the event it refused.
   */
  async function validate(
    s: Stream,
    events: readonly StoredEvent[],
  ): Promise<{ message: string; eventId?: string } | null> {
    const batch = new Set<string>()
    let current: StoredEvent | null = null
    try {
      await s.projection.transaction(async (tx) => {
        for (const event of events) {
          current = event
          const refused = refusal(event, s, batch)
          if (refused) throw new Error(refused)
          await tx.append(event)
        }
      })
      return null
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const eventId = (current as StoredEvent | null)?.id
      return { message, ...(eventId ? { eventId } : {}) }
    }
  }

  function stream(userId: string): Stream {
    let s = streams.get(userId)
    if (!s) streams.set(userId, (s = emptyStream()))
    return s
  }

  function sequence<E extends StoredEvent>(s: Stream, events: readonly E[], from: number): E[] {
    return events.map((event, i) => ({ ...event, seq: from + i + 1, epoch: s.epoch }))
  }

  function forUser(userId: string): SyncServer {
    return {
      async pull(after, epoch): Promise<PullResult> {
        const s = stream(userId)
        const fromScratch = epoch !== null && epoch !== s.epoch
        // `seq` n is at index n - 1.
        const from = fromScratch ? 0 : after
        const events = s.events.slice(from, from + pageSize)
        const head = s.events.length
        return {
          epoch: s.epoch,
          head,
          events: clone(events),
          fromScratch,
          more: from + events.length < head,
        }
      },
      async push({ epoch, basedOn, events, runs }): Promise<PushResult> {
        const s = stream(userId)
        const head = s.events.length
        if (epoch !== null && epoch !== s.epoch)
          return { ok: false, head, epoch: s.epoch, reason: 'epoch' }
        if (basedOn !== head) return { ok: false, head, epoch: s.epoch, reason: 'behind' }
        // A run is stored once, like an event: a run id already there refuses the batch.
        const repeated = runs.find((run) => s.runs.has(run.runId))
        if (repeated) {
          const eventId = events.find((e) => e.meta.commandRunId === repeated.runId)?.id
          return {
            ok: false,
            head,
            epoch: s.epoch,
            reason: 'invalid',
            message: `Run ${repeated.runId} is already stored`,
            ...(eventId ? { eventId } : {}),
          }
        }
        const accepted = sequence(s, events, head)
        const refused = await validate(s, accepted)
        if (refused) return { ok: false, head, epoch: s.epoch, reason: 'invalid', ...refused }
        store(s, accepted)
        for (const run of runs) s.runs.set(run.runId, clone(run))
        return { ok: true, head: s.events.length, events: clone(accepted) }
      },
      async overwrite({ uploadId, part, last, events: partEvents, runs: partRuns, replaces }) {
        const current = stream(userId)
        const epoch = replaces.epoch ?? current.epoch // never synced: only an empty server matches
        const moved = { ok: false as const, epoch: current.epoch, head: current.events.length }
        if (epoch !== current.epoch || replaces.head !== current.events.length) {
          // Someone pushed since this device last pulled: replacing would lose it unseen.
          uploads.delete(userId)
          return { ...moved, reason: 'moved' }
        }
        // Parts are held aside until the last one; a new upload drops an abandoned one.
        if (part === 0) uploads.set(userId, { uploadId, next: 0, events: [], runs: [] })
        const upload = uploads.get(userId)
        if (!upload || upload.uploadId !== uploadId || upload.next !== part) {
          return {
            ...moved,
            reason: 'invalid',
            message: `Part ${part} of ${uploadId} is out of order`,
          }
        }
        upload.events.push(...clone(partEvents))
        upload.runs.push(...clone(partRuns))
        upload.next++
        if (!last) return { ok: true, done: false } satisfies OverwriteResult
        uploads.delete(userId)
        const { events, runs } = upload
        // The new history is checked like a push (sync.md §9), runs included.
        const s = emptyStream()
        const runIds = new Set<string>()
        const repeated = runs.find((run) => runIds.size === runIds.add(run.runId).size)
        if (repeated) {
          return { ...moved, reason: 'invalid', message: `Run ${repeated.runId} is sent twice` }
        }
        const accepted = sequence(s, events, 0)
        const refused = await validate(s, accepted)
        if (refused) return { ...moved, reason: 'invalid', message: refused.message }
        store(s, accepted)
        for (const run of runs) s.runs.set(run.runId, clone(run))
        streams.set(userId, s)
        return {
          ok: true,
          done: true,
          epoch: s.epoch,
          head: accepted.length,
          events: clone(accepted),
        } satisfies OverwriteResult
      },
    }
  }

  return {
    forUser,
    /**
     * Test-only: appends events as another (newer) app would have pushed them, without the
     * server's validation, to simulate history this app can't read.
     */
    appendUnchecked(userId: string, events: readonly StoredEvent[]) {
      const s = stream(userId)
      store(s, sequence(s, events, s.events.length))
    },
    /** The server's projection of a user's stream, for tests to compare devices against. */
    projection: (userId: string) => stream(userId).projection,
    head: (userId: string) => stream(userId).events.length,
    /** A pushed run as the server stored it. */
    run: (userId: string, runId: string) => stream(userId).runs.get(runId),
  }
}

export type MemorySyncServer = ReturnType<typeof createMemorySyncServer>
