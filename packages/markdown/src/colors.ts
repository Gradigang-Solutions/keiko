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

/** Whether a declaration sets a plain colour (`isPlainBackground`, `isPlainText`). */
export function isPlainColor(property: string, value: string): boolean {
  switch (property.trim().toLowerCase()) {
    case 'color':
      return isPlainText(value)
    case 'background':
    case 'background-color':
      return isPlainBackground(value)
    default:
      return false
  }
}

/** An inline style without its plain colours (`isPlainColor`); empty when nothing's left. */
export function withoutPlainColors(style: string): string {
  // Split at `;` outside brackets: a `url(data:…;base64,…)` keeps its own.
  const declarations: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < style.length; i++) {
    const char = style[i]
    if (char === '(') depth++
    else if (char === ')') depth = Math.max(0, depth - 1)
    else if (char === ';' && depth === 0) {
      declarations.push(style.slice(start, i))
      start = i + 1
    }
  }
  declarations.push(style.slice(start))
  return declarations
    .filter((declaration) => {
      const colon = declaration.indexOf(':')
      if (colon === -1) return declaration.trim() !== ''
      return !isPlainColor(declaration.slice(0, colon), declaration.slice(colon + 1))
    })
    .map((declaration) => declaration.trim())
    .filter(Boolean)
    .join('; ')
}
