import type { Actor, JsonValue, KeikoEvent, StoredEvent } from '@keiko/core'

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

export interface PullResult {
  epoch: string
  head: number
  /** Events after the requested base (as stored: possibly older versions); the whole stream when the epoch changed. */
  events: StoredEvent[]
  /** True when `events` is the whole stream of a new epoch. */
  fromScratch: boolean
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
   * Force push: starts a new epoch whose history is `events`. Refused unless `replaces` is still
   * the server's epoch and head, so nothing pushed since this device last pulled is lost unseen.
   */
  overwrite(request: {
    events: readonly StoredEvent[]
    /** The pending runs among `events`, as a push sends them. */
    runs: readonly PushedRun[]
    replaces: { epoch: string | null; head: number }
  }): Promise<OverwriteResult>
}

export type OverwriteResult =
  | { ok: true; epoch: string; head: number; events: StoredEvent[] }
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
