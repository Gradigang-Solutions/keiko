import type { CommandGroup, CommandListItem, PickerKind, SettingsSection } from '@keiko/commands'
import type { JsonValue } from '@keiko/core'
import type { MessageKey } from '@keiko/i18n'

export type Group = CommandGroup | 'recent' | 'shortcuts'
export const groupTitles: Record<Group, MessageKey> = {
  recent: 'palette.recent',
  navigate: 'palette.navigate',
  create: 'palette.create',
  review: 'palette.review',
  app: 'palette.app',
  sync: 'palette.sync',
  settings: 'screen.settings',
  shortcuts: 'settings.shortcuts',
}
export const groupOrder: Group[] = [
  'recent',
  'create',
  'review',
  'sync',
  'settings',
  'shortcuts',
  'navigate',
  'app',
]

export const settingKey = (item: CommandListItem | null | undefined) => item?.setting?.key ?? null

export const paletteOf = (item: CommandListItem) =>
  item.palette ?? { group: 'app' as const, listed: false }

export const isPercent = (item: CommandListItem | null | undefined) =>
  item?.setting?.unit === 'percent'

export const settingsPages: ReadonlySet<string> = new Set<SettingsSection>([
  'general',
  'review',
  'ai',
  'appearance',
  'sync',
  'connectedApps',
])

export const pickTitles: Partial<Record<string, MessageKey>> = {
  'review.start': 'palette.studyDeck',
}

export interface Picker {
  kind: PickerKind
  title?: MessageKey
}

export const themeKeys = new Set([
  'appearance.theme',
  'appearance.lightTheme',
  'appearance.darkTheme',
])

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

export const searchable = (text: string) => text.toLowerCase().replaceAll(/[\s.:›]+/g, '')

export function fuzzy(text: string, needle: string): { score: number; at: number[] } | null {
  const lower = text.toLowerCase()
  const at: number[] = []
  let from = 0
  let score = 0
  for (const char of needle) {
    const i = lower.indexOf(char, from)
    if (i < 0) return null
    score += i === from ? 3 : 1
    if (i === 0 || ' :'.includes(lower[i - 1]!)) score += 2
    at.push(i)
    from = i + 1
  }
  return { score, at }
}
