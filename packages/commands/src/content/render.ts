import {
  renderCard,
  searchText,
  stripHtml,
  type CardRow,
  type DeckRow,
  type NoteRow,
  type NoteType,
  type ReadTables,
} from '@keiko/core'
import { deckPath, noteTypeOf } from './lookup.ts'

/** What reads show of a card's content: its faces, and its note's text for search. */
export interface CardContent {
  note: NoteRow | undefined
  noteType: NoteType | undefined
  /** Question and answer, as HTML. */
  front: string
  back: string
  /** Its note's field values as plain text, for search. */
  text: string
}

/**
 * Reads cards' notes and note types (each once) and renders their faces. Reads follow the cards
 * given, never the collection. `textOf` gives a card's note text alone, for search: no rendering.
 */
export function cardContents(store: ReadTables, decks: ReadonlyMap<string, DeckRow>) {
  const notes = new Map<string, Promise<NoteRow | undefined>>()
  const types = new Map<string, Promise<NoteType | undefined>>()
  const texts = new Map<string, Promise<string>>()
  const noteOf = (id: string) => {
    if (!notes.has(id)) notes.set(id, store.get('notes', id))
    return notes.get(id)!
  }
  const typeOf = (id: string) => {
    if (!types.has(id)) types.set(id, noteTypeOf(store, id))
    return types.get(id)!
  }
  const textOf = (card: CardRow): Promise<string> => {
    if (!texts.has(card.noteId)) {
      texts.set(
        card.noteId,
        (async () => {
          const note = await noteOf(card.noteId)
          const noteType = note ? await typeOf(note.noteTypeId) : undefined
          return note && noteType ? stripHtml(searchText(noteType, note.fields)) : ''
        })(),
      )
    }
    return texts.get(card.noteId)!
  }
  /** A card's note fields as plain text, by name lowercased: what a field search reads. */
  const fieldsOf = async (card: CardRow): Promise<ReadonlyMap<string, string>> => {
    const note = await noteOf(card.noteId)
    const noteType = note ? await typeOf(note.noteTypeId) : undefined
    if (!note || !noteType) return new Map()
    return new Map(
      noteType.fields.map((field) => [
        field.name.toLowerCase(),
        stripHtml(note.fields[field.id] ?? ''),
      ]),
    )
  }
  const contentOf = async (card: CardRow): Promise<CardContent> => {
    const note = await noteOf(card.noteId)
    const noteType = note ? await typeOf(note.noteTypeId) : undefined
    if (!note || !noteType) return { note, noteType, front: '', back: '', text: '' }
    const faces = renderCard({
      noteType,
      values: note.fields,
      slot: card.slot,
      tags: note.tags,
      deckPath: deckPath(decks, card.deckId),
      flag: card.flag,
    })
    return { note, noteType, ...faces, text: await textOf(card) }
  }
  return Object.assign(contentOf, { textOf, fieldsOf })
}
