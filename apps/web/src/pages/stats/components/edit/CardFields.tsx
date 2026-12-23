import {
  statsBuckets,
  statsCardCharts,
  statsCardDays,
  statsCardSpecs,
  statsRanges,
  type StatsCard,
} from '@keiko/commands'
import { useT } from '@/shared/hooks/i18n/useT'
import { Segmented } from '@/shared/ui/controls/Segmented'
import { FormField } from '@/shared/ui/forms/FormField'
import { withOption } from '../../lib/cardDraft'
import { ChoiceField } from './ChoiceField'
import { FiguresField } from './FiguresField'
import { ScopeField } from './ScopeField'
import { TableFields } from './TableFields'

export function CardFields({
  card,
  onChange,
}: {
  card: StatsCard
  onChange: (card: StatsCard) => void
}) {
  const t = useT()
  const charts = statsCardCharts[card.kind] ?? []
  const { options } = statsCardSpecs[card.kind]
  const set = <K extends keyof StatsCard>(name: K, value: StatsCard[K] | null) =>
    onChange(withOption(card, name, value))
  return (
    <>
      {options.includes('figures') && (
        <FiguresField value={card.figures ?? []} onChange={(figures) => set('figures', figures)} />
      )}
      {options.includes('scope') && (
        <ScopeField value={card.scope} onChange={(scope) => set('scope', scope ?? null)} />
      )}
      {options.includes('range') && (
        <ChoiceField
          label={t('stats.rangeLabel')}
          none={t('stats.asPage')}
          value={card.range}
          options={statsRanges.map((range) => ({ value: range, label: t(`stats.range.${range}`) }))}
          onChange={(range) => set('range', range)}
        />
      )}
      {options.includes('bucket') && (
        <ChoiceField
          label={t('stats.field.bucket')}
          {...(card.kind === 'retention' ? { none: t('stats.automatic') } : {})}
          value={card.bucket}
          options={statsBuckets.map((bucket) => ({
            value: bucket,
            label: t(`stats.bucket.${bucket}`),
          }))}
          onChange={(bucket) => set('bucket', bucket)}
        />
      )}
      {options.includes('days') && (
        <ChoiceField
          label={t('stats.rangeLabel')}
          value={card.days && (String(card.days) as `${(typeof statsCardDays)[number]}`)}
          options={statsCardDays.map((days) => ({
            value: `${days}` as const,
            label: t('stats.days', { count: days }),
          }))}
          onChange={(days) => set('days', Number(days) as (typeof statsCardDays)[number])}
        />
      )}
      {options.includes('chart') && (
        <FormField label={t('stats.field.chart')}>
          <div className="flex">
            <Segmented
              label={t('stats.field.chart')}
              value={card.chart ?? charts[0]}
              options={charts.map((chart) => ({
                value: chart,
                label: t(`stats.chart.${chart}`),
              }))}
              onChange={(chart) => set('chart', chart)}
            />
          </div>
        </FormField>
      )}
      <TableFields card={card} set={set} />
    </>
  )
}
