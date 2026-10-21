import {
  plainLine,
  renderCard,
  type CardRow,
  type DeckRow,
  type NoteRow,
  type NoteType,
  type ReadTables,
  type RenderedCard,
} from '@keiko/core'
import { fieldText, fieldToTextHtml } from '@keiko/markdown'
import { deckPath, noteTypeOf } from './lookup.ts'

/** What reads show of a card's content: its faces, and its note's text for search. */
export interface CardContent extends Omit<RenderedCard, 'question'> {
  note: NoteRow | undefined
  noteType: NoteType | undefined
  /**
   * The question; with `back`, `answer` and the rest, HTML to read as text (`plainText`), not to
   * show: fields' Markdown rendered with its math as written (`fieldToTextHtml`).
   */
  front: string
  /** Its note's field values as plain text, for search. */
  text: string
}

const none = { front: '', back: '', aboveLine: null, answer: '', clozes: [], media: [], text: '' }

/** A note's values as the text each field reads as (`fieldText`), in its note type's order. */
function textsOf(noteType: NoteType, note: NoteRow): { name: string; text: string }[] {
  return noteType.fields.map((field) => ({
    name: field.name,
    text: fieldText(note.fields[field.id] ?? '', field.format),
  }))
}

/**
 * Reads cards' notes and note types (each once) and renders their faces. Reads follow the cards
 * given, never the collection. `textOf` and `fieldsOf` give a card's note text alone, for search
 * (no template rendered); `questionOf` its question as one line of the text it shows, for sorting.
 */
export function cardContents(store: ReadTables, decks: ReadonlyMap<string, DeckRow>) {
  const notes = new Map<string, Promise<NoteRow | undefined>>()
  const types = new Map<string, Promise<NoteType | undefined>>()
  const texts = new Map<string, Promise<{ name: string; text: string }[]>>()
  const noteOf = (id: string) => {
    if (!notes.has(id)) notes.set(id, store.get('notes', id))
    return notes.get(id)!
  }
  const typeOf = (id: string) => {
    if (!types.has(id)) types.set(id, noteTypeOf(store, id))
    return types.get(id)!
  }
  const fieldTexts = (card: CardRow) => {
    if (!texts.has(card.noteId)) {
      texts.set(
        card.noteId,
        (async () => {
          const note = await noteOf(card.noteId)
          const noteType = note ? await typeOf(note.noteTypeId) : undefined
          return note && noteType ? textsOf(noteType, note) : []
        })(),
      )
    }
    return texts.get(card.noteId)!
  }
  /** A card's note fields as plain text, joined: what a text search reads. */
  const textOf = async (card: CardRow): Promise<string> =>
    (await fieldTexts(card))
      .map((field) => field.text)
      .filter(Boolean)
      .join('\n')
  /** A card's note fields as plain text, by name lowercased: what a field search reads. */
  const fieldsOf = async (card: CardRow): Promise<ReadonlyMap<string, string>> =>
    new Map((await fieldTexts(card)).map((field) => [field.name.toLowerCase(), field.text]))
  const contentOf = async (card: CardRow): Promise<CardContent> => {
    const note = await noteOf(card.noteId)
    const noteType = note ? await typeOf(note.noteTypeId) : undefined
    if (!note || !noteType) return { note, noteType, ...none }
    const { question, ...parts } = renderCard({
      noteType,
      values: note.fields,
      slot: card.slot,
      tags: note.tags,
      deckPath: deckPath(decks, card.deckId),
      flag: card.flag,
      renderField: fieldToTextHtml,
    })
    return { note, noteType, front: question, ...parts, text: await textOf(card) }
  }
  /** A card's question as one line of the text it shows (Browse's Front). */
  const questionOf = async (card: CardRow): Promise<string> =>
    plainLine((await contentOf(card)).front)
  return Object.assign(contentOf, { textOf, fieldsOf, questionOf })
}
