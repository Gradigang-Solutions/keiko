import { parseHlc, type JsonValue, type KeikoEvent } from '@keiko/core'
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

export function touchOf(event: KeikoEvent): Touch {
  switch (event.type) {
    case 'SettingChanged':
      return { kind: 'fields', fields: { value: event.data.value } }
    case 'ShortcutChanged':
      return { kind: 'fields', fields: { keys: event.data.keys } }
    case 'CardFieldsUpdated':
    case 'TopicUpdated':
    case 'MaterialUpdated':
      return { kind: 'fields', fields: fieldsOf(event.data) }
    case 'CardMoved':
      return { kind: 'fields', fields: { deckId: event.data.deckId } }
    case 'CardSuspended':
      return { kind: 'fields', fields: { suspended: event.data.suspended } }
    case 'CardBuried':
      return { kind: 'fields', fields: { buriedUntil: event.data.buriedUntil } }
    case 'CardFlagged':
      return { kind: 'fields', fields: { flagged: event.data.flagged } }
    case 'DeckRenamed':
      return { kind: 'fields', fields: { name: event.data.name } }
    case 'DeckColorChanged':
      return { kind: 'fields', fields: { color: event.data.color } }
    case 'DeckMoved':
      return { kind: 'fields', fields: { parentId: event.data.parentId } }
    case 'DeckSettingsUpdated':
      return { kind: 'fields', fields: fieldsOf(event.data.settings, 'settings.') }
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
    case 'CardDeleted':
    case 'DeckDeleted':
    case 'TopicDeleted':
    case 'MaterialRemoved':
    case 'HighlightDeleted':
      return { kind: 'deleted' }
    case 'CardCreated':
    case 'DeckCreated':
    case 'TopicCreated':
    case 'MaterialAdded':
    case 'HighlightCreated':
    case 'ProposalCreated':
      return { kind: 'created' }
    default:
      // Tags (set operations), reviews and interactions (facts), restores, reading position,
      // proposal items, session state: never conflict.
      return { kind: 'none' }
  }
}

const same = (a: JsonValue, b: JsonValue) => JSON.stringify(a) === JSON.stringify(b)

/** What remote events did since the base, per entity. */
function indexRemote(remote: readonly KeikoEvent[]) {
  const values = new Map<string, { value: JsonValue; event: KeikoEvent }>()
  const deleted = new Map<string, KeikoEvent>()
  const changed = new Map<string, KeikoEvent>()
  for (const event of remote) {
    const key = entityKey(event)
    const touch = touchOf(event)
    if (touch.kind === 'deleted') deleted.set(key, event)
    if (touch.kind === 'fields') {
      changed.set(key, event)
      for (const [field, value] of Object.entries(touch.fields))
        values.set(`${key}|${field}`, { value, event })
    }
    if (event.type === 'CardTagsChanged') changed.set(key, event)
    if (event.type.endsWith('Restored')) deleted.delete(key)
  }
  return { values, deleted, changed }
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
  remote: readonly KeikoEvent[],
): Conflict[] {
  const { values, deleted, changed } = indexRemote(remote)
  const conflicts: Conflict[] = []
  for (const command of pending) {
    let found: Conflict | null = null
    for (const event of command.events) {
      const key = entityKey(event)
      const touch = touchOf(event)
      const entity = { kind: event.entity.kind, id: event.entity.id }
      if (touch.kind === 'fields') {
        const deletion = deleted.get(key)
        if (deletion) {
          found = conflict(command, { kind: 'remoteDeleted', entity, theirs: theirsOf(deletion) })
          break
        }
        for (const [field, mine] of Object.entries(touch.fields)) {
          const theirs = values.get(`${key}|${field}`)
          if (!theirs || same(theirs.value, mine)) continue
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
    if (found) conflicts.push(found)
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

/** Entities a command created. */
function created(command: PendingCommand): Set<string> {
  return new Set(command.events.filter((e) => touchOf(e).kind === 'created').map(entityKey))
}

/** Later pending commands that touch something `runId` (or one of them) created. */
export function dependentsOf(pending: readonly PendingCommand[], runId: string): string[] {
  const start = pending.findIndex((command) => command.runId === runId)
  if (start === -1) return []
  const reach = created(pending[start]!)
  const dependents: string[] = []
  for (const command of pending.slice(start + 1)) {
    if (command.events.some((event) => reach.has(entityKey(event)))) {
      dependents.push(command.runId)
      for (const key of created(command)) reach.add(key)
    }
  }
  return dependents
}

/** Entities a command touched, for "is this failure caused by a dropped command?". */
export function entitiesOf(command: PendingCommand): Set<string> {
  return new Set(command.events.map(entityKey))
}
