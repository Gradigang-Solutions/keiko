import {
  CancelledError,
  builtInNoteTypeIds,
  upcastEvent,
  actors,
  redirectIds,
  eventCatalog,
  filesOf,
  isEventType,
  isReadableEvent,
  OUTBOX_FORMAT,
  parseHlc,
  SYNC_META_FORMAT,
  type DeviceContents,
  type DeviceStore,
  type ReadTables,
  type IdGenerator,
  type JsonValue,
  type KeikoEvent,
  type Store,
  type StoredEvent,
  type TableName,
} from '@keiko/core'
import { z } from 'zod'
import {
  cancelledPairs,
  detectConflicts,
  entitiesOf,
  epochConflicts,
  remoteIndex,
  rowsOf,
  touchedBy,
  unmadeCreations,
  widenedEffects,
  type NaturalKey,
} from './conflicts.ts'
import { incomingSummary, type IncomingSummary } from './summary.ts'
import type {
  Conflict,
  PendingCommand,
  OverwriteResult,
  PushedRun,
  PushResult,
  Replayer,
  SyncPhase,
  SyncServer,
} from './types.ts'

/** How a long operation reports how far it is, and learns it's cancelled. */
type Progress = { done: number; total?: number }
type Signal = { readonly aborted: boolean }

export class SyncError extends Error {
  override name = 'SyncError'
}

export interface SyncEngineOptions {
  /**
   * The synced store this device works on. It is the engine's only persistent state: the
   * server's history is its events that have a `seq`, pending commands are its outbox, and sync
   * metadata (base, epoch, backups) is in its meta. A restarted device carries on from it.
   */
  store: DeviceStore
  server: SyncServer
  /** A replayer (the bus) bound to a scratch store, for rebasing. */
  replayerFor(scratch: DeviceStore): Replayer
  /** The bus's sync lock (blocks data changes and `review.start`). */
  lock: { lock(): void; unlock(): void }
  /** Merges remote timestamps into this device's clock. */
  clock: { receive(hlc: string): void }
  autoRebase(): Promise<boolean>
  isReviewing(): Promise<boolean>
  /**
   * Before a rebase, a force push or a reset rewrites local history, awaited: what refers to the
   * old history (the undo history) is cleared first, so a restart can't find it outliving it.
   */
  beforeRewrite?(): Promise<void>
  /** After it rewrote local history: cleared again, for what changed between the two. */
  onRebased?(): void
  now(): number
  ids: IdGenerator
  /**
   * Puts the files of events about to be pushed on the server first (server.md §5): those this
   * device holds. One it doesn't hold isn't uploaded, and the server refuses the push if it
   * lacks it too.
   */
  files?: { upload(blobIds: readonly string[]): Promise<void> }
  /** Pending runs per push request (whole runs, oldest first). Defaults to 500. */
  pushBatch?: number
  /** Events per part of a force push. Defaults to 5000. */
  overwritePart?: number
  /**
   * Called as a sync moves through its steps (`status().progress` holds the latest), and with
   * null once the operation is over, however it ended (synced, stopped on conflicts, failed).
   */
  onProgress?(progress: SyncProgress | null): void
}

export interface SyncResult {
  status: 'synced' | 'conflicts' | 'awaitingReview'
  incoming: number
  reapplied: number
}

export interface SyncStatus {
  /** `blocked`: sync data this app can't read (see `reason`). */
  state: SyncPhase | 'blocked'
  reason?: string
  epoch: string | null
  base: number
  head: number | null
  pending: number
  lastSyncedAt: number | null
  /** Where a sync in progress is (the syncing overlay's counts); null when none runs. */
  progress?: SyncProgress | null
}

/**
 * A sync's steps: changes downloaded, the server's changes applied (counted in rows: an import's
 * batch counts each note, card and review it holds), this device's changes reapplied over them,
 * the result saved, this device's changes uploaded.
 */
export type SyncStep = 'download' | 'apply' | 'reapply' | 'save' | 'upload'

/**
 * A sync's step and how far it is (`total` null when unknown), and the steps this sync goes
 * through: with nothing coming in, only the download and, if this device has changes, their
 * upload; changes coming in add applying them and saving, and reapplying this device's changes.
 */
export interface SyncProgress {
  step: SyncStep
  done: number
  total: number | null
  steps: SyncStep[]
}

