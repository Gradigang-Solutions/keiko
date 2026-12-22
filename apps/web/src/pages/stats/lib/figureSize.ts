const LATIN = 0.6
const PADDING = 32

const widthOf = (value: string) =>
  [...value].reduce((sum, char) => sum + (char.codePointAt(0)! > 0x2e7f ? 1 : LATIN), 0)

export function figureSize(values: readonly string[], columns: number, alone: boolean): string {
  const longest = Math.max(1, ...values.map(widthOf))
  const room = `(${100 / columns}cqi - ${PADDING + 1}px) / ${longest}`
  return `clamp(12px, min(calc(${room}), ${alone ? '26px' : 'max(17px, 2.9cqi)'}), 26px)`
}
