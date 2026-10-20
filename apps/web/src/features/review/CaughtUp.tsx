import { CheckCheck } from 'lucide-react'
import { BarSeries } from '@/components/Series'
import { useDevice } from '@/lib/deviceContext'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { Button } from '@keiko/ui-web/components/button'
import { usePhone } from '@/lib/phone'
import { useKeyboard } from '@/lib/shortcuts'
import { DoneBar } from './SessionComplete'

/**
 * Nothing due (02f): when the next card comes back (`nextDueAt`, from starting the review), and
 * the week ahead.
 */
export function CaughtUp({ nextDueAt }: { nextDueAt: number | null }) {
  useKeyboard()
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const phone = usePhone()
  const forecast = useQuery('review.forecast.get', { days: 8 })
  const days = forecast?.slice(1)
  const wait = nextDueAt === null ? null : nextDueAt - Date.now()
  return (
    <div className="flex h-dvh px-[max(env(safe-area-inset-left),env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] flex-col overflow-hidden bg-paper">
      <DoneBar
        label={t('review.allDecks')}
        onHome={() => void bus.execute('nav.home.open').catch(console.error)}
      />
      <div className="flex flex-1 justify-center overflow-y-auto px-4 pt-10 pb-[max(env(safe-area-inset-bottom),2rem)] sm:px-6 sm:pt-[72px] sm:pb-16">
        <div className="flex w-full max-w-[560px] flex-col gap-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="flex size-[52px] items-center justify-center rounded-full bg-brand-soft text-brand-text">
              <CheckCheck className="size-6" />
            </span>
            <h1 className="font-serif text-[32px] font-normal tracking-[-0.02em] sm:text-[38px]">
              {t('review.caughtUpTitle')}
            </h1>
            <p className="text-[15px] text-ink-3">
              {wait !== null && wait > 0
                ? t('review.caughtUpNext', { wait: format.wait(wait) })
                : t('review.caughtUpNothing')}
            </p>
          </div>
          {phone && (
            <Button
              className="order-last h-11 w-full"
              onClick={() => void bus.execute('nav.home.open').catch(console.error)}
            >
              {t('review.done')}
            </Button>
          )}
          {days && (
            <section className="rounded-xl border border-line bg-surface px-[18px] py-4">
              <div className="mb-3 text-[13px] font-semibold">{t('review.comingUp')}</div>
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
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
