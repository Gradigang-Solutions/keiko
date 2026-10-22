import type { CommandListItem } from '@keiko/commands'
import type { JsonValue } from '@keiko/core'

export const settingKey = (item: CommandListItem | null | undefined) => item?.setting?.key ?? null

export const isPercent = (item: CommandListItem | null | undefined) =>
  item?.setting?.unit === 'percent'

export const themeKeys = new Set([
  'appearance.theme',
  'appearance.lightTheme',
  'appearance.darkTheme',
])

export const sameValue = (a: JsonValue | undefined, b: JsonValue | undefined) =>
  JSON.stringify(a) === JSON.stringify(b)

export type ValueLabel = (item: CommandListItem, value: JsonValue | undefined) => string

export function typedText(percent: boolean, value: JsonValue | undefined): string {
  if (Array.isArray(value)) return value.join(' ')
  if (percent && typeof value === 'number') return String(Math.round(value * 100))
  return value === undefined || value === null ? '' : String(value)
}

export function typedValue(
  percent: boolean,
  current: JsonValue | undefined,
  text: string,
): JsonValue | undefined {
  const raw = text.trim()
  // Empty would read as 0.
  if (raw === '') return undefined
  if (Array.isArray(current)) return raw.split(/[\s,]+/).filter(Boolean)
  if (typeof current === 'number') {
    const n = Number(raw.replace('%', '').replace(',', '.'))
    return percent && n > 1 ? n / 100 : n
  }
  return raw
}

/** A setting's options whose label holds the filter. */
export const choicesOf = (item: CommandListItem | null, filter: string, label: ValueLabel) =>
  (item?.options ?? []).filter((value) =>
    label(item!, value).toLowerCase().includes(filter.trim().toLowerCase()),
  )

/** The option to highlight first: the current value, else none before typing, else the first. */
export function firstChoice(item: CommandListItem | null, filter: string, label: ValueLabel) {
  const at = choicesOf(item, filter, label).findIndex((value) => sameValue(value, item?.value))
  return at >= 0 ? at : item && !filter.trim() ? -1 : 0
}
