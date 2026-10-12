import type { z } from 'zod'

/** Kinds of entities events are about. Each projection is keyed by entity. */
export type EntityKind =
  | 'noteType'
  | 'note'
  | 'card'
  | 'deck'
  | 'preset'
  | 'topic'
  | 'material'
  | 'highlight'
  | 'setting'
  | 'shortcut'
  | 'proposal'
  | 'chat'
  | 'session'
  | 'import'
  | 'media'
  | 'account'

/** Converts event data stored at version `n` to version `n + 1`. */
export type Upcaster = (data: unknown) => unknown

export interface EventDefinition<T extends string = string, S extends z.ZodType = z.ZodType> {
  readonly type: T
  /** Current schema version. Older stored events are upcast to it when read. */
  readonly version: number
  readonly entity: EntityKind
  readonly schema: S
  /** `upcasters[n]` turns version `n` data into version `n + 1`. */
  readonly upcasters: Readonly<Record<number, Upcaster>>
}

/**
 * Declares an event type. Event types are a storage API, stricter than command ids: add new types
 * or fields, never change the meaning of existing ones. Changing the shape means bumping
 * `version` and adding an upcaster from the previous version.
 */
export function defineEvent<const T extends string, S extends z.ZodType>(definition: {
  type: T
  version?: number
  entity: EntityKind
  schema: S
  upcasters?: Record<number, Upcaster>
}): EventDefinition<T, S> {
  return { version: 1, upcasters: {}, ...definition }
}
