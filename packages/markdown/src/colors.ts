/**
 * The colours a card can do without: many Anki decks set a white background and black text (in
 * their note type's CSS, or in styles pasted with their fields), which would draw a white box on a
 * dark theme and a slightly different white on a light one. Keiko leaves those out, so the card
 * takes the theme's paper and ink; colours that mean something (a red word, a yellow highlight)
 * stay.
 */

interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

const named: Record<string, Rgba> = {
  white: { r: 255, g: 255, b: 255, a: 1 },
  whitesmoke: { r: 245, g: 245, b: 245, a: 1 },
  black: { r: 0, g: 0, b: 0, a: 1 },
}

const channel = (part: string) =>
  part.endsWith('%') ? (parseFloat(part) * 255) / 100 : parseFloat(part)
const alpha = (part: string | undefined) =>
  part === undefined ? 1 : part.endsWith('%') ? parseFloat(part) / 100 : parseFloat(part)

/** A CSS colour as RGB and alpha; null for one it doesn't read (other names, `hsl()`, `var()`). */
function parseColor(value: string): Rgba | null {
  const color = value
    .replace(/!\s*important\s*$/i, '')
    .trim()
    .toLowerCase()
  if (named[color]) return named[color]
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(color)?.[1]
  if (hex) {
    const digits = hex.length <= 4 ? [...hex].map((d) => d + d) : hex.match(/../g)!
    const [r, g, b, a = 'ff'] = digits
    return {
      r: parseInt(r!, 16),
      g: parseInt(g!, 16),
      b: parseInt(b!, 16),
      a: parseInt(a, 16) / 255,
    }
  }
  const rgb = /^rgba?\(([^)]*)\)$/.exec(color)?.[1]
  if (!rgb) return null
  const parts = rgb.split(/[\s,/]+/).filter(Boolean)
  if (parts.length < 3 || parts.length > 4) return null
  const [r, g, b] = parts.slice(0, 3).map(channel) as [number, number, number]
  const a = alpha(parts[3])
  return [r, g, b, a].some(Number.isNaN) ? null : { r, g, b, a }
}

/** Grey or nearly: no channel far from the others. */
const neutral = ({ r, g, b }: Rgba) => Math.max(r, g, b) - Math.min(r, g, b) <= 16

/** A white or near-white background (white, #fafafa, whitesmoke). */
export function isPlainBackground(value: string): boolean {
  const color = parseColor(value)
  return color !== null && neutral(color) && Math.min(color.r, color.g, color.b) >= 240
}

/** Black or near-black text (black, #000, #333). */
export function isPlainText(value: string): boolean {
  const color = parseColor(value)
  return color !== null && neutral(color) && Math.max(color.r, color.g, color.b) <= 64
}

