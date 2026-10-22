import { plainLine, type JsonValue } from '@keiko/core'
import type { MessageKey } from '@keiko/i18n'
import { useCommandTitle } from '@/lib/i18n/useCommandTitle'
import { useT } from '@/lib/i18n/useT'
import type { ItemImpact } from './types'

export const tagOf = (item: ItemImpact): MessageKey => {
  switch (item.kind) {
    case 'note':
      return item.creates ? 'ask.kind.new' : 'ask.kind.rewrite'
    case 'material':
      return `ask.kind.material.${item.material?.kind ?? 'note'}` as MessageKey
    case 'rewriteNote':
      return 'ask.kind.rewrite'
    case 'create':
      return item.creates === 'decks'
        ? 'ask.kind.deck'
        : item.creates === 'topics'
          ? 'ask.kind.topic'
          : 'ask.kind.new'
    default:
      return `ask.kind.${item.kind}` as MessageKey
  }
}

function shown(value: JsonValue | null, t?: (key: MessageKey) => string): string {
  if (value === null) return '-'
  if (typeof value === 'boolean' && t) return t(value ? 'ask.valueOn' : 'ask.valueOff')
  if (Array.isArray(value)) return value.map((v) => shown(v)).join(', ')
  if (typeof value === 'object') return '…'
  return String(value)
}

/** A change's headline: the note's first line, or what it does. */
export function useHeadline() {
  const t = useT()
  const commandTitle = useCommandTitle()
  return (item: ItemImpact, title: string): string => {
    const count = item.cards.total
    switch (item.kind) {
      case 'note':
        return title
      case 'reset':
        return t('ask.impact.reset', { count })
      case 'dueDate':
        return t('ask.impact.dueDate', { count })
      case 'move':
        return t('ask.impact.move', { count, deck: item.cards.lines[0]?.after.deck ?? '' })
      case 'suspend':
        return t('ask.impact.suspend', { count })
      case 'unsuspend':
        return t('ask.impact.unsuspend', { count })
      case 'bury':
        return t('ask.impact.bury', { count })
      case 'unbury':
        return t('ask.impact.unbury', { count })
      case 'flag':
        return t('ask.impact.flag', { count })
      case 'reposition':
        return t('ask.impact.reposition', { count })
      case 'retag':
        return t('ask.impact.retag', { count: item.notes.total })
      case 'rename':
        return t('ask.impact.rename', {
          before: shown(item.value?.before ?? null),
          after: shown(item.value?.after ?? null),
        })
      case 'merge':
        return t('ask.impact.merge', {
          before: shown(item.value?.before ?? null),
          after: shown(item.value?.after ?? null),
        })
      case 'create':
        return shown(item.value?.after ?? null)
      case 'material':
        return item.material?.title ?? ''
      case 'summary':
        return t('ask.impact.summary', { topic: item.text?.topic ?? '' })
      case 'rewriteNote':
        return t('ask.impact.rewriteNote', { title: item.text?.title ?? '' })
      case 'setting':
        return item.value && typeof item.value.after !== 'object'
          ? `${commandTitle(item.commandId)}: ${shown(item.value.before, t)} → ${shown(item.value.after, t)}`
          : commandTitle(item.commandId)
      case 'change':
        return commandTitle(item.commandId)
    }
  }
}

/** What else a change does or leaves alone. */
export function useDetail() {
  const t = useT()
  return (item: ItemImpact): string | null => {
    const parts: string[] = []
    if (item.kind === 'reset') parts.push(t('ask.impact.resetKeeps'))
    if (item.kind === 'material' && item.material?.topic)
      parts.push(t('ask.impact.inTopic', { topic: item.material.topic }))
    if (item.kind === 'move') parts.push(t('ask.impact.moveKeeps'))
    if (item.rescheduled) parts.push(t('ask.impact.rescheduled', { count: item.rescheduled }))
    if (item.reposition) {
      parts.push(t('ask.impact.repositionMatched', { count: item.reposition.matched }))
      if (item.reposition.skipped > 0)
        parts.push(t('ask.impact.repositionSkipped', { count: item.reposition.skipped }))
    } else if (item.unchanged > 0) parts.push(t('ask.impact.unchanged', { count: item.unchanged }))
    if (item.kind === 'change') {
      const total = Object.values(item.rows).reduce((sum, n) => sum + n, 0)
      if (total > 0) parts.push(t('ask.impact.rows', { count: total }))
    }
    return parts.length > 0 ? parts.join(' ') : null
  }
}

export function useItemTitle() {
  const headline = useHeadline()
  return (impact: ItemImpact | undefined): string => {
    const title = plainLine(impact?.note?.after[0] ?? '')
    return impact ? headline(impact, title) : title
  }
}
