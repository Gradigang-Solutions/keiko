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
}

/** How far ahead of the server's clock an event's time may be (device clocks drift). */
const MAX_AHEAD_MS = 24 * 60 * 60 * 1000

export function createMemorySyncServer(serverOptions: MemorySyncServerOptions = {}) {
  const streams = new Map<string, Stream>()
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

  /** Why the server refuses an event before projecting it, if it does. */
  function refusal(event: KeikoEvent, s: Stream): string | null {
    if (s.ids.has(event.id)) return `Event ${event.id} is already stored`
    if (parseHlc(event.meta.hlc).ms - now() > MAX_AHEAD_MS) {
      return 'Its time is more than a day ahead of the server: check the device clock'
    }
    return serverOptions.refuse?.(event) ?? null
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
        const events = fromScratch ? s.events : s.events.filter((event) => (event.seq ?? 0) > after)
        return { epoch: s.epoch, head: s.events.length, events: clone(events), fromScratch }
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
        let current: KeikoEvent | null = null
        try {
          await s.projection.transaction(async (tx) => {
            for (const event of accepted) {
              current = event
              const refused = refusal(event, s)
              if (refused) throw new Error(refused)
              await tx.append(event)
            }
          })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          const eventId = (current as KeikoEvent | null)?.id
          return {
            ok: false,
            head,
            epoch: s.epoch,
            reason: 'invalid',
            message,
            ...(eventId ? { eventId } : {}),
          }
        }
        store(s, accepted)
        for (const run of runs) s.runs.set(run.runId, clone(run))
        return { ok: true, head: s.events.length, events: clone(accepted) }
      },
      async overwrite(events, replaces): Promise<OverwriteResult> {
        const current = stream(userId)
        const epoch = replaces.epoch ?? current.epoch // never synced: only an empty server matches
        if (epoch !== current.epoch || replaces.head !== current.events.length) {
          // Someone pushed since this device last pulled: replacing would lose it unseen.
          return { ok: false, epoch: current.epoch, head: current.events.length }
        }
        const s = emptyStream()
        const accepted = sequence(s, events, 0)
        await s.projection.transaction(async (tx) => {
          for (const event of accepted) await tx.append(event)
        })
        store(s, accepted)
        streams.set(userId, s)
        return { ok: true, epoch: s.epoch, head: accepted.length, events: clone(accepted) }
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
