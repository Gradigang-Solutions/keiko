import {
  mediaNamesIn,
  plainLine,
  type CardRow,
  type DeckRow,
  type NoteRow,
  type NoteType,
  type ReadTables,
  type RenderedCard,
} from '@keiko/core'
import { deckPath, noteTypeOf } from './lookup.ts'
import type { Renderer } from './renderer.ts'

interface CardContent extends Omit<RenderedCard, 'question' | 'cut'> {
  note: NoteRow | undefined
  noteType: NoteType | undefined
  /** HTML to read as text, not to show (as are `back`, `answer`…). */
  front: string
  text: string
}

const none = {
  front: '',
  back: '',
  aboveLine: null,
  addedAbove: null,
  answer: '',
  media: [],
  text: '',
}

async function textsOf(renderer: Renderer, noteType: NoteType, note: NoteRow) {
  const texts: { name: string; text: string }[] = []
  for (const { id, name, format } of noteType.fields)
    texts.push({ name, text: await renderer.plain(note.fields[id] ?? '', format) })
  return texts
}

// Reads follow the cards given, never the collection.
export function cardContents(
  store: ReadTables,
  decks: ReadonlyMap<string, DeckRow>,
  renderer: Renderer,
) {
  const notes = new Map<string, Promise<NoteRow | undefined>>()
  const types = new Map<string, Promise<NoteType | undefined>>()
  const texts = new Map<string, Promise<{ name: string; text: string }[]>>()
  const files = new Map<string, Promise<ReadonlyMap<string, readonly string[]>>>()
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
          return note && noteType ? textsOf(renderer, noteType, note) : []
        })(),
      )
    }
    return texts.get(card.noteId)!
  }
  const textOf = async (card: CardRow): Promise<string> =>
    (await fieldTexts(card))
      .map((field) => field.text)
      .filter(Boolean)
      .join('\n')
  const fieldsOf = async (card: CardRow): Promise<ReadonlyMap<string, string>> =>
    new Map((await fieldTexts(card)).map((field) => [field.name.toLowerCase(), field.text]))
  const sourcesOf = async (card: CardRow): Promise<ReadonlyMap<string, string>> => {
    const note = await noteOf(card.noteId)
    const noteType = note ? await typeOf(note.noteTypeId) : undefined
    return new Map(
      note && noteType
        ? noteType.fields.map((field) => [field.name.toLowerCase(), note.fields[field.id] ?? ''])
        : [],
    )
  }
  const filesOf = (card: CardRow): Promise<ReadonlyMap<string, readonly string[]>> => {
    if (!files.has(card.noteId))
      files.set(
        card.noteId,
        sourcesOf(card).then(
          (sources) => new Map([...sources].map(([name, text]) => [name, [...mediaNamesIn(text)]])),
        ),
      )
    return files.get(card.noteId)!
  }
  const contentOf = async (card: CardRow): Promise<CardContent> => {
    const note = await noteOf(card.noteId)
    const noteType = note ? await typeOf(note.noteTypeId) : undefined
    if (!note || !noteType) return { note, noteType, ...none }
    const {
      question,
      cut: _,
      ...parts
    } = await renderer.cardText({
      noteType,
      values: note.fields,
      slot: card.slot,
      tags: note.tags,
      deckPath: deckPath(decks, card.deckId),
      flag: card.flag,
    })
    return { note, noteType, front: question, ...parts, text: await textOf(card) }
  }
  const questionOf = async (card: CardRow): Promise<string> =>
    plainLine((await contentOf(card)).front)
  return Object.assign(contentOf, { textOf, fieldsOf, sourcesOf, filesOf, questionOf })
}
