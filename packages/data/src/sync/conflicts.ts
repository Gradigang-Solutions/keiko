import { batchRows, parseHlc, sameJson, type JsonValue, type KeikoEvent } from '@keiko/core'
import type { Conflict, PendingCommand } from './types.ts'

/** What an event does to its entity, for conflict detection (sync.md §4). */
type Touch =
  | { kind: 'fields'; fields: Record<string, JsonValue> }
  | { kind: 'deleted' }
  | { kind: 'created' }
  /** Changes that never conflict: set operations (tags), facts (reviews), records. */
  | { kind: 'none' }

const entityKey = (event: KeikoEvent) => `${event.entity.kind}:${event.entity.id}`

function fieldsOf(data: object, prefix = ''): Record<string, JsonValue> {
  const fields: Record<string, JsonValue> = {}
  for (const [key, value] of Object.entries(data)) {
    if (key === 'previous' || value === undefined) continue
    fields[prefix + key] = value as JsonValue
  }
  return fields
}

type Item = { id: string }

/**
 * What a note-type edit changes: its name and styling, and each field and template by id (null
 * when removed). Edits to different fields or templates don't conflict, as replaying them merges
 * them; two edits to the same one do.
 */
function noteTypeTouch(data: {
  name?: string | undefined
  css?: string | undefined
  fields?: readonly Item[] | undefined
  templates?: readonly Item[] | undefined
  previous: { fields?: readonly Item[] | undefined; templates?: readonly Item[] | undefined }
}): Record<string, JsonValue> {
  const { previous, fields, templates, ...rest } = data
  const touched = fieldsOf(rest)
  const lists = [
    ['fields', fields, previous.fields],
    ['templates', templates, previous.templates],
  ] as const
  for (const [key, next, before] of lists) {
    if (!next) continue
    const old = new Map((before ?? []).map((item) => [item.id, item]))
    const now = new Map(next.map((item) => [item.id, item]))
    for (const id of new Set([...old.keys(), ...now.keys()])) {
      const value = (now.get(id) ?? null) as JsonValue
      if (!sameJson(value, old.get(id) ?? null)) {
        touched[`${key}.${id}`] = value
      }
    }
  }
  return touched
}

/**
 * Preferences that follow the person (sync.md §4): set on two devices, the later change wins,
 * with no conflict to resolve. Synced settings and a topic's pin.
 */
const preferences: ReadonlySet<string> = new Set(['SettingChanged', 'TopicPinned'])

/**
 * Events as conflicts see them: an import batch as the row events it stands for, so a batch
 * conflicts exactly as its rows would.
 */
export const rowsOf = (events: readonly KeikoEvent[]): KeikoEvent[] =>
  events.flatMap((event) => (event.type === 'ImportBatchAdded' ? batchRows(event) : [event]))

