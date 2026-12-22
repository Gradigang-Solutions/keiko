import type { Theme, ThemeLogo } from './theme.ts'

const channels = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number, number]

const mix = (color: string, share: number, base: string) => {
  const under = channels(base)
  const mixed = channels(color).map((value, i) =>
    Math.round(value * share + under[i]! * (1 - share))
      .toString(16)
      .padStart(2, '0'),
  )
  return `#${mixed.join('')}`
}

const brightness = (hex: string) => {
  const [red, green, blue] = channels(hex)
  return red * 0.299 + green * 0.587 + blue * 0.114
}

const fading = (tile: string, front: string) => ({
  tile,
  front,
  middle: mix(front, 0.75, tile),
  back: mix(front, 0.5, tile),
})

export function logoOf({ mode, colors, logo }: Pick<Theme, 'mode' | 'colors' | 'logo'>): ThemeLogo {
  if (logo) return logo
  const { accent, onAccent, ink1, surface } = colors
  if (brightness(onAccent) > brightness(accent)) {
    return { ...fading(accent, onAccent), edge: 'transparent' }
  }
  return mode === 'dark'
    ? { ...fading(surface, ink1), back: accent, edge: mix(ink1, 0.22, surface) }
    : { ...fading(ink1, surface), back: accent, edge: 'transparent' }
}
