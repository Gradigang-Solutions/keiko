/**
 * Design tokens (docs/design/design-system.md), as plain values for every platform: CSS custom
 * properties on web (`cssVariables`), style objects on React Native. No framework code.
 */

import type { Theme } from './theme.ts'

export * from './theme.ts'
export * from './themes/index.ts'
export { themeFromPalette, type Palette } from './palette.ts'

export const fonts = {
  serif: "'Newsreader', Georgia, serif",
  sans: "'Geist', ui-sans-serif, system-ui, sans-serif",
  mono: "'Geist Mono', ui-monospace, monospace",
  logo: "'Noto Serif JP', 'Hiragino Mincho ProN', 'Yu Mincho', serif",
}

/** Spacing steps, px (4 px base). */
export const space = [4, 8, 12, 16, 20, 24, 28, 32, 40] as const

/** Corner radii, px. */
export const radius = {
  kbd: 5,
  nav: 7,
  control: 8,
  grade: 11,
  card: 14,
  dialog: 16,
  mobileCard: 20,
} as const

/** Fixed sizes of the layout, px. */
export const layout = {
  sidebar: 232,
  topBar: 52,
  search: 320,
  newButton: 112,
  content: 1240,
  contentPadding: 28,
  reviewColumn: 640,
  sidePanel: 392,
  pane: 256,
} as const

const kebab = (name: string) => name.replaceAll(/[A-Z0-9]/g, (c) => `-${c.toLowerCase()}`)

/**
 * A theme's CSS custom properties: `--paper`, `--ink-1`, `--accent`, `--deck-blue-tint`,
 * `--drawing-invert`… Soft accent tints are mixed in CSS (`--accent-soft`).
 */
export function cssVariables(theme: Theme): Record<string, string> {
  const { colors } = theme
  const variables: Record<string, string> = {}
  for (const [name, value] of Object.entries(colors)) variables[`--${kebab(name)}`] = value
  variables['--accent-soft'] = `color-mix(in srgb, ${colors.accent} 9%, ${colors.surface})`
  variables['--accent-soft-2'] = `color-mix(in srgb, ${colors.accent} 16%, ${colors.surface})`
  for (const [name, { tint, ink, dot }] of Object.entries(theme.decks)) {
    variables[`--deck-${name}-tint`] = tint
    variables[`--deck-${name}-ink`] = ink
    variables[`--deck-${name}-dot`] = dot
  }
  variables['--drawing-invert'] = String(theme.drawingInvert)
  return variables
}
