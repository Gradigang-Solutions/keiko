import { topicLineage } from '../domain/topics.ts'
import { parseHlc } from '../hlc.ts'
import { defineProjection } from './define.ts'
import type { KeikoEvent } from '../events/catalog.ts'
import type { CardRow, NoteRow, Row, WriteTables } from './tables.ts'

/** Applies `change` to an existing row; events for unknown rows are ignored. */
async function patch<T extends 'noteTypes' | 'notes' | 'cards' | 'decks' | 'presets' | 'topics'>(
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

export const noteTypesProjection = defineProjection({
  name: 'noteTypes',
  version: 1,
  tables: ['noteTypes'],
  handles: ['NoteTypeCreated', 'NoteTypeRestored', 'NoteTypeDeleted', 'NoteTypeUpdated'],
  async apply(event, tables) {
    const id = event.entity.id
    switch (event.type) {
      case 'NoteTypeCreated':
      case 'NoteTypeRestored':
        return tables.put('noteTypes', { id, deleted: false, ...event.data.noteType })
      case 'NoteTypeDeleted':
        return tables.put('noteTypes', { id, deleted: true, ...event.data.noteType })
      case 'NoteTypeUpdated':
        return patch(tables, 'noteTypes', id, () => fieldsOf(event.data))
    }
  },
})

/** Tags are a set: kept sorted so the result doesn't depend on the order of changes. */
function retag(tags: readonly string[], add: readonly string[], remove: readonly string[]) {
  return [...new Set([...tags.filter((tag) => !remove.includes(tag)), ...add])].toSorted()
}

type CardMade = Extract<KeikoEvent, { type: 'CardCreated' | 'CardRestored' }>

/** A card made (or made again), from what was there before and its note. */
function cardOf(
  event: CardMade,
  existing: CardRow | undefined,
  note: NoteRow | undefined,
): CardRow {
  // An imported card keeps its source's new-card order; a restored one keeps its own.
  const order = event.type === 'CardCreated' ? event.data.order : existing?.order
  return {
    id: event.entity.id,
    deleted: false,
    ...(order ? { order } : {}),
    // A restored card keeps when it was made; one made again starts over.
    createdHlc:
      event.type === 'CardRestored' ? (existing?.createdHlc ?? event.meta.hlc) : event.meta.hlc,
    createdPosition:
      event.type === 'CardCreated' ? event.data.position : (existing?.createdPosition ?? 0),
    tags: note?.tags ?? [],
    ...event.data.card,
  }
}

/**
 * Notes and their cards, in one projection: a card keeps a copy of its note's tags (topic reads
 * and stats read cards alone), which this keeps in step. A deleted card keeps the tags it had, so
 * its reviews still count where it was.
 */
export const notesProjection = defineProjection({
  name: 'notes',
  version: 2,
  tables: ['notes', 'cards'],
  handles: [
    'NoteCreated',
    'NoteRestored',
    'NoteDeleted',
    'NoteFieldsUpdated',
    'NoteTagsChanged',
    'NoteRetyped',
    'CardCreated',
    'CardRestored',
    'CardDeleted',
    'CardSlotChanged',
    'CardMoved',
    'CardSuspended',
    'CardBuried',
    'CardFlagged',
  ],
  async apply(event, tables) {
    const id = event.entity.id
    switch (event.type) {
      case 'NoteCreated':
      case 'NoteRestored':
        return tables.put('notes', { id, deleted: false, ...event.data.note })
      case 'NoteDeleted':
        return tables.put('notes', { id, deleted: true, ...event.data.note })
      case 'NoteFieldsUpdated':
        return patch(tables, 'notes', id, (row) => ({
          fields: { ...row.fields, ...event.data.fields },
        }))
      case 'NoteRetyped':
        return patch(tables, 'notes', id, () => ({
          noteTypeId: event.data.noteTypeId,
          fields: event.data.fields,
        }))
      case 'NoteTagsChanged': {
        const { add, remove } = event.data
        await patch(tables, 'notes', id, (row) => ({ tags: retag(row.tags, add, remove) }))
        for (const card of await tables.where('cards', 'noteId', id)) {
          if (!card.deleted)
            await tables.put('cards', { ...card, tags: retag(card.tags, add, remove) })
        }
        return
      }
      case 'CardCreated':
      case 'CardRestored': {
        const existing = await tables.get('cards', id)
        const note = await tables.get('notes', event.data.card.noteId)
        return tables.put('cards', cardOf(event, existing, note))
      }
      case 'CardDeleted': {
        const existing = await tables.get('cards', id)
        return tables.put('cards', {
          id,
          deleted: true,
          ...(existing?.order ? { order: existing.order } : {}),
          createdHlc: existing?.createdHlc ?? event.meta.hlc,
          createdPosition: existing?.createdPosition ?? 0,
          tags: existing?.tags ?? [],
          ...event.data.card,
        })
      }
      case 'CardSlotChanged':
        return patch(tables, 'cards', id, () => ({ slot: event.data.slot }))
      case 'CardMoved':
        return patch(tables, 'cards', id, () => ({ deckId: event.data.deckId }))
      case 'CardSuspended':
        return patch(tables, 'cards', id, () => ({ suspended: event.data.suspended }))
      case 'CardBuried':
        return patch(tables, 'cards', id, () => ({ buriedUntil: event.data.buriedUntil }))
      case 'CardFlagged':
        return patch(tables, 'cards', id, () => ({ flag: event.data.flag }))
    }
  },
  // An import's notes and cards: what was there read in one go, each row made in turn.
  async applyBatch(rows, tables) {
    const notes = new Map<string, NoteRow>()
    const cards = new Map<string, CardRow>()
    const made = rows.filter((row) => row.type === 'CardCreated' || row.type === 'CardRestored')
    const cardIds = made.map((row) => row.entity.id)
    const noteIds = [...new Set(made.map((row) => row.data.card.noteId))]
    const storedCards = new Map(
      (await tables.getMany('cards', cardIds)).map((card, i) => [cardIds[i]!, card]),
    )
    const storedNotes = new Map(
      (await tables.getMany('notes', noteIds)).map((note, i) => [noteIds[i]!, note]),
    )
    for (const row of rows) {
      const id = row.entity.id
      if (row.type === 'NoteCreated' || row.type === 'NoteRestored') {
        notes.set(id, { id, deleted: false, ...row.data.note })
      } else if (row.type === 'CardCreated' || row.type === 'CardRestored') {
        const noteId = row.data.card.noteId
        const note = notes.get(noteId) ?? storedNotes.get(noteId)
        cards.set(id, cardOf(row, cards.get(id) ?? storedCards.get(id), note))
      }
    }
    await tables.putMany('notes', [...notes.values()])
    await tables.putMany('cards', [...cards.values()])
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
    'DeckPresetSet',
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
      case 'DeckPresetSet':
        return patch(tables, 'decks', id, () => ({ presetId: event.data.presetId }))
    }
  },
})

