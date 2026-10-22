import { CheckCheck } from 'lucide-react'
import { BarSeries } from '@/components/Series'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { Button } from '@keiko/ui-web/components/button'
import { usePhone } from '@/lib/phone'
import { useKeyboard } from '@/lib/shortcuts'
import { DoneBar } from './SessionComplete'
import { useRun } from '@/lib/errors'
import { FullScreen } from '@/components/page/FullScreen'
import { PageHeader } from '@/components/page/PageHeader'
import { Panel } from '@/components/panel/Panel'
import { PanelTitle } from '@/components/panel/PanelTitle'

export function CaughtUp({ nextDueAt }: { nextDueAt: number | null }) {
  useKeyboard()
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const phone = usePhone()
  const forecast = useQuery('review.forecast.get', { days: 8 })
  const days = forecast?.days.slice(1)
  const wait = nextDueAt === null ? null : nextDueAt - Date.now()
  return (
    <FullScreen>
      <DoneBar label={t('review.allDecks')} onHome={() => run('nav.home.open')} />
      <div className="flex flex-1 justify-center overflow-y-auto px-4 pt-10 pb-safe-page sm:px-6 sm:pt-[72px] sm:pb-16">
        <div className="flex w-full max-w-[560px] flex-col gap-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="flex size-[52px] items-center justify-center rounded-full bg-brand-soft text-brand-text">
              <CheckCheck className="size-6" />
            </span>
            <PageHeader
              size="display"
              title={t('review.caughtUpTitle')}
              lead={
                wait !== null && wait > 0
                  ? t('review.caughtUpNext', { wait: format.wait(wait) })
                  : t('review.caughtUpNothing')
              }
            />
          </div>
          {phone && (
            <Button className="order-last h-11 w-full" onClick={() => run('nav.home.open')}>
              {t('review.done')}
            </Button>
          )}
          {days && (
            <Panel as="section" pad="compact">
              <PanelTitle size="ui" title={t('review.comingUp')} />
              <BarSeries
                height={104}
                ticks="all"
                values
                minHeight={2}
                color="var(--muted)"
                colors={days.map((_day, i) => (i === 0 ? 'var(--color-brand)' : 'var(--muted)'))}
                points={days.map((day, i) => {
                  const label =
                    i === 0 ? t('review.tomorrowShort') : format.day(day.date, { weekday: 'short' })
                  return {
                    label,
                    value: day.count,
                    tooltip: `${label}: ${t('stats.reviewsCount', { count: day.count })}`,
                  }
                })}
              />
            </Panel>
          )}
        </div>
      </div>
    </FullScreen>
  )
}