export function touchOf(event: KeikoEvent): Touch {
  switch (event.type) {
    case 'SettingChanged':
      return { kind: 'fields', fields: { value: event.data.value } }
    case 'ShortcutChanged':
      return { kind: 'fields', fields: { keys: event.data.keys } }
    case 'NoteTypeUpdated':
      return { kind: 'fields', fields: noteTypeTouch(event.data) }
    case 'TopicUpdated':
    case 'MaterialUpdated':
      return { kind: 'fields', fields: fieldsOf(event.data) }
    case 'NoteFieldsUpdated':
      return { kind: 'fields', fields: fieldsOf(event.data.fields, 'fields.') }
    case 'NoteRetyped':
      return { kind: 'fields', fields: { noteTypeId: event.data.noteTypeId } }
    case 'CardSlotChanged':
      return { kind: 'fields', fields: { slot: event.data.slot } }
    case 'CardMoved':
      return { kind: 'fields', fields: { deckId: event.data.deckId } }
    case 'CardSuspended':
      return { kind: 'fields', fields: { suspended: event.data.suspended } }
    case 'CardBuried':
      return { kind: 'fields', fields: { buriedUntil: event.data.buriedUntil } }
    case 'CardFlagged':
      return { kind: 'fields', fields: { flag: event.data.flag } }
    case 'DeckRenamed':
      return { kind: 'fields', fields: { name: event.data.name } }
    case 'DeckColorChanged':
      return { kind: 'fields', fields: { color: event.data.color } }
    case 'DeckMoved':
      return { kind: 'fields', fields: { parentId: event.data.parentId } }
    case 'DeckSettingsUpdated':
    case 'PresetSettingsUpdated':
      return { kind: 'fields', fields: fieldsOf(event.data.settings, 'settings.') }
    case 'DeckPresetSet':
      return { kind: 'fields', fields: { presetId: event.data.presetId } }
    case 'PresetRenamed':
      return { kind: 'fields', fields: { name: event.data.name } }
    case 'TopicRenamed':
      return { kind: 'fields', fields: { path: event.data.path } }
    case 'TopicPinned':
      return { kind: 'fields', fields: { pinned: event.data.pinned } }
    case 'HighlightNoteUpdated':
      return { kind: 'fields', fields: { note: event.data.note } }
    case 'ProposalItemStatusChanged':
      return { kind: 'fields', fields: { [`item.${event.data.itemId}.status`]: event.data.status } }
    case 'ProposalItemUpdated':
      return { kind: 'fields', fields: { [`item.${event.data.itemId}.params`]: event.data.params } }
    case 'ProposalStatusChanged':
      return { kind: 'fields', fields: { status: event.data.status } }
    // Restoring a deleted copy sets every field of it: an undo of a delete (or "Mine" on one)
    // must meet the normal conflict check, not silently overwrite edits made since.
    case 'NoteTypeRestored':
      return { kind: 'fields', fields: fieldsOf(event.data.noteType) }
    case 'NoteRestored': {
      const { fields, ...note } = event.data.note
      return { kind: 'fields', fields: { ...fieldsOf(note), ...fieldsOf(fields, 'fields.') } }
    }
    case 'CardRestored':
      return { kind: 'fields', fields: fieldsOf(event.data.card) }
    case 'DeckRestored':
      return { kind: 'fields', fields: fieldsOf(event.data.deck) }
    case 'PresetRestored':
      return { kind: 'fields', fields: fieldsOf(event.data.preset) }
    case 'TopicRestored':
      return { kind: 'fields', fields: fieldsOf(event.data.topic) }
    case 'MaterialRestored':
      return { kind: 'fields', fields: fieldsOf(event.data.material) }
    case 'HighlightRestored':
      return { kind: 'fields', fields: fieldsOf(event.data.highlight) }
    case 'NoteTypeDeleted':
    case 'PresetDeleted':
    case 'NoteDeleted':
    case 'CardDeleted':
    case 'DeckDeleted':
    case 'TopicDeleted':
    case 'MaterialRemoved':
    case 'HighlightDeleted':
    case 'MediaRemoved':
      return { kind: 'deleted' }
    case 'NoteTypeCreated':
    case 'PresetCreated':
    case 'NoteCreated':
    case 'CardCreated':
    case 'DeckCreated':
    case 'TopicCreated':
    case 'MaterialAdded':
    case 'HighlightCreated':
    case 'ProposalCreated':
    case 'ImportStarted':
    case 'MediaAdded':
      return { kind: 'created' }
    default:
      // Tags (set operations), reviews and interactions (facts), restores, reading position,
      // proposal items, session state: never conflict.
      return { kind: 'none' }
  }
}

/**
 * What remote events did since the base, per entity, added a page at a time (`add`). With
 * `keys`, only those entities are kept: the ones pending commands touch, all `detectConflicts`
 * looks up, so a long history isn't held.
 */
export function remoteIndex(keys?: ReadonlySet<string>) {
  const values = new Map<string, { value: JsonValue; event: KeikoEvent }>()
  /** Tag changes are set operations with no field value: tracked per note to catch restores. */
  const tagged = new Map<string, KeikoEvent>()
  const deleted = new Map<string, KeikoEvent>()
  const changed = new Map<string, KeikoEvent>()
  const record = (event: KeikoEvent, key: string) => {
    const touch = touchOf(event)
    if (touch.kind === 'deleted') deleted.set(key, event)
    if (touch.kind === 'fields') {
      changed.set(key, event)
      for (const [field, value] of Object.entries(touch.fields))
        values.set(`${key}|${field}`, { value, event })
    }
    if (event.type === 'NoteTagsChanged') {
      changed.set(key, event)
      tagged.set(key, event)
    }
    if (event.type.endsWith('Restored')) {
      deleted.delete(key)
      changed.set(key, event)
      if (touch.kind === 'fields') {
        for (const [field, value] of Object.entries(touch.fields))
          values.set(`${key}|${field}`, { value, event })
      }
    }
  }
  const add = (remote: readonly KeikoEvent[]) => {
    for (const event of rowsOf(remote)) {
      const key = entityKey(event)
      if (keys && !keys.has(key)) continue
      record(event, key)
    }
  }
  return { values, deleted, changed, tagged, add }
}

export type RemoteIndex = ReturnType<typeof remoteIndex>

/** The entities pending commands touch: all a conflict check looks up (see `remoteIndex`). */
export function touchedBy(pending: readonly PendingCommand[]): Set<string> {
  return new Set(pending.flatMap((command) => rowsOf(command.events).map(entityKey)))
}

