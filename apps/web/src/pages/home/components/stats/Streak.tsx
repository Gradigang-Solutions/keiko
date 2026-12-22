import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { WeekStrip } from '@/shared/ui/charts/WeekStrip'
import { BigNumber } from '../BigNumber'
import { Panel } from '@/shared/ui/panel/Panel'
import { Pending } from '@/shared/ui/panel/Pending'

export function Streak() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const minute = useMinute()
  const streak = useQuery('review.streak.get', undefined, [minute], true)
  const today = useQuery('review.today.get', undefined, [minute], true)
  if (!streak || !today) return <Pending height={132} framed />
  return (
    <Panel as="button" pad="normal" onClick={() => run('nav.stats.open')}>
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
