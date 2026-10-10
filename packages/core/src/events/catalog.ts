import type { z } from 'zod'
import type { EntityKind } from './define.ts'
import * as content from './content.ts'
import * as material from './material.ts'
import * as proposal from './proposal.ts'
import * as review from './review.ts'
import { SettingChanged, ShortcutChanged } from './settings.ts'

/** Every event type Keiko stores. Add new definitions here. */
export const eventCatalog = {
  SettingChanged,
  ShortcutChanged,
  CardCreated: content.CardCreated,
  CardDeleted: content.CardDeleted,
  CardRestored: content.CardRestored,
  CardFieldsUpdated: content.CardFieldsUpdated,
  CardTagsChanged: content.CardTagsChanged,
  CardMoved: content.CardMoved,
  CardSuspended: content.CardSuspended,
  CardBuried: content.CardBuried,
  CardFlagged: content.CardFlagged,
  DeckCreated: content.DeckCreated,
  DeckDeleted: content.DeckDeleted,
  DeckRestored: content.DeckRestored,
  DeckRenamed: content.DeckRenamed,
  DeckColorChanged: content.DeckColorChanged,
  DeckMoved: content.DeckMoved,
  DeckSettingsUpdated: content.DeckSettingsUpdated,
  TopicCreated: content.TopicCreated,
  TopicDeleted: content.TopicDeleted,
  TopicRestored: content.TopicRestored,
  TopicUpdated: content.TopicUpdated,
  TopicRenamed: content.TopicRenamed,
  TopicPinned: content.TopicPinned,
  ReviewRecorded: review.ReviewRecorded,
  ReviewUndone: review.ReviewUndone,
  ReviewInteractionRecorded: review.ReviewInteractionRecorded,
  SessionStarted: review.SessionStarted,
  SessionRevealed: review.SessionRevealed,
  SessionEnded: review.SessionEnded,
  MaterialAdded: material.MaterialAdded,
  MaterialRemoved: material.MaterialRemoved,
  MaterialRestored: material.MaterialRestored,
  MaterialUpdated: material.MaterialUpdated,
  ReadingPositionSet: material.ReadingPositionSet,
  HighlightCreated: material.HighlightCreated,
  HighlightDeleted: material.HighlightDeleted,
  HighlightRestored: material.HighlightRestored,
  HighlightNoteUpdated: material.HighlightNoteUpdated,
  HighlightCardLinked: material.HighlightCardLinked,
  ProposalCreated: proposal.ProposalCreated,
  ProposalItemAdded: proposal.ProposalItemAdded,
  ProposalItemStatusChanged: proposal.ProposalItemStatusChanged,
  ProposalItemUpdated: proposal.ProposalItemUpdated,
  ProposalStatusChanged: proposal.ProposalStatusChanged,
} as const

export type EventType = keyof typeof eventCatalog
export type EventData<T extends EventType> = z.infer<(typeof eventCatalog)[T]['schema']>

/** Who calls a command. */
export const actors = ['user', 'shortcut', 'palette', 'ai', 'mcp'] as const
export type Actor = (typeof actors)[number]

export interface EntityRef {
  kind: EntityKind
  id: string
}

/** Audit trail: who changed what, from where, through which interface. */
export interface EventMeta {
  commandId: string
  /** Groups the events of one command run (one undo step). */
  commandRunId: string
  actor: Actor
  deviceId: string
  /** HLC timestamp of the command run (see `hlc.ts`). */
  hlc: string
  /** Set when the change was applied from an AI proposal. */
  proposalId?: string
}

export interface KeikoEventOf<T extends EventType> {
  id: string
  /** Server-assigned position in the user's stream; `null` until the server accepts the event. */
  seq: number | null
  /** History generation (see sync.md §8). */
  epoch: string
  type: T
  version: number
  entity: EntityRef
  data: EventData<T>
  meta: EventMeta
}

/** Any event, as a union discriminated on `type`. */
export type KeikoEvent = { [T in EventType]: KeikoEventOf<T> }[EventType]

/** An event as read from storage or the network: possibly an older version, not yet validated. */
export type StoredEvent = Omit<KeikoEvent, 'type' | 'data'> & { type: string; data: unknown }

export class EventValidationError extends Error {
  override name = 'EventValidationError'
}

export function isEventType(type: string): type is EventType {
  return Object.hasOwn(eventCatalog, type)
}

/** Checks a new event against its definition: known type, current version, valid data. */
export function validateEvent(event: StoredEvent): KeikoEvent {
  if (!isEventType(event.type)) throw new EventValidationError(`Unknown event type: ${event.type}`)
  const definition = eventCatalog[event.type]
  if (event.version !== definition.version) {
    throw new EventValidationError(
      `${event.type} is version ${event.version}, expected ${definition.version}`,
    )
  }
  if (event.entity.kind !== definition.entity) {
    throw new EventValidationError(
      `${event.type} is about a ${definition.entity}, got ${event.entity.kind}`,
    )
  }
  const parsed = definition.schema.safeParse(event.data)
  if (!parsed.success) {
    throw new EventValidationError(`Invalid ${event.type} data: ${parsed.error.message}`)
  }
  return { ...event, data: parsed.data } as KeikoEvent
}

/**
 * Whether this app can read a stored event: a known type at a version it has (older versions
 * are upcast). A newer one means the app needs an update.
 */
export function isReadableEvent(event: Pick<StoredEvent, 'type' | 'version'>): boolean {
  return isEventType(event.type) && event.version <= eventCatalog[event.type].version
}

/** Brings a stored event up to its current version, then validates it. History is never rewritten. */
export function upcastEvent(event: StoredEvent): KeikoEvent {
  if (!isEventType(event.type)) throw new EventValidationError(`Unknown event type: ${event.type}`)
  const definition = eventCatalog[event.type]
  if (event.version > definition.version) {
    throw new EventValidationError(
      `${event.type} version ${event.version} is newer than this app supports`,
    )
  }
  let data = event.data
  for (let version = event.version; version < definition.version; version++) {
    const upcaster = definition.upcasters[version]
    if (!upcaster) throw new EventValidationError(`No upcaster for ${event.type} v${version}`)
    data = upcaster(data)
  }
  return validateEvent({ ...event, version: definition.version, data })
}
