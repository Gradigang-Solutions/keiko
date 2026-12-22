import { statsCardRows, statsCardSorts, statsCardSpecs, type StatsCard } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { ChoiceField } from './ChoiceField'

const names: Record<NonNullable<StatsCard['sort']>, MessageKey> = {
  name: 'stats.field.name',
  reviews: 'stats.col.reviews',
  retention: 'stats.col.retention',
  minutes: 'stats.col.time',
  mature: 'stats.col.mature',
  again: 'stats.col.again',
  weakest: 'stats.col.mastery',
}

export function TableFields({
  card,
  set,
}: {
  card: StatsCard
  set: <K extends keyof StatsCard>(name: K, value: StatsCard[K] | null) => void
}) {
  const t = useT()
  const format = useFormat()
  const { options } = statsCardSpecs[card.kind]
  const sorts = card.kind === 'decks' || card.kind === 'topics' ? statsCardSorts[card.kind] : []
  return (
    <>
      {sorts.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <ChoiceField
            label={t('stats.field.sort')}
            value={card.sort}
            options={sorts.map((sort) => ({ value: sort, label: t(names[sort]) }))}
            onChange={(sort) => set('sort', sort)}
          />
          <ChoiceField
            label={t('stats.field.order')}
            value={card.descending ? 'descending' : 'ascending'}
            options={[
              { value: 'ascending', label: t('stats.order.ascending') },
              { value: 'descending', label: t('stats.order.descending') },
            ]}
            onChange={(order) => set('descending', order === 'descending')}
          />
        </div>
      )}
      {options.includes('rows') && (
        <ChoiceField
          label={t('stats.field.rows')}
          {...(card.kind === 'hardestCards' ? {} : { none: t('stats.allRows') })}
          value={card.rows ? `${card.rows}` : card.kind === 'hardestCards' ? '10' : undefined}
          options={statsCardRows.map((rows) => ({
            value: `${rows}` as const,
            label: t('stats.firstRows', { rows: format.number(rows) }),
          }))}
          onChange={(rows) => set('rows', rows && (Number(rows) as (typeof statsCardRows)[number]))}
        />
      )}
    </>
  )
}
