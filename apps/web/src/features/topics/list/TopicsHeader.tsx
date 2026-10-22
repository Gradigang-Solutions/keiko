import { Metric } from '@/components/figures/Metric'
import { PageHeader } from '@/components/page/PageHeader'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useTopicCounts } from './useTopicList'

export function TopicsHeader({ deckId }: { deckId?: string | undefined }) {
  const t = useT()
  const format = useFormat()
  const counts = useTopicCounts(deckId)
  if (!counts) return null
  return (
    <PageHeader
      title={t('screen.topics')}
      lead={t('topics.subtitle')}
      aside={(
        [
          [counts.all, t('topics.topicsLabel', { count: counts.all })],
          [counts.with, t('topics.countWithMaterial')],
        ] as const
      ).map(([value, label]) => (
        <Metric key={label} look="cell" size="title" label={label} value={format.number(value)} />
      ))}
    />
  )
}
