// Many Anki decks set a white background and black text, a white box on a dark theme: Keiko leaves
// those out so the card takes the theme's paper and ink; colours that mean something stay.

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

/** Null for one it doesn't read (other names, `hsl()`, `var()`). */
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

const neutral = ({ r, g, b }: Rgba) => Math.max(r, g, b) - Math.min(r, g, b) <= 16

export function isPlainBackground(value: string): boolean {
  const color = parseColor(value)
  return color !== null && neutral(color) && Math.min(color.r, color.g, color.b) >= 240
}

export function isPlainText(value: string): boolean {
  const color = parseColor(value)
  return color !== null && neutral(color) && Math.max(color.r, color.g, color.b) <= 64
}

const adjustable = (value: string) =>
  !/^\s*(inherit|initial|unset|revert|revert-layer|currentcolor|transparent)\s*$/i.test(value) &&
  !/var\(/i.test(value)

/** Lightness held within `--card-ink-l-min`/`-max` (unset outside a card), hue and chroma kept. */
export const readableText = (color: string) =>
  `oklch(from ${color.trim()} clamp(var(--card-ink-l-min, 0), l, var(--card-ink-l-max, 1)) c h)`

export const readableHighlight = (color: string) =>
  `oklch(from ${color.trim()} min(l, var(--card-highlight-l-max, 1)) c h)`

export interface ColorDeclarations {
  /** `!important` left out; empty when unset. */
  get(property: string): string
  set(property: string, value: string): void
  remove(property: string): void
}

export interface ColorFit {
  paper: boolean
  text: boolean
}

/** A background set with its own text colour is a pair designed together, and stays as written. */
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

/** Split at `;` outside brackets (`url(data:…;base64,…)`). */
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

export function themedPaint(value: string, fit: ColorFit = { paper: true, text: true }): string {
  const flag = important(value) ? ' !important' : ''
  const color = bare(value)
  if (isPlainText(color)) return fit.paper ? `currentColor${flag}` : value
  if (isPlainBackground(color)) return fit.paper ? `var(--card-paper, #fff)${flag}` : value
  return fit.text && parseColor(color) !== null ? `${readableText(color)}${flag}` : value
}

/** `color` is a `<font color>`'s, folded in. Empty when nothing's left. */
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