/** The steps of a sync, by whether changes come in and whether this device has its own. */
function stepsOf(incoming: boolean, local: boolean): SyncStep[] {
  if (!incoming) return local ? ['download', 'upload'] : ['download']
  return local ? ['download', 'apply', 'reapply', 'save', 'upload'] : ['download', 'apply', 'save']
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
  noteType: { table: 'noteTypes', event: 'NoteTypeRestored', field: 'noteType' },
  preset: { table: 'presets', event: 'PresetRestored', field: 'preset' },
  note: { table: 'notes', event: 'NoteRestored', field: 'note' },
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

/** Sync metadata, stored in the store's meta under `sync`. Versioned like the outbox. */
const syncMeta = z.object({
  v: z.literal(SYNC_META_FORMAT),
  epoch: z.string().nullable(),
  base: z.number().int().min(0),
  head: z.number().int().min(0).nullable(),
  lastSyncedAt: z.number().nullable(),
  /** Why sync stopped: the server has history this app can't read. Kept across restarts. */
  blocked: z.string().nullable().optional(),
})
type SyncMeta = z.infer<typeof syncMeta>

/** An outbox entry, as the bus writes it. */
const pendingEntry = z
  .object({
    v: z.literal(OUTBOX_FORMAT),
    runId: z.string(),
    commandId: z.string(),
    actor: z.enum(actors),
    params: z.unknown(),
    hlc: z.string(),
    at: z.number(),
    timeZone: z.string(),
    ids: z.record(z.string(), z.string()),
    events: z.array(z.custom<KeikoEvent>((value) => typeof value === 'object' && value !== null)),
    undoOf: z.string().optional(),
    proposal: z
      .object({
        proposalId: z.string().optional(),
        chatId: z.string().optional(),
        requestId: z.string().optional(),
      })
      .strict()
      .optional(),
    restoreDeleted: z.literal(true).optional(),
    prepared: z.custom<JsonValue>(() => true).optional(),
  })
  // Unknown keys fail instead of vanishing (a field added to the bus's entries but not here).
  .strict()

// The schema lists exactly the fields of a pending command, plus its version: adding a field to
// `PendingCommand` without adding it here fails to compile.
type Keys<T> = keyof { [K in keyof T]-?: unknown }
type SameKeys<A, B> = [Keys<A>] extends [Keys<B>]
  ? [Keys<B>] extends [Keys<A>]
    ? true
    : false
  : false
const outboxMatchesPending: SameKeys<
  z.infer<typeof pendingEntry>,
  PendingCommand & { v: typeof OUTBOX_FORMAT }
> = true
void outboxMatchesPending

/** Outbox entries to store again: back in the bus's format. */
const asOutbox = (pending: readonly PendingCommand[]) =>
  pending.map((p) => ({ v: OUTBOX_FORMAT, ...p })) as unknown as JsonValue[]

/** Aborts a rebuild that found commands the rebase didn't plan for (see `startOver`). */
class LateCommands extends Error {}

const META = 'sync'
const NO_META: SyncMeta = {
  v: SYNC_META_FORMAT,
  epoch: null,
  base: 0,
  head: null,
  lastSyncedAt: null,
}
const BACKUP_DAYS = 30

/** Stored sync data this app can't read: written by a newer app version, or damaged. */
function unreadable(what: string): SyncError {
  return new SyncError(
    `This device's ${what} was saved by a newer version of Keiko. Update Keiko to keep syncing.`,
  )
}

function readOutbox(entries: readonly JsonValue[]): PendingCommand[] {
  return entries.map((entry) => {
    const parsed = pendingEntry.safeParse(entry)
    if (!parsed.success) throw unreadable('pending changes')
    const { v: _v, ...pending } = parsed.data
    return pending as PendingCommand
  })
}

/**
 * What a fetch brought: the staged server events since the base, in order (sync.md §2), the
 * epoch they belong to and the `seq` they end at.
 */
/** What a fetch staged: the events themselves stay in the stage, read by pages. */
interface Fetched {
  epoch: string
  /** The last staged `seq` (the base, when nothing was staged): where the base moves to. */
  head: number
  /** The epoch was replaced: the stage holds its whole stream. */
  fromScratch: boolean
}

/** Staged events read per page. */
const PAGE = 1000

/** Pulled events as this app reads them (stored as written; interpreted at the current version). */
const upcastAll = (events: readonly StoredEvent[]) => events.map(upcastEvent)
/**
 * A pending command with its events as this app reads them, for analysis only (conflicts, what
 * a replay changed): an app update may leave entries recorded at older event versions.
 */
const readable = (command: PendingCommand): PendingCommand => ({
  ...command,
  events: upcastAll(command.events),
})
const eventsOf = (pending: readonly PendingCommand[]) => pending.flatMap((p) => p.events)

/**
 * What undoing would leave behind, replayed on the new state: things another device put in a
 * deck or document this undo deletes. Undo events are replayed as they were, so this is the
 * only way they can do more than they did.
 */
async function orphansOf(events: readonly KeikoEvent[], rebased: Store): Promise<string | null> {
  for (const event of events) {
    if (event.type === 'DeckDeleted') {
      const cards = (await rebased.where('cards', 'deckId', event.entity.id)).filter(
        (c) => !c.deleted,
      )
      const decks = (await rebased.where('decks', 'parentId', event.entity.id)).filter(
        (d) => !d.deleted,
      )
      if (cards.length > 0)
        return `Undoing it would leave ${cards.length} card(s) in a deleted deck`
      if (decks.length > 0)
        return `Undoing it would leave ${decks.length} deck(s) in a deleted deck`
    }
    if (event.type === 'MaterialRemoved') {
      const highlights = (await rebased.where('highlights', 'materialId', event.entity.id)).filter(
        (h) => !h.deleted,
      )
      if (highlights.length > 0) {
        return `Undoing it would leave ${highlights.length} highlight(s) on a removed document`
      }
    }
  }
  return null
}

/**
 * The device's new outbox and meta after a rebase onto `pulled`, keeping `kept` pending (the
 * events come from the scratch store the rebase replayed on).
 */
function rebaseContents(
  current: Pick<DeviceContents, 'meta'>,
  pulled: Fetched,
  kept: readonly PendingCommand[],
  meta: SyncMeta,
) {
  return {
    fromScratch: pulled.fromScratch,
    outbox: asOutbox(kept),
    meta: {
      ...current.meta,
      [META]: {
        ...meta,
        epoch: pulled.epoch,
        base: pulled.head,
        head: pulled.head,
      } as unknown as JsonValue,
    },
  }
}

/** The id of a live topic (by path) or deck (by name within its parent) in `rebased`. */
async function findByNaturalKey(
  rebased: DeviceStore,
  key: NaturalKey,
  aliases: ReadonlyMap<string, string>,
): Promise<string | undefined> {
  if (key.kind === 'topic') {
    return (await rebased.all('topics')).find((t) => !t.deleted && t.path === key.path)?.id
  }
  if (key.kind === 'preset') {
    const name = key.name.toLowerCase()
    return (await rebased.all('presets')).find((p) => !p.deleted && p.name.toLowerCase() === name)
      ?.id
  }
  if (key.kind === 'noteType') {
    const name = key.name.toLowerCase()
    return (await rebased.all('noteTypes')).find((t) => !t.deleted && t.name.toLowerCase() === name)
      ?.id
  }
  const parentId = key.parentId === null ? null : (aliases.get(key.parentId) ?? key.parentId)
  const name = key.name.toLowerCase()
  return (await rebased.all('decks')).find(
    (d) => !d.deleted && d.parentId === parentId && d.name.toLowerCase() === name,
  )?.id
}

/**
 * Offline-first sync by rebase (docs/architecture/sync.md): fetch remote events, replay pending
 * commands on top with their original inputs, resolve conflicts, push fast-forward only.
 */
export function createSyncEngine(options: SyncEngineOptions) {
  const { store, server } = options
  let phase: SyncPhase = 'idle'
  let progress: SyncProgress | null = null
  /**
   * What the sync under way has to do, for its steps (`SyncProgress.steps`): learnt as it goes,
   * and a step it reports is always among them.
   */
  let changesIn = false
  let local = false
  /** The events pending when the sync started: the only ones of this device's that can come back. */
  let pendingEvents: ReadonlySet<string> = new Set()
  const report = (next: Omit<SyncProgress, 'steps'>) => {
    if (next.step === 'apply' || next.step === 'save') changesIn = true
    if (next.step === 'reapply') changesIn = local = true
    if (next.step === 'upload') local = true
    progress = { ...next, steps: stepsOf(changesIn, local) }
    options.onProgress?.(progress)
  }
  /**
   * Why sync can't go on (the server has events this app can't read), until the app updates.
   * Saved in the sync meta, so a restart doesn't forget it (and allow overwriting that history).
   */
  let blocked: string | null = null
  /** A rebase waiting for the user: conflicts to resolve, or incoming changes to review. */
  let waiting: {
    pulled: Fetched
    conflicts: Conflict[]
    attempts: number
    /** The pending commands the rebase was planned for. */
    planned: ReadonlySet<string>
  } | null = null
  const summaries: IncomingSummary[] = []
  /** Pending runs the server refused, with its reason: the next rebase asks the user to drop them. */
  const refused = new Map<string, string>()
  /** Pending runs a rebase didn't push, and why (for the sync summary and for checks). */
  const droppedRuns: {
    runId: string
    /** `redundant`: the same change was already made remotely, so it changes nothing now. */
    reason: 'theirs' | 'dependent' | 'cancelled' | 'undone' | 'redundant'
  }[] = []
  /** Last known epoch, for the bus to stamp events with (informational until the server assigns it). */
  let epoch: string | null = null

  async function readMeta(): Promise<SyncMeta> {
    const stored = await store.meta(META)
    const parsed =
      stored === undefined ? { success: true as const, data: NO_META } : syncMeta.safeParse(stored)
    if (!parsed.success) throw unreadable('sync state')
    epoch = parsed.data.epoch
    blocked = parsed.data.blocked ?? null
    return parsed.data
  }

  async function updateMeta(patch: Partial<SyncMeta>) {
    const meta = { ...(await readMeta()), ...patch }
    epoch = meta.epoch
    await store.setMeta(META, meta as unknown as JsonValue)
  }

  const pendingOf = async () => readOutbox(await store.outbox())

  /**
   * Reads what a fetch staged, a page at a time: which pending runs came back (the server
   * accepted them, every event of theirs is there, see `acknowledged`) with their events, and
   * the other devices' events, handed to `incoming` page by page (their count is returned).
   */
  async function readPulled(
    pending: readonly PendingCommand[],
    incoming: (events: readonly KeikoEvent[]) => void = () => {},
  ) {
    const runOf = new Map<string, string>()
    for (const p of pending) for (const event of p.events) runOf.set(event.id, p.runId)
    /** Pending events that came back: few, as pending events are. */
    const back: StoredEvent[] = []
    let count = 0
    for (let after: number | undefined; ;) {
      const page = await store.staged(
        after === undefined ? { limit: PAGE } : { after, limit: PAGE },
      )
      const others = page.filter((event) => !runOf.has(event.id))
      for (const event of page) if (runOf.has(event.id)) back.push(event)
      count += others.length
      if (others.length > 0) incoming(upcastAll(others))
      if (page.length < PAGE) break
      after = page.at(-1)!.seq!
    }
    // Pending runs the server already has: a push it accepted whose reply never arrived. Their
    // events count as pushed, not as remote changes to rebase onto; a run only partly back does.
    const ids = new Set(back.map((event) => event.id))
    const acked = new Set(
      pending
        .filter((p) => p.events.length > 0 && p.events.every((event) => ids.has(event.id)))
        .map((p) => p.runId),
    )
    const partial = back.filter((event) => !acked.has(runOf.get(event.id)!))
    count += partial.length
    if (partial.length > 0) incoming(upcastAll(partial))
    return { acked, own: back.filter((event) => acked.has(runOf.get(event.id)!)), incoming: count }
  }

  /** A summary of what other devices sent, with the decks of their reviews as `tables` has them. */
  async function summaryOf(
    summary: ReturnType<typeof incomingSummary>,
    tables: ReadTables,
    reapplied: number,
  ): Promise<IncomingSummary> {
    const decks = new Map<string, string | null>()
    for (const cardId of summary.cards()) {
      decks.set(cardId, (await tables.get('cards', cardId))?.deckId ?? null)
    }
    return summary.result(
      { syncId: options.ids.next(), at: options.now(), reapplied },
      (cardId) => decks.get(cardId) ?? null,
    )
  }

  /**
   * Pulls the server events after the base, page by page, into the stage (sync.md §2): a fetch
   * cut short resumes after the last staged event, and a replaced epoch starts over.
   */
  async function fetch(meta: SyncMeta): Promise<Fetched> {
    let serverEpoch = meta.epoch
    for (;;) {
      const end = await store.stageEnd()
      const page = await server.pull(end?.seq ?? meta.base, end?.epoch ?? meta.epoch)
      const from = page.fromScratch ? 0 : meta.base
      // Events other than this device's own push coming back: changes come in (or the history
      // was replaced).
      if (page.fromScratch || page.events.some((event) => !pendingEvents.has(event.id))) {
        changesIn = true
      }
      report({
        step: 'download',
        done: (page.events.at(-1)?.seq ?? end?.seq ?? from) - from,
        total: page.head - from,
      })
      if (page.events.some((event) => !isReadableEvent(event))) {
        const reason =
          'The server has changes from a newer version of Keiko. Update Keiko to keep syncing.'
        await updateMeta({ blocked: reason })
        throw new SyncError(reason)
      }
      // A page starts right after what's staged (or the base), or at 1 in a new epoch: a gap
      // would leave this device differing from the server for good.
      const expected = (page.fromScratch ? 0 : (end?.seq ?? meta.base)) + 1
      const first = page.events[0]
      if (first && first.seq !== expected) {
        throw new SyncError(`The server sent events from ${first.seq}, not ${expected}: try again`)
      }
      // The staged events belonged to an epoch that's gone.
      if (page.fromScratch && end) await store.clearStage()
      await store.stage(page.events)
      serverEpoch = page.epoch
      await updateMeta({ head: page.head, blocked: null })
      if (!page.more) break
    }
    const end = await store.stageEnd()
    const fetched = end?.epoch ?? serverEpoch ?? ''
    const fromScratch = meta.epoch !== null && fetched !== meta.epoch
    // Staged before a restart too: the clock carries on after every one of them.
    for (let after: number | undefined; ;) {
      const page = await store.staged(
        after === undefined ? { limit: PAGE } : { after, limit: PAGE },
      )
      for (const event of page) options.clock.receive(event.meta.hlc)
      if (page.length < PAGE) break
      after = page.at(-1)!.seq!
    }
    return { epoch: fetched, head: end?.seq ?? (fromScratch ? 0 : meta.base), fromScratch }
  }

  async function cycle(applyIncoming: boolean, attempts: number): Promise<SyncResult> {
    phase = 'fetching'
    progress = null
    const before = await pendingOf()
    changesIn = false
    local = before.length > 0
    pendingEvents = new Set(before.flatMap((p) => p.events.map((event) => event.id)))
    const meta = await readMeta()
    const pulled = await fetch(meta)
    const epochChanged = pulled.fromScratch
    const pending = await pendingOf()
    // A refusal of a run that's no longer pending (discarded, overwritten) means nothing now.
    const pendingIds = new Set(pending.map((p) => p.runId))
    for (const runId of refused.keys()) if (!pendingIds.has(runId)) refused.delete(runId)
    const summary = incomingSummary()
    const read = await readPulled(pending, summary.add)
    if (read.incoming === 0 && !epochChanged && refused.size === 0) {
      // What came down was this device's own push: nothing to apply.
      const acked = read.acked
      if (acked.size > 0) {
        // Only this device's own push came back: it was accepted, so it's done. Stored as the
        // server has them, never as upcast copies.
        await store.acceptPushed(read.own, {
          runIds: [...acked],
          meta: {
            [META]: {
              ...(await readMeta()),
              epoch: pulled.epoch,
              base: pulled.head,
            } as unknown as JsonValue,
          },
        })
        epoch = pulled.epoch
      } else if (meta.epoch === null) await updateMeta({ epoch: pulled.epoch })
      return push(0, 0, attempts)
    }
    if (!applyIncoming && !(await options.autoRebase())) {
      phase = 'awaitingReview'
      waiting = { pulled, conflicts: [], attempts, planned: new Set() }
      summaries.push(await summaryOf(summary, store, 0))
      return { status: 'awaitingReview', incoming: read.incoming, reapplied: 0 }
    }
    return rebase(pulled, attempts)
  }

  async function rebase(
    pulled: Fetched,
    attempts: number,
    decided: ReadonlyMap<string, Conflict['decision']> = new Map(),
  ): Promise<SyncResult> {
    options.lock.lock()
    phase = 'rebasing'
    report({ step: 'apply', done: 0, total: null })
    const all = await pendingOf()
    // What other devices did, kept only for what pending commands touch.
    const index = remoteIndex(touchedBy(all))
    const read = await readPulled(all, index.add)
    const pending = all.filter((p) => !read.acked.has(p.runId))
    local = pending.length > 0
    const cancelled = cancelledPairs(pending)
    const live = pending.filter((p) => !cancelled.has(p.runId))
    const epochChanged = pulled.fromScratch
    const conflicts = epochChanged
      ? epochConflicts(live)
      : detectConflicts(live.map(readable), index)
    // When starting over (see `startOver`), what the user already decided still holds; a
    // preference set later elsewhere comes decided (`detectConflicts`).
    for (const conflict of conflicts) {
      conflict.decision = decided.get(conflict.id) ?? conflict.decision
    }
    waiting = { pulled, conflicts, attempts, planned: new Set(all.map((p) => p.runId)) }
    if (conflicts.some((c) => c.decision === null)) {
      phase = 'conflicts'
      return { status: 'conflicts', incoming: read.incoming, reapplied: 0 }
    }
    return finish()
  }

  /**
   * A command that passed the lock check just before the lock committed after the rebase read
   * the outbox. Rebase again over everything pending, so its events are replayed on the new
   * state like the others, never pushed as they were computed on the old one.
   */
  async function startOver(): Promise<SyncResult> {
    const { pulled, conflicts, attempts } = waiting!
    if (attempts + 1 >= MAX_ATTEMPTS) {
      throw new SyncError('Changes kept arriving during sync; try again')
    }
    return rebase(pulled, attempts + 1, new Map(conflicts.map((c) => [c.id, c.decision])))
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
    const meta = command.events[0]?.meta
    const restore = async (kind: string, id: string): Promise<string | null> => {
      const target = restorable[kind]
      const key = `${kind}:${id}`
      if (!target || seen.has(key) || !meta) return null
      seen.add(key)
      const current = (await rebased.get(target.table, id)) as { deleted?: boolean } | undefined
      if (!current?.deleted) return null
      const row = (await store.get(target.table, id)) as Record<string, unknown> | undefined
      if (!row || row.deleted) return null
      const parentId = target.parent ? (row[target.parent.key] as string | null) : null
      if (target.parent && parentId) {
        const parent = (await rebased.get(target.parent.table, parentId)) as
          { deleted?: boolean } | undefined
        if (!parent || parent.deleted) return `Its ${target.parent.name} was deleted`
      }
      // A note needs its note type: a built-in one, or one still there remotely.
      if (kind === 'note') {
        const typeId = row.noteTypeId as string
        const type = builtInNoteTypeIds.has(typeId)
          ? { deleted: false }
          : ((await rebased.get('noteTypes', typeId)) as { deleted?: boolean } | undefined)
        if (!type || type.deleted) return 'Its note type was deleted'
      }
      // A card comes back with its note (restored first: the card reads its note's tags).
      if (kind === 'card') {
        const reason = await restore('note', row.noteId as string)
        if (reason) return reason
      }
      const { id: _id, deleted: _deleted, cardIds: _cardIds, ...snapshot } = row
      restores.push({
        id: `${command.runId}:restore:${restores.length}`,
        seq: null,
        epoch: epoch ?? '',
        type: target.event,
        version: isEventType(target.event) ? eventCatalog[target.event].version : 1,
        entity: { kind, id },
        data: { [target.field]: snapshot },
        meta: { ...meta, commandId: 'sync.conflict.resolve' },
      } as KeikoEvent)
      // A note comes back with the cards it had here.
      if (kind === 'note') {
        for (const card of await store.where('cards', 'noteId', id)) {
          if (card.deleted) continue
          const reason = await restore('card', card.id)
          if (reason) return reason
        }
      }
      return null
    }
    for (const event of rowsOf(command.events)) {
      const reason = await restore(event.entity.kind, event.entity.id)
      if (reason) return reason
    }
    return restores
  }

  /** Replays pending commands on the remote state per the decisions, then commits and pushes. */
  /**
   * The server's state after `pulled`, in a scratch store: reads fall through to the base tables
   * (what the confirmed log projects to), and only the pulled events' writes are held.
   */
  function remoteState(pulled: Fetched) {
    return store.stagedScratch({
      empty: pulled.fromScratch,
      onProgress: ({ done, total }) => report({ step: 'apply', done, total }),
    })
  }

  async function finish(): Promise<SyncResult> {
    const { pulled, conflicts, attempts, planned } = waiting!
    const decisions = new Map(conflicts.map((c) => [c.id, c]))
    const scratch = await remoteState(pulled)
    const replayer = options.replayerFor(scratch)
    const all = await pendingOf()
    if (all.some((p) => !planned.has(p.runId))) return startOver()
    // Runs the server already has are in the remote log: neither replayed nor kept pending.
    const summary = incomingSummary()
    const read = await readPulled(all, summary.add)
    const pending = all.filter((p) => !read.acked.has(p.runId))
    const kept: PendingCommand[] = []
    const droppedEntities = new Set<string>()
    const dropped = new Map<string, (typeof droppedRuns)[number]['reason']>()
    const failures: {
      command: PendingCommand
      message: string
      extra?: Conflict['extraEffects']
    }[] = []
    const cancelled = cancelledPairs(pending)
    /** Local ids of things that turned out to exist already (made on another device). */
    const aliases = new Map<string, string>()
    const drop = (command: PendingCommand, reason: (typeof droppedRuns)[number]['reason']) => {
      dropped.set(command.runId, reason)
      for (const entity of entitiesOf(command)) droppedEntities.add(entity)
    }

    for (const [index, original] of pending.entries()) {
      report({ step: 'reapply', done: index, total: pending.length })
      if (cancelled.has(original.runId)) {
        // Like a drop: later changes that fail only because of it (on a card it created) go too.
        drop(original, 'cancelled')
        continue
      }
      // An undo follows the run it undid: dropped with it.
      if (original.undoOf !== undefined && dropped.has(original.undoOf)) {
        drop(original, 'undone')
        continue
      }
      const decision = decisions.get(original.runId)
      // "Mine" isn't offered on a change that no longer applies (see `resolve`).
      if (decision?.decision === 'theirs') {
        drop(original, 'theirs')
        continue
      }
      const refusal = refused.get(original.runId)
      if (refusal && !decision) {
        failures.push({ command: original, message: refusal })
        continue
      }
      const command = { ...original, params: redirectIds(original.params, aliases) }
      let restores: KeikoEvent[] = []
      // "Mine" on a remote deletion holds for every rebase until the change is pushed.
      const restoreDeleted =
        original.restoreDeleted === true ||
        (decision?.kind === 'remoteDeleted' && decision.decision === 'mine')
      if (restoreDeleted) {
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
      const orphans =
        outcome.ok && command.undoOf !== undefined ? await orphansOf(outcome.events, scratch) : null
      if (orphans) {
        failures.push({ command, message: orphans })
      } else if (outcome.ok) {
        // Replayed on the new state, it may delete or untag more than the user did.
        const tagsMove = command.commandId === 'topic.rename' || command.commandId === 'topic.merge'
        const extra =
          command.undoOf === undefined
            ? widenedEffects(readable(original).events, outcome.events, { tagsMove })
            : []
        if (extra.length > 0 && !(decision?.kind === 'widened' && decision.decision === 'mine')) {
          failures.push({
            command,
            message: 'It would now affect more than when you made it',
            extra,
          })
          continue
        }
        for (const { id, key } of unmadeCreations(readable(original).events, outcome.events)) {
          const existing = await findByNaturalKey(scratch, key, aliases)
          if (existing && existing !== id) aliases.set(id, existing)
        }
        const events = [...restores, ...outcome.events]
        if (events.length === 0) dropped.set(original.runId, 'redundant')
        else kept.push({ ...command, events, ...(restoreDeleted ? { restoreDeleted } : {}) })
      } else if ([...entitiesOf(command)].some((entity) => droppedEntities.has(entity))) {
        // Built on a change that was dropped: it goes too (sync.md §3).
        drop(original, 'dependent')
      } else {
        failures.push({ command, message: outcome.error.message })
      }
    }

    if (failures.length > 0 || conflicts.some((c) => c.decision === null)) {
      for (const { command, message, extra } of failures) {
        const kind = extra ? ('widened' as const) : ('invalid' as const)
        const decided = decisions.get(command.runId)
        if (decided) {
          // Still doesn't go through after the decision: ask again, with the reason.
          Object.assign(decided, { kind, reason: message, decision: null, extraEffects: extra })
          continue
        }
        conflicts.push({
          id: command.runId,
          commandId: command.commandId,
          kind,
          ...(extra ? { extraEffects: extra } : {}),
          entity: null,
          fields: [],
          reason: message,
          theirs: null,
          mine: { at: parseHlc(command.hlc).ms },
          alsoDrops: [],
          decision: null,
        })
      }
      phase = 'conflicts'
      return { status: 'conflicts', incoming: read.incoming, reapplied: 0 }
    }

    report({ step: 'save', done: 0, total: null })
    // The decks of the reviews that came, as the rebased state has them.
    const summarized = await summaryOf(summary, scratch, kept.length)
    const meta = await readMeta()
    // Checked again inside the rebuild, which runs after any transaction already queued.
    let late = false
    try {
      await options.beforeRewrite?.()
      await store.rebase(
        (current) => {
          if (readOutbox(current.outbox).some((p) => !planned.has(p.runId))) {
            late = true
            throw new LateCommands()
          }
          return rebaseContents(current, pulled, kept, meta)
        },
        { scratch },
      )
    } catch (error) {
      if (!late) throw error
      return startOver()
    }
    epoch = pulled.epoch
    for (const [runId, reason] of dropped) droppedRuns.push({ runId, reason })
    for (const runId of dropped.keys()) refused.delete(runId)
    options.onRebased?.()
    summaries.push(summarized)
    waiting = null
    options.lock.unlock()
    return push(read.incoming, kept.length, attempts)
  }

  /**
   * Pushes what's pending now, oldest first, in requests of whole runs (sync.md §2). Each accepted
   * request moves the base; a rejection rebases, and the runs already accepted stay pushed.
   * Commands committed during the push stay pending for the next sync.
   */
  async function push(incoming: number, reapplied: number, attempts: number): Promise<SyncResult> {
    const planned = new Set((await pendingOf()).map((p) => p.runId))
    const total = planned.size
    local = total > 0
    for (;;) {
      const batch = (await pendingOf())
        .filter((p) => planned.has(p.runId))
        .slice(0, options.pushBatch ?? 500)
      if (total > 0) report({ step: 'upload', done: total - planned.size, total })
      if (batch.length === 0) {
        phase = 'idle'
        progress = null
        await updateMeta({ lastSyncedAt: options.now() })
        return { status: 'synced', incoming, reapplied }
      }
      phase = 'pushing'
      await uploadFiles(eventsOf(batch))
      const meta = await readMeta()
      const result = await server.push({
        epoch: meta.epoch,
        basedOn: meta.base,
        events: eventsOf(batch),
        runs: batch.map(({ events: _events, ...run }) => run),
      })
      if (!result.ok) return pushRefused(result, batch, attempts)
      const acceptedEpoch = result.events[0]?.epoch ?? meta.epoch
      // The pushed events get their seq and leave the outbox; nothing is reprojected.
      await store.acceptPushed(result.events, {
        runIds: batch.map((p) => p.runId),
        meta: {
          [META]: {
            ...meta,
            epoch: acceptedEpoch,
            base: result.head,
            head: result.head,
            lastSyncedAt: options.now(),
          } as unknown as JsonValue,
        },
      })
      epoch = acceptedEpoch
      for (const p of batch) planned.delete(p.runId)
    }
  }

  /** Uploads the files `events` reference (each once), before they're sent. */
  async function uploadFiles(events: readonly StoredEvent[]) {
    if (!options.files) return
    const blobIds = [...new Set(events.flatMap(filesOf))]
    if (blobIds.length > 0) await options.files.upload(blobIds)
  }

  async function pushRefused(
    result: Extract<PushResult, { ok: false }>,
    batch: readonly PendingCommand[],
    attempts: number,
  ): Promise<SyncResult> {
    if (result.reason === 'invalid') {
      // sync.md §9: rebase again. The change the server refused becomes a conflict to drop.
      const culprit = batch.find((p) => p.events.some((e) => e.id === result.eventId))
      if (!culprit || refused.has(culprit.runId)) {
        phase = 'idle'
        throw new SyncError(`The server refused the changes: ${result.message ?? 'invalid'}`)
      }
      refused.set(culprit.runId, `The server refused it: ${result.message ?? 'invalid'}`)
      return cycle(true, attempts + 1)
    }
    if (attempts + 1 >= MAX_ATTEMPTS) {
      phase = 'idle'
      throw new SyncError('The server kept moving; try again')
    }
    // Someone pushed first (or the history was replaced): fetch and rebase again.
    return cycle(true, attempts + 1)
  }

  /**
   * One sync operation at a time: an automatic sync, "Sync now", discard and overwrite queue up
   * instead of interleaving (two pushes of the same events, a discard mid-rebase).
   */
  let running: Promise<unknown> = Promise.resolve()
  function exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const next = running.then(operation).finally(() => {
      // Over: the progress it reported no longer stands (a sync stopped on conflicts included).
      progress = null
      options.onProgress?.(null)
    })
    running = next.catch(() => undefined)
    return next
  }

  /**
   * Runs a step that may rebase. On any failure the sync lock is released and sync goes back to
   * idle, so a failed rebase can't leave the device unable to change anything.
   */
  async function guarded<T>(step: () => Promise<T>): Promise<T> {
    try {
      return await step()
    } catch (error) {
      options.lock.unlock()
      waiting = null
      phase = 'idle'
      throw error
    }
  }

  function requireWaiting(expected: SyncPhase) {
    if (phase !== expected || !waiting) throw new SyncError(`Nothing to resolve (sync is ${phase})`)
    return waiting
  }

  /** A backup slot for a destructive action, after dropping backups older than 30 days. */
  async function newBackup() {
    const at = options.now()
    for (const old of await store.backups()) {
      if (at - old.at > BACKUP_DAYS * 24 * 60 * 60 * 1000) await store.deleteBackup(old.id)
    }
    return { id: options.ids.next(), at }
  }

  async function discardLocal() {
    const backup = await newBackup()
    const meta = await readMeta()
    const pulled: Fetched = waiting?.pulled ?? {
      epoch: meta.epoch ?? '',
      head: meta.base,
      fromScratch: false,
    }
    let discarded = 0
    // The server's state with nothing of this device's on top: with the pull shown, else the base
    // alone (a stage left by a fetch cut short isn't what the user saw). One step: the backup
    // holds exactly what's discarded, even if a command just committed.
    const scratch = waiting ? await remoteState(pulled) : store.scratch()
    await options.beforeRewrite?.()
    await store.rebase(
      (current) => {
        discarded = current.outbox.length
        const next = rebaseContents(current, pulled, [], meta)
        return waiting
          ? next
          : { ...next, meta: { ...current.meta, [META]: meta as unknown as JsonValue } }
      },
      { scratch, backup },
    )
    if (waiting) epoch = pulled.epoch
    waiting = null
    refused.clear()
    options.onRebased?.()
    if (phase === 'conflicts' || phase === 'rebasing') options.lock.unlock()
    phase = 'idle'
    return { discarded, backupId: backup.id }
  }

  /**
   * Sends a history to the server as a new epoch, in parts (it holds them aside and switches only
   * at the last, sync.md §9), replacing `replaces`. `part` reads each part's events; the runs go
   * with the last. Before each part, `beforePart` may stop it (a cancel): the server keeps the
   * current epoch until the last part.
   */
  async function uploadEpoch(
    count: number,
    part: (offset: number, limit: number) => Promise<StoredEvent[]>,
    runs: PushedRun[],
    replaces: { epoch: string | null; head: number },
    beforePart?: (done: number) => void,
  ): Promise<OverwriteResult> {
    const uploadId = options.ids.next()
    const partSize = options.overwritePart ?? 5000
    const parts = Math.max(1, Math.ceil(count / partSize))
    let result: OverwriteResult = { ok: true, done: false }
    for (let index = 0; index < parts && result.ok; index++) {
      const last = index === parts - 1
      const offset = index * partSize
      beforePart?.(offset)
      const events = (await part(offset, Math.min(partSize, count - offset))).map((event) => ({
        ...event,
        seq: null,
      }))
      await uploadFiles(events)
      result = await server.overwrite({
        uploadId,
        part: index,
        last,
        events,
        runs: last ? runs : [],
        replaces,
      })
    }
    return result
  }

  async function overwriteRemote() {
    const meta = await readMeta()
    // The server holds history this app can't read: replacing it would lose it.
    if (blocked) throw new SyncError(blocked)
    // One read: the events sent (the log's first `sending`, read by pages: later commands only
    // add after them) and the runs marked as sent can't disagree. The backup comes after it, so
    // it holds at least everything sent (a run committed in between is kept pending, and backed
    // up too).
    const { events: sending, outbox: entries } = await store.logSize()
    const backup = await newBackup()
    await store.backup(backup)
    const outbox = readOutbox(entries)
    const sent = new Set(outbox.map((p) => p.runId))
    // Only the history the user has seen: the pull shown on the conflict or review screen, else
    // the base. A head saved by a pull whose result was lost to a restart doesn't count: the user
    // never saw what it brought, so the server refuses if anyone pushed since the base.
    // In parts: the server holds them aside and switches only at the last (sync.md §9).
    const result = await uploadEpoch(
      sending,
      (offset, limit) => store.log({ offset, limit }).then((events) => [...events]),
      outbox.map(({ events: _events, ...run }) => run),
      { epoch: meta.epoch, head: waiting?.pulled.head ?? meta.base },
    )
    if (!result.ok && result.reason === 'invalid') {
      throw new SyncError(`The server refused this device's history: ${result.message ?? ''}`)
    }
    if (!result.ok) {
      throw new SyncError('Another device synced since this one last did. Sync, then decide again.')
    }
    if (!result.done) throw new SyncError('The server didn’t take the last part')
    const started = result
    // The device numbers what it sent: a server that dropped or merged events would misnumber it.
    if (started.head !== sending) {
      throw new SyncError(`The server kept ${started.head} of ${sending} events: try again`)
    }
    // The new epoch's history is what was sent, numbered 1…n: no need to get it back. Commands
    // committed while the server was busy weren't sent: they stay pending.
    await options.beforeRewrite?.()
    await store.confirmLog(sending, started.epoch, (current) => {
      const remaining = readOutbox(current.outbox).filter((p) => !sent.has(p.runId))
      return {
        outbox: asOutbox(remaining),
        meta: {
          ...current.meta,
          [META]: {
            v: SYNC_META_FORMAT,
            epoch: started.epoch,
            base: started.head,
            head: started.head,
            lastSyncedAt: options.now(),
          },
        },
      }
    })
    epoch = started.epoch
    refused.clear()
    options.onRebased?.()
    if (phase === 'conflicts' || phase === 'rebasing') options.lock.unlock()
    waiting = null
    phase = 'idle'
    return { epochId: started.epoch, backupId: backup.id }
  }

  /**
   * Sends a library's events to the server as a new epoch, replacing whatever it holds (its epoch
   * and head, asked just before each try; retried when another device pushes meanwhile).
   */
  async function uploadLibrary(
    sending: readonly StoredEvent[],
    {
      onProgress,
      signal,
    }: { onProgress?: ((progress: Progress) => void) | undefined; signal?: Signal | undefined },
  ): Promise<{ epoch: string; head: number }> {
    for (let attempt = 0; ; attempt++) {
      // Whatever the server holds now is replaced: its epoch and head, asked just before.
      const now = await server.pull(Number.MAX_SAFE_INTEGER, null)
      const result = await uploadEpoch(
        sending.length,
        async (offset, limit) => sending.slice(offset, offset + limit),
        [],
        { epoch: now.epoch, head: now.head },
        (done) => {
          onProgress?.({ done, total: sending.length })
          if (signal?.aborted) throw new CancelledError()
        },
      )
      if (!result.ok && result.reason === 'invalid') {
        throw new SyncError(`The server refused this library: ${result.message ?? ''}`)
      }
      if (result.ok) {
        if (!result.done) throw new SyncError('The server didn’t take the last part')
        if (result.head !== sending.length) {
          throw new SyncError(
            `The server kept ${result.head} of ${sending.length} events: try again`,
          )
        }
        return { epoch: result.epoch, head: result.head }
      }
      if (attempt + 1 >= MAX_ATTEMPTS) {
        throw new SyncError('The server kept moving; try again')
      }
    }
  }

  /**
   * The library becomes `events` (a library file's, storage.md §11), the current one kept as a
   * backup on this device. With `remote`, on the server first: a new epoch replacing whatever it
   * holds (kept there as a backup, as a restore keeps it), then this device's log is that epoch,
   * confirmed. Without, on this device alone, every event pending: only for a library that never
   * synced with an account (one that did would be left out of step with it). The sync lock is held
   * throughout, so nothing done meanwhile is lost; a library already holding exactly `events`
   * changes nothing.
   */
  async function replaceLibrary(
    events: readonly StoredEvent[],
    remote: boolean,
    {
      progress: onProgress,
      signal,
      keepFiles,
    }: {
      progress?: (progress: Progress) => void
      signal?: Signal
      keepFiles?: () => Promise<void>
    },
  ) {
    // Every check that needs no file first: a refusal here leaves nothing on the device.
    if (phase !== 'idle') throw new SyncError('Finish the sync in progress first')
    if (remote && blocked) throw new SyncError(blocked)
    const meta = await readMeta()
    if (!remote && meta.epoch !== null) {
      throw new SyncError('This library syncs with an account: sign in to replace it')
    }
    options.lock.lock()
    try {
      // What's in the log as the lock is taken: a command already running may still commit after
      // it, and is kept (`rebuild` below).
      const before = await store.logSize()
      // On the account, what the server holds now: the library is the file's only if it's that.
      const onServer = remote ? await server.pull(Number.MAX_SAFE_INTEGER, null) : null
      if (await holdsAlready(events, meta, onServer)) {
        return { replaced: false, events: events.length }
      }
      const backup = await newBackup()
      const sending = events.map((event) => ({ ...event, seq: null }))
      await keepFiles?.()
      const confirmed = remote ? await uploadLibrary(sending, { onProgress, signal }) : null
      if (!remote && signal?.aborted) throw new CancelledError()
      await options.beforeRewrite?.()
      const imported = confirmed
        ? sending.map((event, i) => ({ ...event, seq: i + 1, epoch: confirmed.epoch }))
        : sending
      const build = (keepLate: boolean) => (current: DeviceContents) => {
        // Committed meanwhile: their events stay pending on top, their runs in the outbox (as a
        // force push keeps what it didn't send); without them, they're in the backup.
        const late = keepLate ? current.events.slice(before.events) : []
        const lateRuns = keepLate ? current.outbox.slice(before.outbox.length) : []
        return {
          events: [...imported, ...late.map((event) => ({ ...event, seq: null }))],
          outbox: lateRuns,
          meta: confirmed
            ? {
                ...current.meta,
                [META]: {
                  v: SYNC_META_FORMAT,
                  epoch: confirmed.epoch,
                  base: confirmed.head,
                  head: confirmed.head,
                  lastSyncedAt: options.now(),
                },
              }
            : current.meta,
        }
      }
      try {
        await store.rebuild(build(true), { backup })
      } catch (error) {
        // A late change that can't apply to the imported library: kept in the backup only, so the
        // import (which the server may have taken already) still lands.
        if ((await store.logSize()).events === before.events) throw error
        await store.rebuild(build(false), { backup })
      }
      // This device's clock carries on after every event it now holds.
      for (const event of events) options.clock.receive(event.meta.hlc)
      if (confirmed) epoch = confirmed.epoch
      refused.clear()
      options.onRebased?.()
      return {
        replaced: true,
        events: events.length,
        backupId: backup.id,
        ...(confirmed ? { epochId: confirmed.epoch } : {}),
      }
    } finally {
      options.lock.unlock()
    }
  }

  /**
   * Whether the library holds exactly `events`, in order, with nothing pending (an import run
   * again): on the account (`now`, the server's epoch and head), confirmed in the epoch the server
   * holds, which holds nothing more.
   */
  async function holdsAlready(
    events: readonly StoredEvent[],
    meta: SyncMeta,
    now: { epoch: string; head: number } | null,
  ) {
    const { events: count, outbox } = await store.logSize()
    if (count !== events.length || outbox.length > 0) return false
    if (now && (meta.epoch !== now.epoch || now.head !== count || meta.base !== count)) return false
    for (let offset = 0; offset < count; offset += 1000) {
      const page = await store.log({ offset, limit: 1000 })
      for (const [i, event] of page.entries()) {
        const expected = events[offset + i]!
        if (event.id !== expected.id || (now ? event.seq === null : event.seq !== null)) {
          return false
        }
      }
    }
    return true
  }

  return {
    run(): Promise<SyncResult> {
      return exclusive(async () => {
        if ((phase === 'conflicts' || phase === 'awaitingReview') && waiting) {
          const { incoming } = await readPulled(await pendingOf())
          return { status: phase, incoming, reapplied: 0 }
        }
        if (await options.isReviewing())
          throw new SyncError('Sync waits for the review session to end')
        // A blocked sync tries again: the app may have been updated since.
        return guarded(() => cycle(false, 0))
      })
    },

    /** "Apply and reapply mine" on incoming changes held for review. */
    applyIncoming() {
      return exclusive(async () => {
        const { pulled, attempts } = requireWaiting('awaitingReview')
        const result = await guarded(() => rebase(pulled, attempts))
        return {
          incoming: result.incoming,
          reapplied: result.reapplied,
          conflicts: result.status === 'conflicts' ? (waiting?.conflicts.length ?? 0) : 0,
        }
      })
    },

    resolve(conflictId: string, keep: 'mine' | 'theirs') {
      return exclusive(async () => {
        const { conflicts } = requireWaiting('conflicts')
        const conflict = conflicts.find((c) => c.id === conflictId)
        if (!conflict) throw new SyncError(`No conflict ${conflictId}`)
        if (keep === 'mine' && conflict.kind === 'invalid') {
          throw new SyncError(`This change no longer applies (${conflict.reason}): drop it instead`)
        }
        conflict.decision = keep
        const alsoDropped = keep === 'theirs' ? conflict.alsoDrops : []
        if (conflicts.every((c) => c.decision !== null)) await guarded(finish)
        return { alsoDropped }
      })
    },

    resolveAll(keep: 'mine' | 'theirs') {
      return exclusive(async () => {
        const { conflicts } = requireWaiting('conflicts')
        for (const conflict of conflicts) {
          // A change that no longer applies can only be dropped: "keep all mine" leaves it open.
          if (keep === 'mine' && conflict.kind === 'invalid') continue
          conflict.decision ??= keep
        }
        if (conflicts.every((c) => c.decision !== null)) await guarded(finish)
      })
    },

    /** "Reset --hard origin": drops every pending change; local state becomes the server's. */
    discardLocal() {
      return exclusive(discardLocal)
    },

    /** "Push --force": this device's state becomes a new server epoch. */
    overwriteRemote() {
      return exclusive(overwriteRemote)
    },

    /** An imported library replaces this one: on the server too, with `remote` (see above). */
    replaceLibrary(
      events: readonly StoredEvent[],
      {
        remote,
        ...run
      }: {
        remote: boolean
        progress?: (progress: Progress) => void
        signal?: Signal
        keepFiles?: () => Promise<void>
      },
    ) {
      return exclusive(() => replaceLibrary(events, remote, run))
    },
    async status(): Promise<SyncStatus> {
      try {
        const meta = await readMeta()
        if (blocked) throw new SyncError(blocked)
        return {
          state: phase,
          epoch: meta.epoch,
          base: meta.base,
          head: meta.head,
          pending: (await pendingOf()).length,
          lastSyncedAt: meta.lastSyncedAt,
          progress: phase === 'idle' ? null : progress,
        }
      } catch (error) {
        // Unreadable sync data: sync is blocked, and the status says why instead of failing.
        if (!(error instanceof SyncError)) throw error
        const pending = (await store.outbox()).length
        const { v: _v, ...meta } = NO_META
        return { ...meta, state: 'blocked', pending, reason: error.message }
      }
    },

    incoming(syncId?: string): IncomingSummary | null {
      return (syncId ? summaries.find((s) => s.syncId === syncId) : summaries.at(-1)) ?? null
    },

    conflicts(): Conflict[] {
      return phase === 'conflicts' && waiting ? waiting.conflicts.map((c) => ({ ...c })) : []
    },

    /** Last known epoch (read from the store on the first sync after a restart). */
    epoch: () => epoch,

    /** Pending runs that rebases dropped, with why (user's choice, dependency, cancelled undo). */
    dropped: () => droppedRuns.map((d) => ({ ...d })),
  }
}

export type SyncEngine = ReturnType<typeof createSyncEngine>
