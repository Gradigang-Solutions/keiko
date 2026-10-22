import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { Section } from '@/components/panel/Section'
import { CardHistory } from './CardHistory'

/** The card's figures, and a mark per review. */
export function CardInfo({ cardId }: { cardId: string }) {
  const t = useT()
  const format = useFormat()
  const card = useQuery('card.get', { cardId })
  if (!card) return null
  const rows: [string, string][] = [
    [t('editor.info.reviews'), format.number(card.reps)],
    [t('editor.info.lapses'), format.number(card.lapses)],
    [t('editor.info.interval'), card.state === 'new' ? '-' : format.interval(card.interval)],
    [
      t('editor.info.due'),
      card.due === null ? '-' : format.date(card.due, { dateStyle: 'medium' }),
    ],
    [t('editor.info.stability'), card.stability === null ? '-' : format.interval(card.stability)],
    [
      t('editor.info.difficulty'),
      card.difficulty === null ? '-' : format.number(Math.round(card.difficulty * 10) / 10),
    ],
    [t('editor.info.created'), format.date(card.createdAt, { dateStyle: 'medium' })],
  ]
  return (
    <Section title={t('editor.info')} heading="label" gap="normal">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-ui">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-ink-4">{label}</dt>
            <dd className="font-mono text-ink-1">{value}</dd>
          </div>
        ))}
      </dl>
      <CardHistory cardId={cardId} />
    </Section>
  )
}
