import { defineProjection } from './define.ts'
import type { Row, WriteTables } from './tables.ts'

/** Applies `change` to an existing row; events for unknown rows are ignored. */
async function patch<T extends 'cards' | 'decks' | 'topics'>(
  tables: WriteTables,
  table: T,
  id: string,
  change: (row: Row<T>) => Partial<Row<T>>,
): Promise<void> {
  const row = await tables.get(table, id)
  if (row) await tables.put(table, { ...row, ...change(row) })
}

type Defined<T> = { [K in keyof T]?: Exclude<T[K], undefined> }

/** Drops `undefined` entries (zod's optional fields), so a patch only sets what changed. */
function defined<T extends object>(value: T): Defined<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Defined<T>
}

/** The fields a field-level event sets, without its `previous` values. */
function fieldsOf<D extends { previous: unknown }>(data: D): Defined<Omit<D, 'previous'>> {
  const { previous: _previous, ...fields } = data
  return defined(fields)
}

export const cardsProjection = defineProjection({
  name: 'cards',
  version: 3,
  tables: ['cards'],
  handles: [
    'CardCreated',
    'CardRestored',
    'CardDeleted',
    'CardFieldsUpdated',
    'CardTagsChanged',
    'CardMoved',
    'CardSuspended',
    'CardBuried',
    'CardFlagged',
  ],
  async apply(event, tables) {
    const id = event.entity.id
    switch (event.type) {
      case 'CardCreated':
        return tables.put('cards', {
          id,
          deleted: false,
          createdHlc: event.meta.hlc,
          createdPosition: event.data.position,
          ...event.data.card,
        })
      case 'CardRestored': {
        const existing = await tables.get('cards', id)
        return tables.put('cards', {
          id,
          deleted: false,
          createdHlc: existing?.createdHlc ?? event.meta.hlc,
          createdPosition: existing?.createdPosition ?? 0,
          ...event.data.card,
        })
      }
      case 'CardDeleted': {
        const existing = await tables.get('cards', id)
        return tables.put('cards', {
          id,
          deleted: true,
          createdHlc: existing?.createdHlc ?? event.meta.hlc,
          createdPosition: existing?.createdPosition ?? 0,
          ...event.data.card,
          // Content goes; the deck and tags stay, so the card's reviews still count in the
          // stats of the deck and topics it had (only live cards' tags are ever retagged).
          front: '',
          back: '',
        })
      }
      case 'CardFieldsUpdated':
        return patch(tables, 'cards', id, () => fieldsOf(event.data))
      case 'CardTagsChanged': {
        const { add, remove } = event.data
        return patch(tables, 'cards', id, (row) => {
          // Tags are a set: kept sorted so the result doesn't depend on the order of changes.
          const kept = row.tags.filter((tag) => !remove.includes(tag))
          return { tags: [...new Set([...kept, ...add])].toSorted() }
        })
      }
      case 'CardMoved':
        return patch(tables, 'cards', id, () => ({ deckId: event.data.deckId }))
      case 'CardSuspended':
        return patch(tables, 'cards', id, () => ({ suspended: event.data.suspended }))
      case 'CardBuried':
        return patch(tables, 'cards', id, () => ({ buriedUntil: event.data.buriedUntil }))
      case 'CardFlagged':
        return patch(tables, 'cards', id, () => ({ flagged: event.data.flagged }))
    }
  },
})

export const decksProjection = defineProjection({
  name: 'decks',
  version: 1,
  tables: ['decks'],
  handles: [
    'DeckCreated',
    'DeckRestored',
    'DeckDeleted',
    'DeckRenamed',
    'DeckColorChanged',
    'DeckMoved',
    'DeckSettingsUpdated',
  ],
  async apply(event, tables) {
    const id = event.entity.id
    switch (event.type) {
      case 'DeckCreated':
      case 'DeckRestored':
        return tables.put('decks', { id, deleted: false, ...event.data.deck })
      case 'DeckDeleted':
        return tables.put('decks', { id, deleted: true, ...event.data.deck })
      case 'DeckRenamed':
        return patch(tables, 'decks', id, () => ({ name: event.data.name }))
      case 'DeckColorChanged':
        return patch(tables, 'decks', id, () => ({ color: event.data.color }))
      case 'DeckMoved':
        return patch(tables, 'decks', id, () => ({ parentId: event.data.parentId }))
      case 'DeckSettingsUpdated':
        return patch(tables, 'decks', id, (row) => ({
          settings: { ...row.settings, ...defined(event.data.settings) },
        }))
    }
  },
})

export const topicsProjection = defineProjection({
  name: 'topics',
  version: 1,
  tables: ['topics'],
  handles: [
    'TopicCreated',
    'TopicRestored',
    'TopicDeleted',
    'TopicUpdated',
    'TopicRenamed',
    'TopicPinned',
  ],
  async apply(event, tables) {
    const id = event.entity.id
    switch (event.type) {
      case 'TopicCreated':
      case 'TopicRestored':
        return tables.put('topics', { id, deleted: false, ...event.data.topic })
      case 'TopicDeleted':
        return tables.put('topics', {
          id,
          deleted: true,
          ...event.data.topic,
          description: null,
          summary: null,
        })
      case 'TopicUpdated':
        return patch(tables, 'topics', id, () => fieldsOf(event.data))
      case 'TopicRenamed':
        return patch(tables, 'topics', id, () => ({ path: event.data.path }))
      case 'TopicPinned':
        return patch(tables, 'topics', id, () => ({ pinned: event.data.pinned }))
    }
  },
})
