import type { TopicOrder } from '@keiko/commands'
import { metaLine } from '@/lib/i18n/metaLine'
import { useT } from '@/lib/i18n/useT'
import { saveView } from '@/lib/screen/views'

type Sort = { by: TopicOrder; descending?: boolean }

export const menuOrders: TopicOrder[] = ['mastery', 'name', 'cards', 'due', 'recent', 'studied']

/** Whether `topic.list` gives this order largest first. */
const largestFirst: Record<TopicOrder, boolean> = {
  name: false,
  mastery: false,
  cards: true,
  due: true,
  materials: true,
  recent: true,
  studied: true,
}

export const firstSort = (by: TopicOrder) => ({ by, descending: by === 'mastery' })

export const sortTopics = ({ by, descending }: { by: TopicOrder; descending: boolean }) =>
  saveView('topics.sort', { by, ...(descending ? { descending } : {}) })

export const valuesDescend = (sort: Sort) => largestFirst[sort.by] !== Boolean(sort.descending)

/** A topic's cards, decks and due line. */
export function useMetaLine() {
  const t = useT()
  return (topic: { cards: number; decks: number; due: number }) =>
    metaLine([
      t('home.cards', { count: topic.cards }),
      t('topics.decks', { count: topic.decks }),
      topic.due > 0 ? t('topics.due', { count: topic.due }) : t('topics.nothingDue'),
    ])
}
