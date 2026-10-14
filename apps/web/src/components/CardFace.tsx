import { builtInNoteTypes, renderCard, type NoteType, type ReadTables } from '@keiko/core'
import { fieldToHtml, renderHtml } from '@keiko/markdown'
import { cn } from 'cn'
import { useEffect, useMemo } from 'react'
import { useMedia } from '@/lib/media'
import { useRead } from '@/lib/read'
import { useTheme } from '@/theme/theme'

const builtIns = new Map(builtInNoteTypes.map((type) => [type.id, type]))

/** A note type by id: a built-in one, or the user's (deleted ones too: a card still shows). */
async function noteTypeOf(synced: ReadTables, id: string): Promise<NoteType | undefined> {
  const builtIn = builtIns.get(id)
  if (builtIn) return builtIn
  const row = await synced.get('noteTypes', id)
  return row ? { ...row, builtIn: false } : undefined
}

async function deckPathOf(synced: ReadTables, deckId: string): Promise<string> {
  const names: string[] = []
  for (let deck = await synced.get('decks', deckId); deck;) {
    names.unshift(deck.name)
    deck = deck.parentId ? await synced.get('decks', deck.parentId) : undefined
  }
  return names.join('::')
}

export interface CardFaces {
  /** The question, safe HTML. */
  front: string
  /**
   * The answer: what the back shows after its answer line (`<hr id=answer>`), or, when the back
   * has none, the whole back with `whole` set (Anki shows it as it is).
   */
  back: string
  whole: boolean
  /** The note type's styling, scoped to the card; empty for built-in types (Keiko's design). */
  css: string
}

/**
 * What Anki writes into every note type it makes (`.card`, in every version since 2.1): a plain
 * card in Arial, 20px, centred, black on white. Kept, an imported card would look like that on
 * Keiko's page, a white box in the dark theme; dropped, it takes Keiko's own look. A value
 * someone chose (another font, a colour) stays.
 */
const ankiDefaults: Record<string, string> = {
  'font-family': 'arial',
  'font-size': '20px',
  'line-height': '1.5',
  'text-align': 'center',
  color: 'black',
  'background-color': 'white',
}

/** Removes Anki's default declarations from the `.card` rules of `sheet`, and rules left empty. */
function withoutAnkiDefaults(sheet: CSSStyleSheet) {
  for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
    const rule = sheet.cssRules[i]
    if (!(rule instanceof CSSStyleRule) || rule.selectorText !== '.card') continue
    for (const [property, value] of Object.entries(ankiDefaults)) {
      if (rule.style.getPropertyValue(property).trim().toLowerCase() === value)
        rule.style.removeProperty(property)
    }
    if (rule.style.length === 0) sheet.deleteRule(i)
  }
}

/**
 * Rules of a note type's CSS, each kept to elements inside `scope`, a class, without Anki's
 * defaults. Inside `@scope` a rule never matches the scoping element itself, so the face that
 * takes Anki's classes sits in it.
 */
function scopedCss(css: string, scope: string): string {
  if (!css.trim()) return ''
  const sheet = new CSSStyleSheet()
  // A rule at a time, as the browser serialises them: a stray `}` can't escape the scope.
  sheet.replaceSync(css)
  withoutAnkiDefaults(sheet)
  if (sheet.cssRules.length === 0) return ''
  const rules = [...sheet.cssRules].map((rule) => rule.cssText).join('\n')
  return `@scope (.${scope}) {\n${rules}\n}`
}

/** Splits a back face at its answer line, if it has one at the top level. */
function answerOf(back: string): { html: string; whole: boolean } {
  const template = document.createElement('template')
  template.innerHTML = back
  const nodes = [...template.content.childNodes]
  const line = nodes.findIndex(
    (node) => node instanceof HTMLHRElement && node.id === 'user-content-answer',
  )
  if (line === -1) return { html: back, whole: true }
  const after = document.createElement('div')
  after.append(...nodes.slice(line + 1))
  return { html: after.innerHTML, whole: false }
}

/**
 * A card's faces, rendered from its note and note type; null when it can't be found. Its last
 * read shows at once (`keep`): a card read ahead (`CardPreload`) shows without waiting.
 */
export function useCardFaces(cardId: string | null, scope: string): CardFaces | null | undefined {
  const read = useRead(
    async ({ synced }) => {
      if (!cardId) return null
      const card = await synced.get('cards', cardId)
      const note = card ? await synced.get('notes', card.noteId) : undefined
      const noteType = note ? await noteTypeOf(synced, note.noteTypeId) : undefined
      if (!card || !note || !noteType) return null
      return { card, note, noteType, deckPath: await deckPathOf(synced, card.deckId) }
    },
    [cardId],
    [],
    cardId ? `cardFaces:${cardId}` : undefined,
  )
  // Media named in the card: the files an import put on this device (import.md §2).
  const { resolve: media, version } = useMedia()
  return useMemo(() => {
    if (!read) return read
    const { card, note, noteType, deckPath } = read
    const faces = renderCard({
      noteType,
      values: note.fields,
      slot: card.slot,
      tags: note.tags,
      deckPath,
      flag: card.flag,
      renderField: fieldToHtml,
    })
    const answer = answerOf(renderHtml(faces.back, { media }))
    return {
      front: renderHtml(faces.front, { media }),
      back: answer.html,
      whole: answer.whole,
      css: noteType.builtIn ? '' : scopedCss(noteType.css, scope),
    }
    // `version`: media found since the last render.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `media` reads what `version` counts
  }, [read, scope, version])
}

/** Pictures decoded ahead, kept referenced so the browser keeps them decoded; the oldest go first. */
const decoded = new Map<string, HTMLImageElement>()
const DECODED = 24

/** Decodes the pictures of `html` ahead of showing it. */
function decodePictures(html: string) {
  const template = document.createElement('template')
  template.innerHTML = html
  for (const element of template.content.querySelectorAll('img')) {
    const src = element.getAttribute('src')
    if (!src || decoded.has(src)) continue
    const image = new Image()
    image.src = src
    image.decode().catch(() => decoded.delete(src))
    decoded.set(src, image)
    if (decoded.size > DECODED) decoded.delete(decoded.keys().next().value!)
  }
}

/**
 * Reads a card that comes next ahead of time: its faces (kept for when it shows), its media found
 * on the device, and its pictures decoded. Renders nothing.
 */
export function CardPreload({ cardId, scope }: { cardId: string; scope: string }) {
  const faces = useCardFaces(cardId, scope)
  useEffect(() => {
    if (!faces) return
    decodePictures(faces.front)
    decodePictures(faces.back)
  }, [faces])
  return null
}

/**
 * Rendered card content in a scope of its own: the note type's styles reach only it, and nothing
 * in it can draw outside it. The face inside the scope takes Anki's classes: `.card`, and
 * `.nightMode` in the dark.
 */
export function Face({
  html,
  scope,
  css,
  className,
}: {
  html: string
  /** A class naming the card, for its scoped styles. */
  scope: string
  css: string
  className?: string
}) {
  const dark = useTheme() === 'dark'
  return (
    <>
      {css && <style>{css}</style>}
      <div className={cn(scope, 'contain-paint')}>
        <div
          dir="auto"
          className={cn('card-face card', dark && 'nightMode night_mode', className)}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </>
  )
}
