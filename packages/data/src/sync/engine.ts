import type { IdGenerator, KeikoEvent, Store, TableName } from '@keiko/core'
import { createMemoryStore } from '../memory/memoryStore.ts'
import { detectConflicts, entitiesOf, epochConflicts } from './conflicts.ts'
import { summarizeIncoming, type IncomingSummary } from './summary.ts'
import type {
  Conflict,
  PendingCommand,
  PullResult,
  Replayer,
  SyncPhase,
  SyncServer,
} from './types.ts'

export class SyncError extends Error {
  override name = 'SyncError'
}

/** The part of a bus run record the engine needs. */
export interface RunRecordLike extends PendingCommand {
  status: 'ok' | 'rejected' | 'failed'
  target: 'synced' | 'local' | 'none'
}

export interface SyncEngineOptions {
  /** The synced store this device works on. */
  store: Store
  server: SyncServer
  /** A replayer (the bus) bound to a scratch store, for rebasing. */
  replayerFor(scratch: Store): Replayer
  /** The bus's sync lock (blocks data changes and `review.start`). */
  lock: { lock(): void; unlock(): void }
  /** Merges remote timestamps into this device's clock. */
  clock: { receive(hlc: string): void }
  autoRebase(): Promise<boolean>
  isReviewing(): Promise<boolean>
  /** After a rebase rewrote local history (e.g. to clear undo). */
  onRebased?(): void
  now(): number
  ids: IdGenerator
}

export interface SyncResult {
  status: 'synced' | 'conflicts' | 'awaitingReview'
  incoming: number
  reapplied: number
}

export interface SyncStatus {
  state: SyncPhase
  epoch: string | null
  base: number
  head: number | null
  pending: number
  lastSyncedAt: number | null
}

const MAX_ATTEMPTS = 5

interface Restorable {
  table: TableName
  event: string
  field: string
  /** The row's parent, which must still exist for a restore to make sense. */
  parent?: { key: string; table: TableName; name: string }
}

/** Restore event per entity kind, for "Mine" on a change to something deleted remotely. */
const restorable: Record<string, Restorable> = {
  card: {
    table: 'cards',
    event: 'CardRestored',
    field: 'card',
    parent: { key: 'deckId', table: 'decks', name: 'deck' },
  },
  deck: {
    table: 'decks',
    event: 'DeckRestored',
    field: 'deck',
    parent: { key: 'parentId', table: 'decks', name: 'parent deck' },
  },
  topic: { table: 'topics', event: 'TopicRestored', field: 'topic' },
  material: {
    table: 'materials',
    event: 'MaterialRestored',
    field: 'material',
    parent: { key: 'topicId', table: 'topics', name: 'topic' },
  },
  highlight: {
    table: 'highlights',
    event: 'HighlightRestored',
    field: 'highlight',
    parent: { key: 'materialId', table: 'materials', name: 'document' },
  },
}

/**
 * Offline-first sync by rebase (docs/architecture/sync.md): fetch remote events, replay pending
 * commands on top with their original inputs, resolve conflicts, push fast-forward only.
 */