const theirsOf = (event: KeikoEvent) => ({
  deviceId: event.meta.deviceId,
  actor: event.meta.actor,
  at: parseHlc(event.meta.hlc).ms,
})

function conflict(
  command: PendingCommand,
  fields: Partial<Conflict> & Pick<Conflict, 'kind'>,
): Conflict {
  return {
    id: command.runId,
    commandId: command.commandId,
    entity: null,
    fields: [],
    reason: null,
    theirs: null,
    mine: { at: parseHlc(command.hlc).ms },
    alsoDrops: [],
    decision: null,
    ...fields,
  }
}

/**
 * The pending commands that conflict with remote changes since the base. Everything else
 * reapplies automatically. One conflict per command; `alsoDrops` lists the later commands that
 * build on it.
 */
export function detectConflicts(
  pending: readonly PendingCommand[],
  remote: readonly KeikoEvent[] | RemoteIndex,
): Conflict[] {
  let index: RemoteIndex
  if (Array.isArray(remote)) {
    index = remoteIndex()
    index.add(remote as readonly KeikoEvent[])
  } else index = remote as RemoteIndex
  const { values, deleted, changed, tagged } = index
  const conflicts: Conflict[] = []
  for (const command of pending) {
    let found: Conflict | null = null
    /** A preference set later on another device: this command gives way, unasked. */
    let outdated: Conflict | null = null
    for (const event of rowsOf(command.events)) {
      const key = entityKey(event)
      const touch = touchOf(event)
      const entity = { kind: event.entity.kind, id: event.entity.id }
      // Any change to something deleted remotely, tag changes included (sync.md §4).
      const deletion = deleted.get(key)
      if (deletion && (touch.kind === 'fields' || event.type === 'NoteTagsChanged')) {
        found = conflict(command, { kind: 'remoteDeleted', entity, theirs: theirsOf(deletion) })
        break
      }
      if (touch.kind === 'fields') {
        // A restore sets the whole tag list; tags changed elsewhere since would be overwritten.
        const tagChange = 'tags' in touch.fields ? tagged.get(key) : undefined
        if (tagChange && tagChange.type === 'NoteTagsChanged') {
          found ??= conflict(command, { kind: 'field', entity, theirs: theirsOf(tagChange) })
          found.fields.push({
            field: 'tags',
            mine: touch.fields.tags!,
            theirs: { add: tagChange.data.add, remove: tagChange.data.remove },
          })
        }
        for (const [field, mine] of Object.entries(touch.fields)) {
          if (field === 'tags' && tagChange) continue
          const theirs = values.get(`${key}|${field}`)
          if (!theirs || sameJson(theirs.value, mine)) continue
          if (preferences.has(event.type)) {
            // The later change wins: this one replays over theirs, or gives way to it.
            if (theirs.event.meta.hlc < command.hlc) continue
            outdated ??= conflict(command, {
              kind: 'field',
              entity,
              theirs: theirsOf(theirs.event),
            })
            outdated.fields.push({ field, mine, theirs: theirs.value })
            continue
          }
          found ??= conflict(command, { kind: 'field', entity, theirs: theirsOf(theirs.event) })
          found.fields.push({ field, mine, theirs: theirs.value })
        }
      }
      if (touch.kind === 'deleted' && !deleted.has(key)) {
        const change = changed.get(key)
        if (change) {
          found = conflict(command, { kind: 'localDeleted', entity, theirs: theirsOf(change) })
          break
        }
      }
    }
    // A command replays whole: with a real conflict, its outdated preferences are part of the
    // choice (Mine keeps them too), never replayed over a later change unseen.
    if (found && outdated) found.fields.push(...outdated.fields)
    if (found) conflicts.push(found)
    else if (outdated) conflicts.push({ ...outdated, decision: 'theirs' })
  }
  for (const c of conflicts) c.alsoDrops = dependentsOf(pending, c.id)
  return conflicts
}

/** Every command made on the same device before the history was replaced: one review item each. */
export function epochConflicts(pending: readonly PendingCommand[]): Conflict[] {
  const conflicts = pending.map((command) =>
    conflict(command, { kind: 'epoch', reason: 'Made before the server history was replaced' }),
  )
  for (const c of conflicts) c.alsoDrops = dependentsOf(pending, c.id)
  return conflicts
}

/**
 * Later pending commands that "Theirs" on `runId` may drop with it: those touching something it
 * (or one of them) touched, and undos of it. The replay drops the ones that then fail; the
 * others are kept.
 */
