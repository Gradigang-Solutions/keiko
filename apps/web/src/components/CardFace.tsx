import { colorsOf, renderCard, type CardRow, type NoteRow, type NoteType } from '@keiko/core'
import { fieldToHtml, renderHtml, themeColors as fitColors, type ColorFit } from '@keiko/markdown'
import { cn } from '@keiko/ui-web/lib/utils'
import { useEffect, useMemo, useState } from 'react'
import { useT } from '@/lib/language'
import { useMedia } from '@/lib/media'
import { useQuery } from '@/lib/read'
import { useTheme } from '@/theme/theme'
import { useImageKinds } from './images'
import { useSoundButtons } from './sound'

export interface CardFaces {
  front: string
  /** What follows the answer line (`<hr id=answer>`), or the whole back with `whole` set. */
  back: string
  whole: boolean
  css: string
  autoplay: boolean
}

/**
 * Anki's default `.card` style (every version since 2.1): dropped, an imported card takes
 * Keiko's look. A value someone chose stays.
 */
const ankiDefaults: Record<string, string> = {
  'font-family': 'arial',
  'font-size': '20px',
  'line-height': '1.5',
  'text-align': 'center',
}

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

const sourceUrl = /url\(\s*(['"]?)(.*?)\1\s*\)/g

function fontFace(rule: CSSFontFaceRule, media: (name: string) => string | null): string | null {
  let missing = false
  const text = rule.cssText.replace(sourceUrl, (whole, _quote: string, src: string) => {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(src)) return whole
    let name = src
    try {
      name = decodeURIComponent(src)
    } catch {
      // Not encoded: the name as written.
    }
    const url = media(name)
    if (!url) missing = true
    return url ? `url("${url}")` : whole
  })
  return missing ? null : text
}

/**
 * Inside `@scope` a rule never matches the scoping element, so the face with Anki's
 * classes sits in it. Fonts stay outside: `@scope` can't hold them.
 */
function scopedCss(
  css: string,
  scope: string,
  fit: ColorFit,
  media: (name: string) => string | null,
): string {
  if (!css.trim()) return ''
  const sheet = new CSSStyleSheet()
  // A rule at a time, as the browser serialises them: a stray `}` can't escape the scope.
  sheet.replaceSync(css)
  withoutAnkiDefaults(sheet.cssRules, (index) => sheet.deleteRule(index), fit)
  const fonts: string[] = []
  const rules: string[] = []
  for (const rule of sheet.cssRules) {
    if (rule instanceof CSSFontFaceRule) {
      const font = fontFace(rule, media)
      if (font) fonts.push(font)
    } else rules.push(rule.cssText)
  }
  const scoped = rules.length > 0 ? `@scope (.${scope}) {\n${rules.join('\n')}\n}` : ''
  return [...fonts, scoped].filter(Boolean).join('\n')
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

export function useCardFaces(cardId: string | null, scope: string): CardFaces | null | undefined {
  const read = useQuery('card.face.get', cardId ? { cardId } : null, [], true)
  const { resolve: media, version } = useMedia()
  const playLabel = useT()('card.playSound')
  return useMemo(
    () => (read ? renderFaces(read, scope, media, playLabel) : read),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `media` reads what `version` counts
    [read, scope, version, playLabel],
  )
}

/** Kept referenced so the browser keeps them decoded; the oldest go first. */
const decoded = new Map<string, HTMLImageElement>()
const DECODED = 24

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

export function CardPreload({ cardId, scope }: { cardId: string; scope: string }) {
  const faces = useCardFaces(cardId, scope)
  useEffect(() => {
    if (!faces) return
    decodePictures(faces.front)
    decodePictures(faces.back)
  }, [faces])
  return null
}

export type Platform = 'win' | 'mac' | 'linux' | 'mobile'

const agent = navigator.userAgent
const android = /Android/.test(agent)
// iPadOS asks for desktop pages, as a Mac with a touch screen.
const ios =
  /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)

/** From the system, not the window's width: a narrow window on a Mac is still a Mac. */
export const devicePlatform: Platform =
  android || ios
    ? 'mobile'
    : /Windows/.test(agent)
      ? 'win'
      : /Mac OS X|Macintosh/.test(agent)
        ? 'mac'
        : 'linux'

/** Anki's platform classes, which note types style by (`.mac .japanese`). */
function platformClasses(platform: Platform): string {
  if (platform === 'mobile') return android ? 'mobile android' : 'mobile'
  return { win: 'win isWin', mac: 'mac isMac', linux: 'linux isLin' }[platform]
}

export function Face({
  html,
  scope,
  css,
  className,
  platform = devicePlatform,
  fill = false,
}: {
  html: string
  scope: string
  css: string
  className?: string
  platform?: Platform
  /** `.card` spans the column, so a note type can centre its content, as in Anki. */
  fill?: boolean
}) {
  const dark = useTheme() === 'dark'
  const [face, setFace] = useState<HTMLDivElement | null>(null)
  useSoundButtons(face)
  useImageKinds(face, html)
  return (
    <>
      {css && <style>{css}</style>}
      <div className={cn(scope, 'contain-paint', fill && 'flex flex-1 flex-col')}>
        <div
          ref={setFace}
          dir="auto"
          className={cn(
            'card-face card',
            platformClasses(platform),
            dark && 'nightMode night_mode',
            fill && 'flex-1',
            className,
          )}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </>
  )
}
