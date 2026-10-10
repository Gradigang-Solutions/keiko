import type { CardSnapshot, DeckSnapshot, TopicSnapshot } from '../events/content.ts'
import type { JsonValue } from '../json.ts'

/** Current value of one setting. `id` is the setting key, e.g. `appearance.theme`. */
export interface SettingRow {
  id: string
  value: JsonValue
}

/** A custom shortcut. `id` is the command id; commands without a row use their default keys. */
export interface ShortcutRow {
  id: string
  keys: string
}

/**
 * Deleted entities stay as tombstones (`deleted: true`) so sync can propagate the delete; card
 * tombstones drop their content (review history stays in the log).
 */
export type CardRow = { id: string; deleted: boolean } & CardSnapshot
export type DeckRow = { id: string; deleted: boolean } & DeckSnapshot
export type TopicRow = { id: string; deleted: boolean } & TopicSnapshot

/** Every projection table and its row type. Every row has a string `id`. */
export interface TableRows {
  settings: SettingRow
  shortcuts: ShortcutRow
  cards: CardRow
  decks: DeckRow
  topics: TopicRow
}

export type TableName = keyof TableRows
export type Row<T extends TableName> = TableRows[T]

/** Read access to projection tables. Shared by every storage backend. */
export interface ReadTables {
  get<T extends TableName>(table: T, id: string): Promise<Row<T> | undefined>
  all<T extends TableName>(table: T): Promise<Row<T>[]>
}

/** Write access, only ever handed to projections while they apply an event. */
export interface WriteTables extends ReadTables {
  put<T extends TableName>(table: T, row: Row<T>): Promise<void>
  delete<T extends TableName>(table: T, id: string): Promise<void>
}
