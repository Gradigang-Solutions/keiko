import { Metric } from '@/shared/ui/figures/Metric'
import { PageHeader } from '@/shared/ui/page/PageHeader'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useTopicCounts } from '../../hooks/useTopicList'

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
