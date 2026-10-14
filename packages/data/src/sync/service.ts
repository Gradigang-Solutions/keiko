import { filesOf, parseHlc, type KeikoEvent, type Store, type StoredEvent } from '@keiko/core'
import type {
  OverwriteResult,
  PullResult,
  PushedRun,
  PushResult,
  SyncServer,
  TestSyncServer,
} from './types.ts'

/** One user's stream, read at one point in time. */
export interface StreamSnapshot {
  epoch: string
  head: number
  /** The events with `seq` after `after`, in order, at most `limit` (and none past `head`). */
  events(after: number, limit: number): Promise<StoredEvent[]>
  /** A pushed run as stored. */
  run(runId: string): Promise<PushedRun | undefined>
}

/**
 * One user's stream inside a write: no other write of that user runs meanwhile, and the write
 * stores all of its changes or, when it throws, none.
 */
/** A place in a stream's history: an epoch, and a head in it (where a backup points). */
export interface StreamPoint {
  epoch: string
  head: number
}

export interface StreamWrite {
  readonly epoch: string
  readonly head: number
  /**
   * The backup point the current epoch was restored from: its history up to `origin.head` is
   * that point's, under a new epoch id. Null for an epoch a push or force push started.
   */
  readonly origin: StreamPoint | null
  hasRun(runId: string): Promise<boolean>
  /**
   * Projects an event (its `seq` is the next one) and appends it. Throws when the projection
   * refuses it (invalid, stored already).
   */
  append(event: StoredEvent): Promise<void>
  /** Appends an event without projecting it. Test-only: history a newer app wrote. */
  appendUnchecked(event: StoredEvent): Promise<void>
  addRuns(runs: readonly PushedRun[]): Promise<void>
  /**
   * Starts a new, empty epoch, with an empty projection, and returns its id. The replaced
   * epoch's events are kept aside, restorable (server.md §7.1), with `note`: what replaced them,
   * unless a backup holds that place already (`isAt`). `origin`: the backup point the new epoch
   * restores.
   */
  replace(note: ReplaceNote, origin?: StreamPoint): Promise<string>
  /** The force push being uploaded, if one is: its id and the next part it expects. */
  upload(): Promise<{ uploadId: string; next: number } | null>
  /** Holds a part aside; part 0 starts the upload, dropping any other. */
  addPart(
    uploadId: string,
    part: number,
    events: readonly StoredEvent[],
    runs: readonly PushedRun[],
  ): Promise<void>
  /** Every part's events and runs, in order; the upload is dropped. */
  takeUpload(): Promise<{ events: StoredEvent[]; runs: PushedRun[] }>
  dropUpload(): Promise<void>
}

/** Where a sync server keeps its streams: one per user (the memory, Postgres). */
export interface SyncStorage {
  /** Reads a user's stream, starting an empty one (a new epoch) for a new user. */
  read<T>(userId: string, fn: (stream: StreamSnapshot) => Promise<T>): Promise<T>
  /** Changes a user's stream, all or nothing (see `StreamWrite`). */
  write<T>(userId: string, fn: (stream: StreamWrite) => Promise<T>): Promise<T>
  /** The projection of a user's stream. */
  projection(userId: string): Promise<Store>
}

export interface SyncServiceOptions {
  /**
   * Extra server-side checks (sync.md §9): a message refuses the event. Stands in for rules a
   * real server enforces beyond what the device checks.
   */
  refuse?: (event: KeikoEvent) => string | null
  /** The server's clock, for refusing events timed too far in the future. Defaults to `Date.now`. */
  now?: () => number
  /** Events per pull page. Defaults to 1000. */
  pageSize?: number
  /**
   * The user's stored files (server.md §5): of `blobIds`, those not uploaded. Events referencing
   * one are refused. Without it, files aren't checked (the memory server).
   */
  files?: { missing(userId: string, blobIds: readonly string[]): Promise<string[]> }
}

/** How far ahead of the server's clock an event's time may be (device clocks drift). */
const MAX_AHEAD_MS = 24 * 60 * 60 * 1000

/**
 * Whether a stream is at `point`: there, or still at the end of what it restored from there (a
 * restore copies a backup's history under a new epoch id: the same place in history).
 */
export function isAt(
  stream: { epoch: string; head: number; origin: StreamPoint | null },
  point: StreamPoint,
): boolean {
  if (stream.head !== point.head) return false
  return (
    stream.epoch === point.epoch ||
    (stream.origin?.epoch === point.epoch && stream.origin.head === point.head)
  )
}