export function dependentsOf(pending: readonly PendingCommand[], runId: string): string[] {
  const start = pending.findIndex((command) => command.runId === runId)
  if (start === -1) return []
  const reach = entitiesOf(pending[start]!)
  const runs = new Set([runId])
  const dependents: string[] = []
  for (const command of pending.slice(start + 1)) {
    const undoesOne = command.undoOf !== undefined && runs.has(command.undoOf)
    if (undoesOne || rowsOf(command.events).some((event) => reach.has(entityKey(event)))) {
      dependents.push(command.runId)
      runs.add(command.runId)
      for (const key of entitiesOf(command)) reach.add(key)
    }
  }
  return dependents
}

/**
 * Changes undone before they were ever pushed: each such run and its undo cancel out, so
 * neither is replayed (an undo would otherwise restore a stale copy over remote changes).
 */
export function cancelledPairs(pending: readonly PendingCommand[]): Set<string> {
  const pendingRuns = new Set(pending.map((p) => p.runId))
  const cancelled = new Set<string>()
  for (const command of pending) {
    if (command.undoOf !== undefined && pendingRuns.has(command.undoOf)) {
      cancelled.add(command.undoOf)
      cancelled.add(command.runId)
    }
  }
  return cancelled
}

export interface ExtraEffect {
  entity: { kind: string; id: string }
  effect: 'deleted' | 'untagged'
  tag?: string
}

/**
 * Deletions and tag removals the replay does that the original run didn't (sync.md §4). With
 * `tagsMove` (topic rename / merge), removals are never untaggings: those commands only remove
 * tags under the source path and always leave the card with the tag at the new path (added, or
 * already there).
 */
export function widenedEffects(
  originalEvents: readonly KeikoEvent[],
  replayedEvents: readonly KeikoEvent[],
  { tagsMove = false }: { tagsMove?: boolean } = {},
): ExtraEffect[] {
  const [original, replayed] = [rowsOf(originalEvents), rowsOf(replayedEvents)]
  const deleted = new Set(original.filter((e) => touchOf(e).kind === 'deleted').map(entityKey))
  const untagged = new Set(
    original.flatMap((e) =>
      e.type === 'NoteTagsChanged' ? e.data.remove.map((tag) => `${entityKey(e)}|${tag}`) : [],
    ),
  )
  const extra: ExtraEffect[] = []
  for (const event of replayed) {
    const entity = { kind: event.entity.kind, id: event.entity.id }
    if (touchOf(event).kind === 'deleted' && !deleted.has(entityKey(event))) {
      extra.push({ entity, effect: 'deleted' })
    }
    if (event.type === 'NoteTagsChanged') {
      if (tagsMove) continue
      for (const tag of event.data.remove) {
        if (!untagged.has(`${entityKey(event)}|${tag}`))
          extra.push({ entity, effect: 'untagged', tag })
      }
    }
  }
  return extra
}

/**
 * What makes two creations the same thing: a topic's path; a deck's name within its parent; a
 * note type's name.
 */
export type NaturalKey =
  | { kind: 'topic'; path: string }
  | { kind: 'deck'; name: string; parentId: string | null }
  | { kind: 'noteType'; name: string }
  | { kind: 'preset'; name: string }

/**
 * Things a run created that its replay didn't: the same thing already exists (made on another
 * device). Returns the local id with its natural key, so the replay can redirect to the
 * existing one.
 */
export function unmadeCreations(
  originalEvents: readonly KeikoEvent[],
  replayedEvents: readonly KeikoEvent[],
): { id: string; key: NaturalKey }[] {
  const [original, replayed] = [rowsOf(originalEvents), rowsOf(replayedEvents)]
  const made = new Set(replayed.filter((e) => touchOf(e).kind === 'created').map(entityKey))
  const unmade: { id: string; key: NaturalKey }[] = []
  for (const event of original) {
    if (made.has(entityKey(event))) continue
    if (event.type === 'TopicCreated') {
      unmade.push({ id: event.entity.id, key: { kind: 'topic', path: event.data.topic.path } })
    }
    if (event.type === 'DeckCreated') {
      const { name, parentId } = event.data.deck
      unmade.push({ id: event.entity.id, key: { kind: 'deck', name, parentId } })
    }
    if (event.type === 'PresetCreated') {
      unmade.push({ id: event.entity.id, key: { kind: 'preset', name: event.data.preset.name } })
    }
    if (event.type === 'NoteTypeCreated') {
      unmade.push({
        id: event.entity.id,
        key: { kind: 'noteType', name: event.data.noteType.name },
      })
    }
  }
  return unmade
}

/** Entities a command touched, for "is this failure caused by a dropped command?". */
export function entitiesOf(command: PendingCommand): Set<string> {
  return new Set(rowsOf(command.events).map(entityKey))
}
