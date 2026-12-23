import type { Theme, ThemeLogo } from './theme.ts'

export const logoCards = [
  { name: 'back', top: 6, height: 29, angle: 40 },
  { name: 'middle', top: 3, height: 32, angle: 13 },
  { name: 'front', top: 0, height: 35, angle: -8 },
] as const

export const iconLogos = {
  keiko: {
    tile: '#1A1A1F',
    edge: 'transparent',
    front: '#FFFFFF',
    middle: '#CFCFD3',
    back: '#E8492C',
  },
  rc: {
    tile: '#E8492C',
    edge: 'transparent',
    front: '#FFFFFF',
    middle: '#F9CDC4',
    back: '#1A1A1F',
  },
  dev: {
    tile: '#F1F0EC',
    edge: '#D7D6D3',
    front: '#1A1A1F',
    middle: '#8E8E96',
    back: '#E8492C',
  },
} satisfies Record<string, ThemeLogo>

export type Build = keyof typeof iconLogos

export const buildLogo = (build: Build): ThemeLogo | null =>
  build === 'keiko' ? null : iconLogos[build]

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
