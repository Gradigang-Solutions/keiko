import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useMinute } from '@/lib/read/useMinute'
import { useQuery } from '@/lib/read/useQuery'
import { WeekStrip } from '@/components/charts/WeekStrip'
import { BigNumber } from '@/components/figures/BigNumber'
import { Panel } from '@/components/panel/Panel'
import { Pending } from '@/components/panel/Pending'

/** Home's streak: the current run of study days, the best, and this week. */
export function Streak() {
  const t = useT()
  const format = useFormat()
  const minute = useMinute()
  const streak = useQuery('review.streak.get', undefined, [minute], true)
  const today = useQuery('review.today.get', undefined, [minute], true)
  if (!streak || !today) return <Pending height={132} framed />
  return (
    <Panel pad="normal">
      <div className="flex items-center justify-between">
        <div className="text-ui font-medium text-ink-3">{t('home.streak')}</div>
        <div className="text-meta text-ink-4">
          {t('home.streakBest', { best: format.number(streak.best) })}
        </div>
      </div>
      <BigNumber
        size="page"
        value={format.number(streak.current)}
        unit={t('home.streakDays', { count: streak.current })}
      />
      <WeekStrip week={streak.week} today={today.inWeek} />
    </Panel>
  )
}
