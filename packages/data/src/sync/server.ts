import type { KeikoEvent, Store, StoredEvent } from '@keiko/core'
import { createMemoryStore } from '../memory/memoryStore.ts'
import type { PullResult, PushResult, SyncServer } from './types.ts'

/** Events are plain JSON: a round-trip is a full copy (no shared references with the client). */
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

interface Stream {
  epoch: string
  /** As written: a server never rewrites history. */
  events: StoredEvent[]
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
}

export function createMemorySyncServer(serverOptions: MemorySyncServerOptions = {}) {
  const streams = new Map<string, Stream>()
  let epochs = 0
  const newEpoch = () => `epoch-${++epochs}`

  function stream(userId: string): Stream {
    let s = streams.get(userId)
    if (!s)
      streams.set(userId, (s = { epoch: newEpoch(), events: [], projection: createMemoryStore() }))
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
      async push({ epoch, basedOn, events }): Promise<PushResult> {
        const s = stream(userId)
        const head = s.events.length
        if (epoch !== null && epoch !== s.epoch)
          return { ok: false, head, epoch: s.epoch, reason: 'epoch' }
        if (basedOn !== head) return { ok: false, head, epoch: s.epoch, reason: 'behind' }
        const accepted = sequence(s, events, head)
        let current: KeikoEvent | null = null
        try {
          await s.projection.transaction(async (tx) => {
            for (const event of accepted) {
              current = event
              const refusal = serverOptions.refuse?.(event)
              if (refusal) throw new Error(refusal)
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
        s.events.push(...accepted)
        return { ok: true, head: s.events.length, events: clone(accepted) }
      },
      async overwrite(events) {
        const s = stream(userId)
        s.epoch = newEpoch()
        s.events = []
        s.projection = createMemoryStore()
        const accepted = sequence(s, events, 0)
        await s.projection.transaction(async (tx) => {
          for (const event of accepted) await tx.append(event)
        })
        s.events = accepted
        return { epoch: s.epoch, head: accepted.length, events: clone(accepted) }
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
      s.events.push(...sequence(s, events, s.events.length))
    },
    /** The server's projection of a user's stream, for tests to compare devices against. */
    projection: (userId: string) => stream(userId).projection,
    head: (userId: string) => stream(userId).events.length,
  }
}

export type MemorySyncServer = ReturnType<typeof createMemorySyncServer>
