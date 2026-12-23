import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useLastAnswer } from '@/shared/hooks/read/useLastAnswer'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { useStatsFilter } from '@/features/stats'
import { Shares } from './Shares'
import { StatsPanel } from './StatsPanel'

const stages = [
  { key: 'new', fill: 'bg-brand', color: 'var(--accent)' },
  { key: 'learning', fill: 'bg-amber', color: 'var(--amber)' },
  {
    key: 'young',
    fill: 'bg-green/45',
    color: 'color-mix(in oklab, var(--green) 45%, transparent)',
  },
  { key: 'mature', fill: 'bg-green', color: 'var(--green)' },
] as const

export function StagesPanel() {
  const t = useT()
  const format = useFormat()
  const { scope } = useStatsFilter()
  const counts = useLastAnswer(useQueryOrNull('stats.stages.get', { scope }, [useMinute()], true))
  return (
    <StatsPanel
      title={t('stats.kind.stages')}
      detail={counts && t('browse.count', { count: counts.total })}
    >
      {counts?.total === 0 && <EmptyNote>{t('browse.noCards')}</EmptyNote>}
      {counts && counts.total > 0 && (
        <Shares
          shares={stages.map(({ key, fill, color }) => ({
            key,
            label: t(`topic.state.${key}`),
            share: counts[key] / counts.total,
            value: format.number(counts[key]),
            fill,
            color,
          }))}
          total={{ value: counts.total, label: t('stats.total.cards') }}
        />
      )}
    </StatsPanel>
  )
}