/**
 * What replaced a history (a backup of it says so): a restore of the backup made at `backupAt`
 * (ms), or a force push from a device (its name, when the server knows it).
 */
export type ReplaceNote =
  { kind: 'restore'; backupAt: number } | { kind: 'overwrite'; device: string | null }

/** Thrown inside a write so the storage drops it, carrying the answer to give. */
class Refused<R> extends Error {
  readonly answer: R
  constructor(answer: R) {
    super('refused')
    this.answer = answer
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

const notUploaded = (blobId: string) =>
  `File ${blobId} hasn't been uploaded: upload it, then sync again`

/** The answer a write gave, refused ones included. */
async function outcome<R>(write: Promise<R>): Promise<R> {
  try {
    return await write
  } catch (error) {
    if (error instanceof Refused) return error.answer as R
    throw error
  }
}

/**
 * The sync server's rules (sync.md §9), over any storage: one linear stream per user,
 * server-assigned `seq`, epochs, and fast-forward-only pushes validated against the server's
 * projection. The memory server and the HTTP server both run them.
 */
export function createSyncService(storage: SyncStorage, options: SyncServiceOptions = {}) {
  const pageSize = options.pageSize ?? 1000
  const now = options.now ?? (() => Date.now())

  /** Why the server refuses an event before projecting it, if it does. */
  function refusal(event: StoredEvent): string | null {
    if (parseHlc(event.meta.hlc).ms - now() > MAX_AHEAD_MS) {
      return 'Its time is more than a day ahead of the server: check the device clock'
    }
    return options.refuse?.(event as KeikoEvent) ?? null
  }

  /**
   * Checks and appends `events` in order; on the first one refused, throws `Refused` with
   * `refuse(message, eventId)`, so the write stores nothing.
   */
  async function appendAll<R>(
    stream: StreamWrite,
    events: readonly StoredEvent[],
    refuse: (message: string, eventId: string) => R,
  ) {
    for (const event of events) {
      try {
        const refused = refusal(event)
        if (refused) throw new Error(refused)
        await stream.append(event)
      } catch (error) {
        throw new Refused(refuse(messageOf(error), event.id))
      }
    }
  }

  /** The first event referencing a file the user hasn't uploaded, and that file. */
  async function missingFile(userId: string, events: readonly StoredEvent[]) {
    if (!options.files) return null
    const referenced = events.flatMap((event) =>
      filesOf(event).map((blobId) => ({ blobId, eventId: event.id })),
    )
    if (referenced.length === 0) return null
    const missing = new Set(
      await options.files.missing(userId, [...new Set(referenced.map((r) => r.blobId))]),
    )
    return referenced.find((r) => missing.has(r.blobId)) ?? null
  }

  /** The sync API for one user; `context.device` names the device asking (a force push's label). */
  function forUser(userId: string, context: { device?: string | null } = {}): SyncServer {
    return {
      pull(after, epoch): Promise<PullResult> {
        return storage.read(userId, async (s) => {
          const fromScratch = epoch !== null && epoch !== s.epoch
          const from = fromScratch ? 0 : after
          const events = await s.events(from, pageSize)
          return {
            epoch: s.epoch,
            head: s.head,
            events,
            fromScratch,
            more: from + events.length < s.head,
          }
        })
      },
      push({ epoch, basedOn, events, runs }): Promise<PushResult> {
        return outcome(
          storage.write(userId, async (s): Promise<PushResult> => {
            const { head } = s
            const no = { ok: false as const, head, epoch: s.epoch }
            if (epoch !== null && epoch !== s.epoch) return { ...no, reason: 'epoch' }
            if (basedOn !== head) return { ...no, reason: 'behind' }
            // A run is stored once, like an event: a run id sent twice or already there refuses
            // the batch.
            const sent = new Set<string>()
            for (const run of runs) {
              const twice = sent.size === sent.add(run.runId).size
              if (!twice && !(await s.hasRun(run.runId))) continue
              const eventId = events.find((e) => e.meta.commandRunId === run.runId)?.id
              return {
                ...no,
                reason: 'invalid',
                message: `Run ${run.runId} is ${twice ? 'sent twice' : 'already stored'}`,
                ...(eventId ? { eventId } : {}),
              }
            }
            const unfiled = await missingFile(userId, events)
            if (unfiled) {
              return {
                ...no,
                reason: 'invalid',
                message: notUploaded(unfiled.blobId),
                eventId: unfiled.eventId,
              }
            }
            const accepted = sequence(s.epoch, events, head)
            await appendAll(s, accepted, (message, eventId) => ({
              ...no,
              reason: 'invalid' as const,
              message,
              eventId,
            }))
            await s.addRuns(runs)
            return { ok: true, head: s.head, events: accepted }
          }),
        )
      },
      overwrite({ uploadId, part, last, events: partEvents, runs: partRuns, replaces }) {
        return outcome(
          storage.write(userId, async (s): Promise<OverwriteResult> => {
            const moved = { ok: false as const, epoch: s.epoch, head: s.head }
            // Never synced: only an empty server matches.
            const epoch = replaces.epoch ?? s.epoch
            if (epoch !== s.epoch || replaces.head !== s.head) {
              // Someone pushed since this device last pulled: replacing would lose it unseen.
              await s.dropUpload()
              return { ...moved, reason: 'moved' }
            }
            // Parts are held aside until the last one; a new upload drops an abandoned one.
            const upload = part === 0 ? { uploadId, next: 0 } : await s.upload()
            if (!upload || upload.uploadId !== uploadId || upload.next !== part) {
              return {
                ...moved,
                reason: 'invalid',
                message: `Part ${part} of ${uploadId} is out of order`,
              }
            }
            await s.addPart(uploadId, part, partEvents, partRuns)
            if (!last) return { ok: true, done: false }
            const { events, runs } = await s.takeUpload()
            // The new history is checked like a push (sync.md §9), runs included.
            const runIds = new Set<string>()
            const repeated = runs.find((run) => runIds.size === runIds.add(run.runId).size)
            if (repeated) {
              throw new Refused({
                ...moved,
                reason: 'invalid',
                message: `Run ${repeated.runId} is sent twice`,
              } satisfies OverwriteResult)
            }
            const unfiled = await missingFile(userId, events)
            if (unfiled) {
              throw new Refused({
                ...moved,
                reason: 'invalid',
                message: notUploaded(unfiled.blobId),
              } satisfies OverwriteResult)
            }
            const newEpoch = await s.replace({ kind: 'overwrite', device: context.device ?? null })
            await appendAll(s, sequence(newEpoch, events, 0), (message) => ({
              ...moved,
              reason: 'invalid' as const,
              message,
            }))
            await s.addRuns(runs)
            return { ok: true, done: true, epoch: newEpoch, head: s.head }
          }),
        )
      },
    }
  }

  return {
    forUser,
    /**
     * Starts a new epoch whose history is a backup's `events` (server.md §7.1), as a force push
     * the server makes itself; the replaced epoch stays restorable. Devices see the epoch change.
     * When the stream is at the backup's very point, there's nothing to restore: nothing changes
     * (`restored` false).
     */
    restore(
      userId: string,
      backup: { epoch: string; head: number; at: number; events: readonly StoredEvent[] },
    ) {
      return storage.write(userId, async (s) => {
        if (isAt(s, backup)) return { epoch: s.epoch, head: s.head, restored: false }
        const epoch = await s.replace(
          { kind: 'restore', backupAt: backup.at },
          { epoch: backup.epoch, head: backup.head },
        )
        await appendAll(s, sequence(epoch, backup.events, 0), (message, eventId) => {
          throw new Error(`The backup's event ${eventId} no longer applies: ${message}`)
        })
        return { epoch, head: s.head, restored: true }
      })
    },
    /** Where the user's stream is, and the server's time (for the device's clock checks). */
    status(userId: string) {
      return storage.read(userId, async (s) => ({ epoch: s.epoch, head: s.head, time: now() }))
    },
  }
}

function sequence<E extends StoredEvent>(epoch: string, events: readonly E[], head: number): E[] {
  return events.map((event, i) => ({ ...event, seq: head + i + 1, epoch }))
}

/**
 * A sync server for tests over `storage`: devices reach it through `forUser` (directly, or over
 * HTTP when `forUser` is replaced), and tests look inside it.
 */
export function createTestSyncServer(
  storage: SyncStorage,
  options: SyncServiceOptions = {},
): TestSyncServer {
  const service = createSyncService(storage, options)
  return {
    forUser: service.forUser,
    appendUnchecked(userId, events) {
      return storage.write(userId, async (s) => {
        for (const event of sequence(s.epoch, events, s.head)) await s.appendUnchecked(event)
      })
    },
    projection: (userId) => storage.projection(userId),
    head: (userId) => storage.read(userId, async (s) => s.head),
    run: (userId, runId) => storage.read(userId, (s) => s.run(runId)),
  }
}