export function createSyncEngine(options: SyncEngineOptions) {
  const { store, server } = options
  const state = {
    epoch: null as string | null,
    base: 0,
    head: null as number | null,
    serverLog: [] as KeikoEvent[],
    pending: [] as PendingCommand[],
    lastSyncedAt: null as number | null,
  }
  let phase: SyncPhase = 'idle'
  /** A rebase waiting for the user: conflicts to resolve, or incoming changes to review. */
  let waiting: { pulled: PullResult; conflicts: Conflict[]; attempts: number } | null = null
  const summaries: IncomingSummary[] = []
  const backups = new Map<string, { serverLog: KeikoEvent[]; pending: PendingCommand[] }>()

  const localEvents = () => [...state.serverLog, ...state.pending.flatMap((p) => p.events)]

  async function resetLocal(events: readonly KeikoEvent[]) {
    options.lock.lock()
    try {
      await store.reset(events)
    } finally {
      options.lock.unlock()
    }
  }

  async function summarize(events: readonly KeikoEvent[], reapplied: number) {
    const decks = new Map((await store.all('cards')).map((card) => [card.id, card.deckId]))
    const summary = summarizeIncoming(events, (cardId) => decks.get(cardId) ?? null, {
      syncId: options.ids.next(),
      at: options.now(),
      reapplied,
    })
    summaries.push(summary)
    return summary
  }

  async function cycle(applyIncoming: boolean, attempts: number): Promise<SyncResult> {
    phase = 'fetching'
    const pulled = await server.pull(state.base, state.epoch)
    state.head = pulled.head
    for (const event of pulled.events) options.clock.receive(event.meta.hlc)
    const epochChanged = state.epoch !== null && pulled.fromScratch
    if (pulled.events.length === 0 && !epochChanged) {
      state.epoch ??= pulled.epoch
      return push(0, 0, attempts)
    }
    if (!applyIncoming && !(await options.autoRebase())) {
      phase = 'awaitingReview'
      waiting = { pulled, conflicts: [], attempts }
      await summarize(pulled.events, 0)
      return { status: 'awaitingReview', incoming: pulled.events.length, reapplied: 0 }
    }
    return rebase(pulled, attempts)
  }

  async function rebase(pulled: PullResult, attempts: number): Promise<SyncResult> {
    options.lock.lock()
    phase = 'rebasing'
    const epochChanged = state.epoch !== null && pulled.fromScratch
    const conflicts = epochChanged
      ? epochConflicts(state.pending)
      : detectConflicts(state.pending, pulled.events)
    waiting = { pulled, conflicts, attempts }
    if (conflicts.length > 0) {
      phase = 'conflicts'
      return { status: 'conflicts', incoming: pulled.events.length, reapplied: 0 }
    }
    return finish()
  }

  /**
   * Restores of everything a command touched that is deleted on the rebased state, from this
   * device's copy; or the reason one can't come back (its deck, topic or document is gone too).
   */
  async function restoreEvents(
    command: PendingCommand,
    rebased: Store,
  ): Promise<KeikoEvent[] | string> {
    const restores: KeikoEvent[] = []
    const seen = new Set<string>()
    for (const event of command.events) {
      const target = restorable[event.entity.kind]
      const key = `${event.entity.kind}:${event.entity.id}`
      if (!target || seen.has(key)) continue
      seen.add(key)
      const current = (await rebased.get(target.table, event.entity.id)) as
        { deleted?: boolean } | undefined
      if (!current?.deleted) continue
      const row = (await store.get(target.table, event.entity.id)) as
        Record<string, unknown> | undefined
      if (!row || row.deleted) continue
      const parentId = target.parent ? (row[target.parent.key] as string | null) : null
      if (target.parent && parentId) {
        const parent = (await rebased.get(target.parent.table, parentId)) as
          { deleted?: boolean } | undefined
        if (!parent || parent.deleted) return `Its ${target.parent.name} was deleted`
      }
      const { id: _id, deleted: _deleted, cardIds: _cardIds, ...snapshot } = row
      restores.push({
        id: `${command.runId}:restore:${restores.length}`,
        seq: null,
        epoch: state.epoch ?? '',
        type: target.event,
        version: 1,
        entity: { kind: event.entity.kind, id: event.entity.id },
        data: { [target.field]: snapshot },
        meta: { ...event.meta, commandId: 'sync.conflict.resolve' },
      } as KeikoEvent)
    }
    return restores
  }

  /** Replays pending commands on the remote state per the decisions, then commits and pushes. */
  async function finish(): Promise<SyncResult> {
    const { pulled, conflicts, attempts } = waiting!
    const remoteLog = [...(pulled.fromScratch ? [] : state.serverLog), ...pulled.events]
    const decisions = new Map(conflicts.map((c) => [c.id, c]))
    const scratch = createMemoryStore()
    await scratch.reset(remoteLog)
    const replayer = options.replayerFor(scratch)
    const pending = [...state.pending]
    const kept: PendingCommand[] = []
    const droppedEntities = new Set<string>()
    const failures: { command: PendingCommand; message: string }[] = []

    for (const command of pending) {
      const decision = decisions.get(command.runId)
      if (decision?.decision === 'theirs' || (decision?.kind === 'invalid' && decision.decision)) {
        for (const entity of entitiesOf(command)) droppedEntities.add(entity)
        continue
      }
      let restores: KeikoEvent[] = []
      if (decision?.kind === 'remoteDeleted' && decision.decision === 'mine') {
        const outcome = await restoreEvents(command, scratch)
        if (typeof outcome === 'string') {
          failures.push({ command, message: outcome })
          continue
        }
        restores = outcome
        await scratch.transaction(async (tx) => {
          for (const restore of restores) await tx.append(restore)
        })
      }
      const outcome = await replayer.replay(command)
      if (outcome.ok) {
        kept.push({ ...command, events: [...restores, ...outcome.events] })
      } else if ([...entitiesOf(command)].some((entity) => droppedEntities.has(entity))) {
        // Built on a change that was dropped: it goes too (sync.md §3).
        for (const entity of entitiesOf(command)) droppedEntities.add(entity)
      } else {
        failures.push({ command, message: outcome.error.message })
      }
    }

    if (failures.length > 0 || conflicts.some((c) => c.decision === null)) {
      for (const { command, message } of failures) {
        const decided = decisions.get(command.runId)
        if (decided) {
          // Still fails after the decision: ask again, with the reason (Theirs drops it).
          Object.assign(decided, { kind: 'invalid', reason: message, decision: null })
          continue
        }
        conflicts.push({
          id: command.runId,
          commandId: command.commandId,
          kind: 'invalid',
          entity: null,
          fields: [],
          reason: message,
          theirs: null,
          mine: { at: Number(command.hlc.slice(0, 15)) },
          alsoDrops: [],
          decision: null,
        })
      }
      phase = 'conflicts'
      return { status: 'conflicts', incoming: pulled.events.length, reapplied: 0 }
    }

    state.serverLog = remoteLog
    state.epoch = pulled.epoch
    state.base = pulled.head
    // Commands can't run while locked, so nothing was added to `pending` since the rebase began.
    state.pending = kept
    await store.reset(localEvents())
    options.onRebased?.()
    await summarize(pulled.events, kept.length)
    waiting = null
    options.lock.unlock()
    return push(pulled.events.length, kept.length, attempts)
  }

  async function push(incoming: number, reapplied: number, attempts: number): Promise<SyncResult> {
    if (state.pending.length === 0) {
      phase = 'idle'
      state.lastSyncedAt = options.now()
      return { status: 'synced', incoming, reapplied }
    }
    phase = 'pushing'
    const batch = [...state.pending]
    const result = await server.push({
      epoch: state.epoch,
      basedOn: state.base,
      events: batch.flatMap((p) => p.events),
    })
    if (result.ok) {
      state.serverLog.push(...result.events)
      state.base = result.head
      state.head = result.head
      state.epoch ??= result.events[0]?.epoch ?? null
      state.pending = state.pending.slice(batch.length)
      await resetLocal(localEvents())
      phase = 'idle'
      state.lastSyncedAt = options.now()
      return { status: 'synced', incoming, reapplied }
    }
    if (result.reason === 'invalid') {
      phase = 'idle'
      throw new SyncError(`The server refused the changes: ${result.message ?? 'invalid'}`)
    }
    if (attempts + 1 >= MAX_ATTEMPTS) {
      phase = 'idle'
      throw new SyncError('The server kept moving; try again')
    }
    // Someone pushed first (or the history was replaced): fetch and rebase again.
    return cycle(true, attempts + 1)
  }

  function requireWaiting(expected: SyncPhase) {
    if (phase !== expected || !waiting) throw new SyncError(`Nothing to resolve (sync is ${phase})`)
    return waiting
  }

  function backup() {
    const backupId = options.ids.next()
    backups.set(backupId, { serverLog: [...state.serverLog], pending: [...state.pending] })
    return backupId
  }

  return {
    /** Records a bus run; synced changes become pending commands. */
    record(run: RunRecordLike) {
      if (run.status !== 'ok' || run.target !== 'synced' || run.events.length === 0) return
      const { status: _status, target: _target, ...pending } = run
      state.pending.push(pending)
    },

    async run(): Promise<SyncResult> {
      if (phase === 'conflicts' && waiting) {
        return { status: 'conflicts', incoming: waiting.pulled.events.length, reapplied: 0 }
      }
      if (phase === 'awaitingReview' && waiting) {
        return { status: 'awaitingReview', incoming: waiting.pulled.events.length, reapplied: 0 }
      }
      if (phase !== 'idle') throw new SyncError('A sync is already running')
      if (await options.isReviewing())
        throw new SyncError('Sync waits for the review session to end')
      try {
        return await cycle(false, 0)
      } catch (error) {
        if ((phase as SyncPhase) !== 'conflicts') phase = 'idle'
        throw error
      }
    },

    /** "Apply and reapply mine" on incoming changes held for review. */
    async applyIncoming() {
      const { pulled, attempts } = requireWaiting('awaitingReview')
      const result = await rebase(pulled, attempts)
      return {
        incoming: result.incoming,
        reapplied: result.reapplied,
        conflicts: result.status === 'conflicts' ? (waiting?.conflicts.length ?? 0) : 0,
      }
    },

    async resolve(conflictId: string, keep: 'mine' | 'theirs') {
      const { conflicts } = requireWaiting('conflicts')
      const conflict = conflicts.find((c) => c.id === conflictId)
      if (!conflict) throw new SyncError(`No conflict ${conflictId}`)
      conflict.decision = keep
      const alsoDropped = keep === 'theirs' ? conflict.alsoDrops : []
      if (conflicts.every((c) => c.decision !== null)) await finish()
      return { alsoDropped }
    },

    async resolveAll(keep: 'mine' | 'theirs') {
      const { conflicts } = requireWaiting('conflicts')
      for (const conflict of conflicts) conflict.decision ??= keep
      await finish()
    },

    /** "Reset --hard origin": drops every pending change; local state becomes the server's. */
    async discardLocal() {
      const backupId = backup()
      const discarded = state.pending.length
      if (waiting) {
        const { pulled } = waiting
        state.serverLog = [...(pulled.fromScratch ? [] : state.serverLog), ...pulled.events]
        state.epoch = pulled.epoch
        state.base = pulled.head
      }
      state.pending = []
      waiting = null
      await store.reset(state.serverLog)
      options.onRebased?.()
      if (phase === 'conflicts' || phase === 'rebasing') options.lock.unlock()
      phase = 'idle'
      return { discarded, backupId }
    },

    /** "Push --force": this device's state becomes a new server epoch. */
    async overwriteRemote() {
      const backupId = backup()
      const result = await server.overwrite(localEvents().map((event) => ({ ...event, seq: null })))
      state.serverLog = result.events
      state.epoch = result.epoch
      state.base = result.head
      state.head = result.head
      state.pending = []
      await store.reset(state.serverLog)
      options.onRebased?.()
      if (phase === 'conflicts' || phase === 'rebasing') options.lock.unlock()
      waiting = null
      phase = 'idle'
      return { epochId: result.epoch, backupId }
    },

    status(): SyncStatus {
      return {
        state: phase,
        epoch: state.epoch,
        base: state.base,
        head: state.head,
        pending: state.pending.length,
        lastSyncedAt: state.lastSyncedAt,
      }
    },

    incoming(syncId?: string): IncomingSummary | null {
      return (syncId ? summaries.find((s) => s.syncId === syncId) : summaries.at(-1)) ?? null
    },

    conflicts(): Conflict[] {
      return phase === 'conflicts' && waiting ? waiting.conflicts.map((c) => ({ ...c })) : []
    },

    epoch: () => state.epoch,
  }
}

export type SyncEngine = ReturnType<typeof createSyncEngine>
