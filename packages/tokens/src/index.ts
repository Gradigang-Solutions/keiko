import type { Theme } from './theme.ts'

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
  const cards = (percent: number) =>
    `color-mix(in srgb, ${colors.onAccent} ${percent}%, ${colors.accent})`
  variables['--logo-tile'] = theme.logo?.tile ?? colors.accent
  variables['--logo-edge'] = theme.logo?.edge ?? 'transparent'
  variables['--logo-front'] = theme.logo?.front ?? colors.onAccent
  variables['--logo-middle'] = theme.logo?.middle ?? cards(70)
  variables['--logo-back'] = theme.logo?.back ?? cards(45)
  variables['--drawing-invert'] = String(theme.drawingInvert)
  return variables
}
