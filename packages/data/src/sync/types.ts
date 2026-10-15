import type { Actor, JsonValue, KeikoEvent, Store, StoredEvent } from '@keiko/core'

/**
 * A command run since the base that the server hasn't accepted yet, with everything a
 * deterministic replay needs (the bus's run record). Kept in order.
 */
export interface PendingCommand {
  runId: string
  commandId: string
  actor: Actor
  params: unknown
  hlc: string
  /** The device's wall-clock time of the run, which replays reuse. */
  at: number
  timeZone: string
  /** Ids the run took, by key. */
  ids: Readonly<Record<string, string>>
  events: readonly KeikoEvent[]
  undoOf?: string
  proposal?: { proposalId?: string; chatId?: string; requestId?: string }
  /**
   * The user chose "Mine" on a change to something deleted remotely: every later rebase restores
   * it before replaying the command, until it's pushed (a rejected push mustn't lose the choice).
   */
  restoreDeleted?: true
  /** What the command's prepare step returned (its network calls), which a replay reuses. */
  prepared?: JsonValue
}

/**
 * A pushed command run, without its events: what the server needs to re-execute it (sync.md §9)
 * and to audit it. Stored with the events, in the same step.
 */
export type PushedRun = Omit<PendingCommand, 'events'>

export type ReplayOutcome =
  { ok: true; events: KeikoEvent[] } | { ok: false; error: { code: string; message: string } }

/** Re-runs pending commands on a store's current state (the bus, bound to a scratch store). */
export interface Replayer {
  replay(command: PendingCommand): Promise<ReplayOutcome>
}

/** One page of a pull (sync.md §9). */
export interface PullResult {
  epoch: string
  /** The server's head. */
  head: number
  /**
   * Events after the requested `seq`, in order, at most a page (as stored: possibly older
   * versions); from the start of the stream when the epoch changed.
   */
  events: StoredEvent[]
  /** True when the requested epoch is gone: `events` start the current epoch's stream. */
  fromScratch: boolean
  /** More events follow: ask again after the last `seq` of this page. */
  more: boolean
}

export type PushResult =
  | { ok: true; head: number; events: KeikoEvent[] }
  | {
      ok: false
      head: number
      epoch: string
      reason: 'behind' | 'epoch' | 'invalid'
      /** For `invalid`: the event the server refused. */
      eventId?: string
      message?: string
    }

/** The server, as one user's device sees it. */
export interface SyncServer {
  pull(after: number, epoch: string | null): Promise<PullResult>
  /**
   * Fast-forward only: accepted when `basedOn` is still the head of `epoch`. An event id the
   * server already has is refused. When a reply is lost, the device's next pull brings its own
   * events back, and the engine counts them as pushed.
   */
  push(request: {
    epoch: string | null
    basedOn: number
    events: readonly KeikoEvent[]
    /** The runs that produced `events`, in order. */
    runs: readonly PushedRun[]
  }): Promise<PushResult>
  /**
   * Force push: starts a new epoch whose history is the `events` of all its parts, in order.
   * The server holds the parts aside and switches only when the `last` one arrives, if `replaces`
   * is still its epoch and head, so nothing pushed since this device last pulled is lost unseen.
   * A new upload drops the parts of an earlier one.
   */
  overwrite(request: {
    /** Chosen by the device for this force push; every part carries it. */
    uploadId: string
    /** 0, 1, 2… in order. */
    part: number
    last: boolean
    events: readonly StoredEvent[]
    /** The pending runs among the events, as a push sends them (with the last part). */
    runs: readonly PushedRun[]
    replaces: { epoch: string | null; head: number }
  }): Promise<OverwriteResult>
}

/** A sync server for many users, as devices reach it: each through its own user's view. */
export interface SyncServerHost {
  forUser(userId: string): SyncServer
}

/** A sync server tests can look inside (memory, or HTTP over Postgres). */
export interface TestSyncServer extends SyncServerHost {
  /** Appends events as another (newer) app would have pushed them, without validation. */
  appendUnchecked(userId: string, events: readonly StoredEvent[]): Promise<void>
  /** The server's projection of a user's stream, to compare devices against. */
  projection(userId: string): Promise<Store>
  head(userId: string): Promise<number>
  /** A pushed run as the server stored it. */
  run(userId: string, runId: string): Promise<PushedRun | undefined>
}

export type OverwriteResult =
  /** A part held aside, waiting for the next. */
  | { ok: true; done: false }
  /**
   * The new epoch started. Its events are the ones sent, in order, with `seq` 1…`head`: the
   * device numbers them itself rather than getting the whole history back.
   */
  | { ok: true; done: true; epoch: string; head: number }
  /**
   * `moved`: the server moved on (`epoch` and `head` are its current ones). `invalid`: it refuses
   * an event of the new history, by the same rules as a push.
   */
  | { ok: false; epoch: string; head: number; reason: 'moved' | 'invalid'; message?: string }

export type ConflictKind =
  /** Both sides set the same field to different values. */
  | 'field'
  /** Changed here, deleted remotely. Mine restores it with the change. */
  | 'remoteDeleted'
  /** Deleted here, changed remotely. */
  | 'localDeleted'
  /** The command no longer passes validation on the new state. */
  | 'invalid'
  /** Replayed on the new state, it would delete or untag more than it did (`extraEffects`). */
  | 'widened'
  /** Made before the server history was replaced (force push or restore). */
  | 'epoch'

export interface Conflict {
  /** The pending command's run id. */
  id: string
  commandId: string
  kind: ConflictKind
  entity: { kind: string; id: string } | null
  fields: { field: string; mine: JsonValue; theirs: JsonValue }[]
  /** Why it fails (`invalid`). */
  reason: string | null
  /** Who made the remote change. */
  theirs: { deviceId: string; actor: Actor; at: number } | null
  mine: { at: number }
  /** Later local commands "Theirs" may drop with it (they build on this one). */
  alsoDrops: string[]
  /** For `widened`: what the replay would also delete or untag. */
  extraEffects?: {
    entity: { kind: string; id: string }
    effect: 'deleted' | 'untagged'
    tag?: string
  }[]
  decision: 'mine' | 'theirs' | null
}

export type SyncPhase =
  'idle' | 'fetching' | 'rebasing' | 'conflicts' | 'awaitingReview' | 'pushing'
