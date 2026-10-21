import { colord, extend, type Plugin, type RgbaColor } from 'colord'
import namesPlugin from 'colord/plugins/names'

// Many Anki decks set a white background and black text, a white box on a dark theme: Keiko leaves
// those out so the card takes the theme's paper and ink; colours that mean something stay.

// Typed as a CommonJS module under nodenext; the ESM build's default export is the plugin.
extend([namesPlugin as unknown as Plugin])

/** Null for one it doesn't read (`var()`, `currentColor`); `transparent` is no colour to theme. */
function parseColor(value: string): RgbaColor | null {
  const color = value
    .replace(/!\s*important\s*$/i, '')
    .trim()
    .toLowerCase()
  if (color === 'transparent') return null
  const parsed = colord(color)
  return parsed.isValid() ? parsed.toRgb() : null
}

const neutral = ({ r, g, b }: RgbaColor) => Math.max(r, g, b) - Math.min(r, g, b) <= 16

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
