import type { CommandListItem, PickerKind } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { groupOf, groupOrder, type Group } from './groups'

export interface Picker {
  kind: PickerKind
  title?: MessageKey
}

/** A command offered: run it, pick what it acts on, or record its shortcut. */
export interface Listed {
  item: CommandListItem
  picker?: Picker
  shortcut?: true
}

export interface Row extends Listed {
  group: Group
  /** The title's letters the typed text matched, to mark. */
  at: number[]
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

const rowOf = (row: Listed, group: Group, at: number[]): Row => ({
  item: row.item,
  group,
  at,
  ...(row.picker ? { picker: row.picker } : {}),
  ...(row.shortcut ? { shortcut: true as const } : {}),
})

/**
 * Typed text ranks the commands by where their location and title match it; without text, the
 * recent commands come first, then each group in order.
 */
export function rankRows(
  all: Listed[],
  text: string,
  recent: readonly string[],
  labelOf: (row: Listed) => { title: string; where: string },
): Row[] {
  const needle = text.trim().toLowerCase()
  if (needle) {
    const wanted = searchable(needle)
    const words = needle
      .split(/[\s.:›]+/)
      .filter(Boolean)
      .map(searchable)
    const matchOf = (row: Listed) => {
      const { title, where } = labelOf(row)
      const path = searchable(`${where} ${title}`)
      const at = path.indexOf(wanted)
      if (at >= 0) return { score: 1000 - at, at: [] as number[] }
      let from = 0
      for (const word of words) {
        const found = path.indexOf(word, from)
        from = found < 0 ? -1 : found + word.length
        if (from < 0) break
      }
      if (words.length > 1 && from >= 0) return { score: 800 - from, at: [] as number[] }
      if (row.shortcut) return null
      if (wanted && searchable(row.item.id).includes(wanted)) return { score: 500, at: [] }
      return fuzzy(title, needle)
    }
    return all
      .map((row) => ({ row, match: matchOf(row) }))
      .filter((found) => found.match !== null)
      .toSorted((a, b) => b.match!.score - a.match!.score)
      .map(({ row, match }) => rowOf(row, groupOf(row), match!.at))
  }
  const recentRows = recent
    .map((id) => all.find((row) => row.item.id === id && !row.picker && !row.shortcut))
    .filter((row) => row !== undefined)
    .map((row) => rowOf(row, 'recent', []))
  const rest = all
    .filter((row) => row.picker || row.shortcut || !recent.includes(row.item.id))
    .map((row) => rowOf(row, groupOf(row), []))
    .toSorted((a, b) => groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group))
  return [...recentRows, ...rest]
}
