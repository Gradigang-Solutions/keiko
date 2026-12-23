import { logoOf } from './logo.ts'
import type { Theme } from './theme.ts'

export { buildLogo, iconLogos, logoCards, logoOf, type Build } from './logo.ts'
export * from './theme.ts'
export * from './themes/index.ts'

const kebab = (name: string) => name.replaceAll(/[A-Z0-9]/g, (c) => `-${c.toLowerCase()}`)

/** Soft accent tints are mixed in CSS (`--accent-soft`). */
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
  variables['--due-reviews'] = theme.dueReviews ?? colors.ink1
  for (const [name, value] of Object.entries(logoOf(theme))) variables[`--logo-${name}`] = value
  variables['--drawing-invert'] = String(theme.drawingInvert)
  return variables
}
