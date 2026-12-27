import { colorsOf, renderCard, type CardRow, type NoteRow, type NoteType } from '@keiko/core'
import { fieldToHtml, renderHtml, type SafeHtml } from '@keiko/markdown'
import { scopedCss } from './scopedCss'

export interface CardFaces {
  front: SafeHtml
  /** What follows the answer line (`<hr id=answer>`), or the whole back with `whole` set. */
  back: SafeHtml
  whole: boolean
  css: string
  autoplay: boolean
}

export interface FaceSource {
  card: Pick<CardRow, 'slot' | 'flag'>
  note: Pick<NoteRow, 'fields' | 'tags'>
  noteType: NoteType
  deckPath: string
}

export function renderFaces(
  { card, note, noteType, deckPath }: FaceSource,
  scope: string,
  media: (name: string) => string | null,
  playLabel: string,
): CardFaces {
  const faces = renderCard({
    noteType,
    values: note.fields,
    slot: card.slot,
    tags: note.tags,
    deckPath,
    flag: card.flag,
    renderField: fieldToHtml,
  })
  const colors = colorsOf(noteType)
  const options = { media, playLabel, colors }
  return {
    front: renderHtml(faces.question, options),
    back: renderHtml(faces.answer, options),
    whole: faces.aboveLine === null,
    css: noteType.builtIn ? '' : scopedCss(noteType.css, scope, colors, media),
    autoplay: noteType.autoplay !== false,
  }
}
