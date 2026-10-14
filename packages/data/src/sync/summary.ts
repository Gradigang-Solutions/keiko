import type { JsonValue, KeikoEvent } from '@keiko/core'

export type ChangeSource =
  | { kind: 'device'; deviceId: string }
  /** Changes applied from a proposal (the AI or MCP proposed them, someone accepted). */
  | { kind: 'proposal'; deviceId: string; proposalId: string }

export interface FieldChange {
  field: string
  before: JsonValue
  after: JsonValue
}

export interface SourceSummary {
  source: ChangeSource
  from: number
  to: number
  reviews: { deckId: string | null; count: number }[]
  notes: {
    created: number
    /** Field changes by field id. */
    edited: { noteId: string; fields: FieldChange[] }[]
    retagged: number
    deleted: number
  }
  cards: {
    created: number
    moved: number
    suspended: number
    deleted: number
    /** Reset to new. */
    forgotten: number
    /** Given a new due date. */
    rescheduled: number
  }
  topics: { created: number; renamed: { topicId: string; before: string; after: string }[] }
  material: { added: number; removed: number }
  decks: { created: number; changed: { deckId: string; fields: FieldChange[] }[] }
  settings: { key: string; before: JsonValue; after: JsonValue }[]
}

export interface IncomingSummary {
  syncId: string
  at: number
  incoming: number
  reapplied: number
  sources: SourceSummary[]
}

function emptySummary(source: ChangeSource, at: number): SourceSummary {
  return {
    source,
    from: at,
    to: at,
    reviews: [],
    notes: { created: 0, edited: [], retagged: 0, deleted: 0 },
    cards: { created: 0, moved: 0, suspended: 0, deleted: 0, forgotten: 0, rescheduled: 0 },
    topics: { created: 0, renamed: [] },
    material: { added: 0, removed: 0 },
    decks: { created: 0, changed: [] },
    settings: [],
  }
}

function changes(data: Record<string, unknown>): FieldChange[] {
  const previous = (data.previous ?? {}) as Record<string, JsonValue>
  return Object.entries(data)
    .filter(([key, value]) => key !== 'previous' && value !== undefined)
    .map(([field, after]) => ({
      field,
      before: previous[field] ?? null,
      after: after as JsonValue,
    }))
}

/** Groups incoming events by who made them, then by type (screen Y2). */
export function summarizeIncoming(
  events: readonly KeikoEvent[],
  deckOfCard: (cardId: string) => string | null,
  meta: { syncId: string; at: number; reapplied: number },
): IncomingSummary {
  const summary = incomingSummary()
  summary.add(events)
  return summary.result(meta, deckOfCard)
}

/**
 * `summarizeIncoming`, with the events added a page at a time; the reviewed cards' decks are
 * asked for at the end (`cards` lists them).
 */
export function incomingSummary() {
  const bySource = new Map<string, SourceSummary>()
  /** Reviews by source, then card, in the order first seen. */
  const reviewed = new Map<SourceSummary, Map<string, number>>()
  /** Schedule changes by id, with the source that made them: an undo may come from another. */
  const scheduleChanges = new Map<string, { source: SourceSummary; kind: 'forget' | 'due' }>()
  let incoming = 0
  const add = (events: readonly KeikoEvent[]) => {
    incoming += events.length
    for (const event of events) {
      const { deviceId, proposalId } = event.meta
      const source: ChangeSource = proposalId
        ? { kind: 'proposal', deviceId, proposalId }
        : { kind: 'device', deviceId }
      const key = JSON.stringify(source)
      const at = Number(event.meta.hlc.slice(0, 15))
      let s = bySource.get(key)
      if (!s) bySource.set(key, (s = emptySummary(source, at)))
      s.from = Math.min(s.from, at)
      s.to = Math.max(s.to, at)
      const id = event.entity.id
      switch (event.type) {
        case 'ReviewRecorded': {
          let byCard = reviewed.get(s)
          if (!byCard) reviewed.set(s, (byCard = new Map()))
          byCard.set(id, (byCard.get(id) ?? 0) + 1)
          break
        }
        case 'NoteCreated':
          s.notes.created++
          break
        case 'NoteFieldsUpdated': {
          const { fields, previous } = event.data
          s.notes.edited.push({ noteId: id, fields: changes({ ...fields, previous }) })
          break
        }
        case 'NoteTagsChanged':
          s.notes.retagged++
          break
        case 'NoteDeleted':
          s.notes.deleted++
          break
        case 'CardCreated':
          s.cards.created++
          break
        case 'CardMoved':
          s.cards.moved++
          break
        case 'CardSuspended':
          if (event.data.suspended) s.cards.suspended++
          break
        case 'CardDeleted':
          s.cards.deleted++
          break
        // Counted by change, under the source that made it, so an undone change drops out (whoever
        // undid it) and a redone one counts once. Undoing a change from an earlier sync is left
        // out, as undoing a review is.
        case 'ScheduleChanged':
          scheduleChanges.set(event.data.change.changeId, {
            source: s,
            kind: event.data.change.kind,
          })
          break
        case 'ScheduleChangeUndone':
          scheduleChanges.delete(event.data.change.changeId)
          break
        case 'TopicCreated':
          s.topics.created++
          break
        case 'TopicRenamed':
          s.topics.renamed.push({
            topicId: id,
            before: event.data.previous,
            after: event.data.path,
          })
          break
        case 'MaterialAdded':
          s.material.added++
          break
        case 'MaterialRemoved':
          s.material.removed++
          break
        case 'DeckCreated':
          s.decks.created++
          break
        case 'DeckRenamed':
        case 'DeckColorChanged':
        case 'DeckMoved':
          s.decks.changed.push({ deckId: id, fields: changes(event.data) })
          break
        case 'DeckSettingsUpdated':
          s.decks.changed.push({
            deckId: id,
            fields: changes({ ...event.data.settings, previous: event.data.previous }),
          })
          break
        case 'SettingChanged':
          s.settings.push({
            key: event.data.key,
            before: event.data.previous,
            after: event.data.value,
          })
          break
      }
    }
  }
  const cards = () => new Set([...reviewed.values()].flatMap((byCard) => [...byCard.keys()]))
  const result = (
    meta: { syncId: string; at: number; reapplied: number },
    deckOfCard: (cardId: string) => string | null,
  ): IncomingSummary => {
    for (const [s, byCard] of reviewed) {
      for (const [cardId, count] of byCard) {
        const deckId = deckOfCard(cardId)
        const row = s.reviews.find((r) => r.deckId === deckId)
        if (row) row.count += count
        else s.reviews.push({ deckId, count })
      }
    }
    for (const { source, kind } of scheduleChanges.values()) {
      if (kind === 'forget') source.cards.forgotten++
      else source.cards.rescheduled++
    }
    return { ...meta, incoming, sources: [...bySource.values()] }
  }
  return { add, cards, result }
}
