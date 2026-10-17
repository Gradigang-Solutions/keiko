import { colorsOf, renderCard, type CardRow, type NoteRow, type NoteType } from '@keiko/core'
import { fieldToHtml, renderHtml, themeColors as fitColors, type ColorFit } from '@keiko/markdown'
import { cn } from 'cn'
import { useEffect, useMemo, useState } from 'react'
import { useT } from '@/lib/language'
import { useMedia } from '@/lib/media'
import { useQuery } from '@/lib/read'
import { useTheme } from '@/theme/theme'
import { useImageKinds } from './images'
import { useSoundButtons } from './sound'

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
 * card in Arial, 20px, centred (black on white, which `themeColors` leaves out wherever it's
 * set). Kept, an imported card would look like that on Keiko's page; dropped, it takes Keiko's
 * own look. A value someone chose (another font) stays.
 */
const ankiDefaults: Record<string, string> = {
  'font-family': 'arial',
  'font-size': '20px',
  'line-height': '1.5',
  'text-align': 'center',
}

/**
 * Removes Anki's default declarations from the `.card` rules of `rules`, and fits every rule's
 * colours to the theme, in `@media` and the like too (`themeColors` in `packages/markdown`: a white
 * background and black text give way to its paper and ink, other text stays readable on it),
 * unless its note type keeps its own. Rules left empty go.
 */
function withoutAnkiDefaults(rules: CSSRuleList, remove: (index: number) => void, fit: ColorFit) {
  for (let i = rules.length - 1; i >= 0; i--) {
    const rule = rules[i]
    if (rule instanceof CSSGroupingRule) {
      withoutAnkiDefaults(rule.cssRules, (index) => rule.deleteRule(index), fit)
      if (rule.cssRules.length === 0) remove(i)
      continue
    }
    if (!(rule instanceof CSSStyleRule)) continue
    if (rule.selectorText === '.card') {
      for (const [property, value] of Object.entries(ankiDefaults)) {
        if (rule.style.getPropertyValue(property).trim().toLowerCase() === value)
          rule.style.removeProperty(property)
      }
    }
    const { style } = rule
    if (fit.paper || fit.text) {
      fitColors(
        {
          get: (property) => style.getPropertyValue(property).trim(),
          set: (property, value) =>
            style.setProperty(property, value, style.getPropertyPriority(property)),
          remove: (property) => style.removeProperty(property),
        },
        fit,
      )
    }
    if (rule.style.length === 0) remove(i)
  }
}

/**
 * Rules of a note type's CSS, each kept to elements inside `scope`, a class, without Anki's
 * defaults. Inside `@scope` a rule never matches the scoping element itself, so the face that
 * takes Anki's classes sits in it.
 */
function scopedCss(css: string, scope: string, fit: ColorFit): string {
  if (!css.trim()) return ''
  const sheet = new CSSStyleSheet()
  // A rule at a time, as the browser serialises them: a stray `}` can't escape the scope.
  sheet.replaceSync(css)
  withoutAnkiDefaults(sheet.cssRules, (index) => sheet.deleteRule(index), fit)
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

/** What a card's faces are rendered from (`card.face.get`). */
export interface FaceSource {
  card: Pick<CardRow, 'slot' | 'flag'>
  note: Pick<NoteRow, 'fields' | 'tags'>
  noteType: NoteType
  deckPath: string
}

/**
 * A card's faces from its note and note type (one being edited, in Settings → Note types), with
 * media from `media` and the note type's colour choices.
 */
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
  const answer = answerOf(renderHtml(faces.back, options))
  return {
    front: renderHtml(faces.front, options),
    back: answer.html,
    whole: answer.whole,
    css: noteType.builtIn ? '' : scopedCss(noteType.css, scope, colors),
  }
}

/**
 * A card's faces, rendered from its note and note type; null when it can't be found. Its last
 * read shows at once (`keep`): a card read ahead (`CardPreload`) shows without waiting.
 */
export function useCardFaces(cardId: string | null, scope: string): CardFaces | null | undefined {
  const read = useQuery('card.face.get', cardId ? { cardId } : null, [], true)
  // Media named in the card: the files an import put on this device (import.md §2).
  const { resolve: media, version } = useMedia()
  const playLabel = useT()('card.playSound')
  return useMemo(
    () => (read ? renderFaces(read, scope, media, playLabel) : read),
    // `version`: media found since the last render.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `media` reads what `version` counts
    [read, scope, version, playLabel],
  )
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
  const [face, setFace] = useState<HTMLDivElement | null>(null)
  useSoundButtons(face)
  useImageKinds(face, html)
  return (
    <>
      {css && <style>{css}</style>}
      <div className={cn(scope, 'contain-paint')}>
        <div
          ref={setFace}
          dir="auto"
          className={cn('card-face card', dark && 'nightMode night_mode', className)}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </>
  )
}
