const LATIN = 0.6

const widthOf = (value: string) =>
  [...value].reduce((sum, char) => sum + (char.codePointAt(0)! > 0x2e7f ? 1 : LATIN), 0)

export function figureSize(
  values: readonly string[],
  { columns, taken, largest = '26px' }: { columns: number; taken: number; largest?: string },
): string {
  const longest = Math.max(1, ...values.map(widthOf))
  const room = `(${100 / columns}cqi - ${taken}px) / ${longest}`
  return `clamp(12px, min(calc(${room}), ${largest}), 26px)`
}
