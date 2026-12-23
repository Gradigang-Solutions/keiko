import { buildLogo, logoCards, logoOf, type Theme } from '@keiko/tokens'

const ownLogo = buildLogo(import.meta.env.KEIKO_BUILD)

export const withBuildLogo = (theme: Theme): Theme =>
  ownLogo ? { ...theme, logo: ownLogo } : theme

export const logoTransform = 'translate(32 32) scale(1.2) translate(-14.92 -18.39)'

export const logoTurn = (angle: number) => `rotate(${angle} 16 30)`

export function tabIcon(theme: Theme) {
  const logo = logoOf(theme)
  const cards = logoCards.map(
    ({ name, top, height, angle }) =>
      `<g transform="${logoTurn(angle)}">` +
      `<rect x="-1.5" y="${top - 1.5}" width="24" height="${height + 3}" rx="6.5" fill="${logo.tile}"/>` +
      `<rect y="${top}" width="21" height="${height}" rx="5" fill="${logo[name]}"/></g>`,
  )
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    `<rect width="64" height="64" rx="15" fill="${logo.tile}"/>` +
    `<g transform="${logoTransform}">${cards.join('')}</g></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