export const presetsProjection = defineProjection({
  name: 'presets',
  version: 1,
  tables: ['presets'],
  handles: [
    'PresetCreated',
    'PresetRestored',
    'PresetDeleted',
    'PresetRenamed',
    'PresetSettingsUpdated',
  ],
  async apply(event, tables) {
    const id = event.entity.id
    switch (event.type) {
      case 'PresetCreated':
      case 'PresetRestored':
        return tables.put('presets', { id, deleted: false, ...event.data.preset })
      case 'PresetDeleted':
        return tables.put('presets', { id, deleted: true, ...event.data.preset })
      case 'PresetRenamed':
        return patch(tables, 'presets', id, () => ({ name: event.data.name }))
      case 'PresetSettingsUpdated':
        return patch(tables, 'presets', id, (row) => ({
          settings: { ...row.settings, ...defined(event.data.settings) },
        }))
    }
  },
})

/**
 * Marks topics changed at `at`: those with these paths and the topics above them (a note tagged
 * `a::b` counts toward `a`), or with these ids.
 */
async function touchTopics(
  tables: WriteTables,
  at: number,
  { paths = [], ids = [] }: { paths?: readonly string[]; ids?: readonly (string | undefined)[] },
) {
  const rows = [
    ...(
      await Promise.all(
        [...new Set(paths.flatMap(topicLineage))].map((path) =>
          tables.where('topics', 'path', path),
        ),
      )
    ).flat(),
    ...(await Promise.all(ids.map((id) => (id ? tables.get('topics', id) : undefined)))),
  ]
  for (const row of rows) {
    if (row && row.updatedAt < at) await tables.put('topics', { ...row, updatedAt: at })
  }
}

