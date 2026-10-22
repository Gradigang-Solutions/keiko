import type { ContextItem } from '@keiko/commands'
import { questionOf } from '@/lib/content/questionOf'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { usePages } from '@/lib/read/usePages'
import { useQuery } from '@/lib/read/useQuery'

export type Pointer = Exclude<ContextItem, { kind: 'file' }>

export interface ContextOption {
  key: string
  kind: Pointer['kind']
  label: string
  item: Pointer
}

/** What a search finds, as items to attach; with nothing typed, the latest session. */
export function useContextOptions(query: string): ContextOption[] | undefined {
  const t = useT()
  const format = useFormat()
  const results = useQuery('search.results.get', query ? { query } : null)
  const latest = usePages('review.session.list', !query ? {} : null, (page) => page.sessions, {
    pageSize: 1,
  })?.rows[0]
  if (!query) {
    if (!latest) return []
    const when = format.date(latest.startedAt, { dateStyle: 'medium', timeStyle: 'short' })
    return [
      {
        key: latest.id,
        kind: 'session',
        label: t('ask.latestSession'),
        item: { kind: 'session', id: latest.id, label: t('ask.sessionLabel', { when }) },
      },
    ]
  }
  if (!results) return undefined
  return [
    ...results.decks.map((deck) => ({
      key: deck.id,
      kind: 'deck' as const,
      label: deck.path,
      item: { kind: 'deck' as const, id: deck.id, label: deck.name },
    })),
    ...results.topics.map((topic) => ({
      key: topic.id,
      kind: 'topic' as const,
      label: topic.path,
      item: { kind: 'topic' as const, id: topic.id, label: topic.path },
    })),
    ...results.material.map((material) => ({
      key: material.id,
      kind: 'material' as const,
      label: material.title,
      item: { kind: 'material' as const, id: material.id, label: material.title },
    })),
    ...results.cards.map((card) => ({
      key: card.id,
      kind: 'cards' as const,
      label: questionOf(card),
      item: {
        kind: 'cards' as const,
        ids: [card.id],
        label: questionOf(card).slice(0, 80) || card.id,
      },
    })),
  ]
}
