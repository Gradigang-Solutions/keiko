import { questionOf } from '@/features/cards'
import { useStatsFilter } from '@/features/stats'
import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useLastAnswer } from '@/shared/hooks/read/useLastAnswer'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { useStatsCard } from '../../hooks/useStatsCard'
import { StatsPanel } from '../panels/StatsPanel'

const FIRST = 10

export function HardestCards() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const { card } = useStatsCard()
  const { scope } = useStatsFilter()
  const cards = useLastAnswer(
    useQueryOrNull(
      'stats.hardestCards.get',
      { scope, limit: card.rows ?? FIRST },
      [useMinute()],
      true,
    ),
  )
  return (
    <StatsPanel fit title={t('stats.kind.hardestCards')} detail={t('stats.lapses')}>
      {cards?.length === 0 ? (
        <EmptyNote>{t('stats.noLapses')}</EmptyNote>
      ) : (
        <ul className="-mx-5 min-h-0 overflow-y-auto">
          {(cards ?? []).map(({ cardId, front, lapses }) => (
            <li key={cardId} className="border-b border-line-soft last:border-0">
              <button
                type="button"
                className="flex w-full items-center gap-3 px-5 py-2.5 text-start text-ui hover:bg-pane"
                onClick={() => run('ui.cardEditor.open', { cardId })}
              >
                <span dir="auto" className="min-w-0 flex-1 truncate">
                  {questionOf({ id: cardId, front })}
                </span>
                <span className="shrink-0 font-mono text-meta text-amber">
                  {format.number(lapses)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </StatsPanel>
  )
}