/** A colour this can adjust: not a keyword that defers to another, nor a variable. */
const adjustable = (value: string) =>
  !/^\s*(inherit|initial|unset|revert|revert-layer|currentcolor|transparent)\s*$/i.test(value) &&
  !/var\(/i.test(value)

/**
 * Text in an author's colour, kept readable on the theme's paper: its lightness held between the
 * theme's bounds (`--card-ink-l-min`, `--card-ink-l-max`, set by the app's card styles), its hue and
 * chroma kept. Dark blue on a dark theme lifts to a clear blue; pale yellow on a light one darkens.
 * Without the bounds (outside a card), the colour as it was.
 */
export const readableText = (color: string) =>
  `oklch(from ${color.trim()} clamp(var(--card-ink-l-min, 0), l, var(--card-ink-l-max, 1)) c h)`

/** A highlight behind the theme's ink, deep enough for it (`--card-highlight-l-max`). */
export const readableHighlight = (color: string) =>
  `oklch(from ${color.trim()} min(l, var(--card-highlight-l-max, 1)) c h)`

/** The colour declarations of a rule or an inline style, read and rewritten in place. */
export interface ColorDeclarations {
  /** The value, `!important` left out; empty when it isn't set. */
  get(property: string): string
  set(property: string, value: string): void
  remove(property: string): void
}

/** Which of a card's colours fit the theme (a note type's choices, `NoteTypeColors`). */
export interface ColorFit {
  /** A plain white background and black text give way to the theme's paper and ink. */
  paper: boolean
  /** Other text keeps its hue with a lightness that reads on the theme. */
  text: boolean
}

/**
 * A rule's or an element's colours made to fit the theme: with `paper`, a plain white background
 * and black text left out (`isPlainBackground`, `isPlainText`); with `text`, other text kept
 * readable (`readableText`) and a highlight behind the theme's ink deep enough for it
 * (`readableHighlight`). A background set with its own text colour is a pair designed together,
 * and stays as written.
 */
export function themeColors(
  declarations: ColorDeclarations,
  fit: ColorFit = { paper: true, text: true },
) {
  let background = ''
  let backgroundProperty = ''
  for (const property of ['background-color', 'background']) {
    const value = declarations.get(property)
    if (!value) continue
    // `background` counts only as a colour on its own (not an image's fallback).
    if (property === 'background' && parseColor(value) === null && !/^[a-z]+$/i.test(value.trim()))
      continue
    if (isPlainBackground(value)) {
      if (fit.paper) declarations.remove(property)
      continue
    }
    if (adjustable(value)) {
      background = value
      backgroundProperty = property
    }
  }
  const text = declarations.get('color')
  if (background) {
    if (!text && fit.text) declarations.set(backgroundProperty, readableHighlight(background))
    return
  }
  if (!text) return
  if (isPlainText(text)) {
    if (fit.paper) declarations.remove('color')
  } else if (adjustable(text) && fit.text) declarations.set('color', readableText(text))
}

/** An inline style's declarations, split at `;` outside brackets (a `url(data:…;base64,…)`). */
function declarationsOf(style: string): [string, string][] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < style.length; i++) {
    const char = style[i]
    if (char === '(') depth++
    else if (char === ')') depth = Math.max(0, depth - 1)
    else if (char === ';' && depth === 0) {
      parts.push(style.slice(start, i))
      start = i + 1
    }
  }
  parts.push(style.slice(start))
  return parts.flatMap((part) => {
    const colon = part.indexOf(':')
    if (colon === -1) return []
    const property = part.slice(0, colon).trim().toLowerCase()
    const value = part.slice(colon + 1).trim()
    return property && value ? [[property, value] as [string, string]] : []
  })
}

const important = (value: string) => /!\s*important\s*$/i.test(value)
const bare = (value: string) => value.replace(/!\s*important\s*$/i, '').trim()

/**
 * A drawing's fill or stroke fit to the theme: black (or nearly) follows the theme's ink and white
 * its paper (`--card-paper`), with `paper`; another colour stays readable, with `text`.
 */
export function themedPaint(value: string, fit: ColorFit = { paper: true, text: true }): string {
  const flag = important(value) ? ' !important' : ''
  const color = bare(value)
  if (isPlainText(color)) return fit.paper ? `currentColor${flag}` : value
  if (isPlainBackground(color)) return fit.paper ? `var(--card-paper, #fff)${flag}` : value
  return fit.text && parseColor(color) !== null ? `${readableText(color)}${flag}` : value
}

/**
 * An inline style with its colours made to fit the theme (`themeColors`, as `fit` chooses); `color`
 * is the colour a `<font color>` gives, folded in; a drawing's (`paints`) fill and stroke too
 * (`themedPaint`). Empty when nothing's left.
 */
export function themedStyle(style: string, color?: string, fit?: ColorFit, paints = false): string {
  const entries = declarationsOf(style).map(([property, value]): [string, string] =>
    paints && (property === 'fill' || property === 'stroke')
      ? [property, themedPaint(value, fit)]
      : [property, value],
  )
  if (color && !entries.some(([property]) => property === 'color')) entries.push(['color', color])
  const values = new Map(entries.map(([property, value]) => [property, value]))
  themeColors(
    {
      get: (property) => bare(values.get(property) ?? ''),
      set: (property, value) =>
        values.set(property, important(values.get(property) ?? '') ? `${value} !important` : value),
      remove: (property) => values.delete(property),
    },
    fit,
  )
  return [...values].map(([property, value]) => `${property}: ${value}`).join('; ')
}