export const topicsProjection = defineProjection({
  name: 'topics',
  version: 3,
  tables: ['topics'],
  handles: [
    'TopicCreated',
    'TopicRestored',
    'TopicDeleted',
    'TopicUpdated',
    'TopicRenamed',
    'TopicPinned',
    // When a topic last changed: its notes' and its material's changes count too.
    'NoteCreated',
    'NoteDeleted',
    'NoteRestored',
    'NoteFieldsUpdated',
    'NoteTagsChanged',
    'NoteRetyped',
    'MaterialAdded',
    'MaterialRemoved',
    'MaterialRestored',
    'MaterialUpdated',
  ],
  async apply(event, tables) {
    const id = event.entity.id
    const at = parseHlc(event.meta.hlc).ms
    switch (event.type) {
      case 'TopicCreated':
      case 'TopicRestored':
        return tables.put('topics', { id, deleted: false, updatedAt: at, ...event.data.topic })
      case 'TopicDeleted':
        return tables.put('topics', {
          id,
          deleted: true,
          updatedAt: at,
          ...event.data.topic,
          description: null,
          summary: null,
        })
      case 'TopicUpdated':
        return patch(tables, 'topics', id, () => ({ ...fieldsOf(event.data), updatedAt: at }))
      case 'TopicRenamed':
        return patch(tables, 'topics', id, () => ({ path: event.data.path, updatedAt: at }))
      case 'TopicPinned':
        return patch(tables, 'topics', id, () => ({ pinned: event.data.pinned }))
      case 'NoteCreated':
      case 'NoteDeleted':
      case 'NoteRestored':
        return touchTopics(tables, at, { paths: event.data.note.tags })
      case 'NoteFieldsUpdated':
      case 'NoteRetyped':
        return touchTopics(tables, at, { paths: (await tables.get('notes', id))?.tags ?? [] })
      case 'NoteTagsChanged':
        return touchTopics(tables, at, { paths: [...event.data.add, ...event.data.remove] })
      case 'MaterialAdded':
      case 'MaterialRemoved':
      case 'MaterialRestored':
        return touchTopics(tables, at, { ids: [event.data.material.topicId] })
      case 'MaterialUpdated':
        return touchTopics(tables, at, {
          ids: [
            event.data.topicId,
            event.data.previous.topicId,
            (await tables.get('materials', id))?.topicId,
          ],
        })
    }
  },
  // An import's notes: each topic they reach touched once, at the latest of them.
  async applyBatch(rows, tables) {
    const latest = new Map<string, number>()
    for (const row of rows) {
      if (row.type !== 'NoteCreated' && row.type !== 'NoteRestored') continue
      const at = parseHlc(row.meta.hlc).ms
      for (const path of row.data.note.tags.flatMap(topicLineage)) {
        latest.set(path, Math.max(latest.get(path) ?? -Infinity, at))
      }
    }
    const paths = [...latest.keys()]
    const found = await tables.whereMany('topics', 'path', paths)
    const touched = new Map<string, Row<'topics'>>()
    paths.forEach((path, i) => {
      const at = latest.get(path)!
      for (const topic of found[i]!) {
        const current = touched.get(topic.id) ?? topic
        if (current.updatedAt < at) touched.set(topic.id, { ...current, updatedAt: at })
      }
    })
    await tables.putMany('topics', [...touched.values()])
  },
})
