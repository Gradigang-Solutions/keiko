import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { useQuery } from '@/lib/read/useQuery'
import { Meter } from '@/components/figures/Meter'

/** The shown card's deck (on wide), the progress meter, and done of total. */
export function Progress({ cardId, done, total }: { cardId: string; done: number; total: number }) {
  const t = useT()
  const format = useFormat()
  const phone = usePhone()
  const deck = useQuery('card.face.get', { cardId }, [], true)?.deckPath.split('::').at(-1) ?? null
  return (
    <>
      {deck && !phone && (
        <span dir="auto" className="max-w-[240px] truncate text-ui text-ink-3">
          {deck}
        </span>
      )}
      <Meter value={total ? done / total : 0} fill="bg-brand" className={phone ? 'w-20' : 'w-40'} />
      <span dir="ltr" className="font-mono text-meta text-ink-3">
        {t('review.progress', { done: format.number(done), total: format.number(total) })}
      </span>
    </>
  )
}
