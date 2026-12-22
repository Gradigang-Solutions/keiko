export const logoCards = [
  { top: 6, height: 29, angle: 50, opacity: 0.45, tabOpacity: 0.6 },
  { top: 3, height: 32, angle: 13, opacity: 0.7, tabOpacity: 0.8 },
  { top: 0, height: 35, angle: -8, opacity: 1, tabOpacity: 1 },
]

export const logoTransform = 'translate(32 32) scale(1.13) translate(-16.09 -18.39)'

export const logoTurn = (angle: number) => `rotate(${angle} 16 30)`

export function tabIcon(accent: string, onAccent: string) {
  const cards = logoCards.map(
    ({ top, height, angle, tabOpacity }) =>
      `<g transform="${logoTurn(angle)}">` +
      `<rect x="-1.5" y="${top - 1.5}" width="24" height="${height + 3}" rx="6.5" fill="${accent}"/>` +
      `<rect y="${top}" width="21" height="${height}" rx="5" fill="${onAccent}" opacity="${tabOpacity}"/></g>`,
  )
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    `<rect width="64" height="64" rx="15" fill="${accent}"/>` +
    `<g transform="${logoTransform}">${cards.join('')}</g></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
