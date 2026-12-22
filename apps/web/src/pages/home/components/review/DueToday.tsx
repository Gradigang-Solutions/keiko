import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { Play } from 'lucide-react'
import { useLayoutEffect, useState } from 'react'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { CommandKeys } from '@/shared/ui/controls/CommandKeys'
import { BigNumber } from '../BigNumber'
import { LegendItem } from '@/shared/ui/figures/LegendItem'
import { StackedMeter } from '@/shared/ui/figures/StackedMeter'
import { Panel } from '@/shared/ui/panel/Panel'
import { PanelColumn } from '@/shared/ui/panel/PanelColumn'
import { WeekForecast } from '@/features/stats'
import { CustomSessionDialog } from './custom/CustomSessionDialog'
import { useStartReview } from '@/features/review'

export function DueToday() {
  const t = useT()
  const format = useFormat()
  const phone = usePhone()
  const startReview = useStartReview()
  const [custom, setCustom] = useState(false)
  const queue = useQuery('review.queue.get', {}, [useMinute()], true)
  const total = useCountTo(queue?.total)
  const kinds = [
    { key: 'review', value: queue?.review ?? 0, className: 'bg-due-reviews' },
    { key: 'learning', value: queue?.learning ?? 0, className: 'bg-amber' },
    { key: 'new', value: queue?.new ?? 0, className: 'bg-brand' },
  ] as const
  const due = kinds.filter(({ value }) => value > 0)
  return (
    <Panel pad="normal" className={cn('flex-row flex-wrap gap-7', !phone && 'flex-[2_1_460px]')}>
      <PanelColumn basis={240} gap={4}>
        <div className="text-ui font-medium text-ink-3">{t('home.dueToday')}</div>
        <BigNumber
          size="jumbo"
          value={format.number(total.shown)}
          unit={t('home.dueTotal', {
            cards: queue?.total ?? 0,
            minutes: queue?.estimatedMinutes ?? 0,
          })}
        />
        <div className="flex flex-col gap-2">
          <StackedMeter segments={kinds} grow={total.moved} />
          {due.length > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-ui text-ink-3">
              {due.map(({ key, value, className }) => (
                <LegendItem
                  key={key}
                  swatch={className}
                  label={t(`home.kind.${key}`)}
                  value={format.number(value)}
                />
              ))}
            </div>
          )}
        </div>
        <div className="mt-1 flex flex-wrap gap-2">
          <Button
            className={cn('h-10 gap-2 ps-3.5 pe-4', phone && 'h-11 w-full')}
            onClick={() => void startReview({ scope: { kind: 'all' } })}
          >
            <Play className="size-4 fill-current" />
            {t('home.startReview')}
            <CommandKeys id="review.start" tone="onBrand" />
          </Button>
          {!phone && (
            <Button variant="outline" className="h-10 px-3.5" onClick={() => setCustom(true)}>
              {t('home.customSession')}
            </Button>
          )}
        </div>
      </PanelColumn>
      {!phone && (
        <PanelColumn basis={220} gap={3} className="border-line-soft ps-6 sm:border-s">
          <WeekForecast />
        </PanelColumn>
      )}
      <CustomSessionDialog open={custom} onOpenChange={setCustom} />
    </Panel>
  )
}

const COUNT_MS = 700
let lastShown: number | null = null

function useCountTo(value: number | undefined) {
  const [shown, setShown] = useState(value ?? 0)
  const [moved, setMoved] = useState(false)
  useLayoutEffect(() => {
    if (value === undefined) return
    const from = lastShown
    const still =
      'reduceMotion' in document.documentElement.dataset ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (from === null || from === value || still) {
      lastShown = value
      setShown(value)
      return
    }
    setShown(from)
    setMoved(true)
    const start = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const share = Math.min(1, Math.max(0, (now - start) / COUNT_MS))
      const next = Math.round(from + (value - from) * (1 - (1 - share) ** 3))
      lastShown = next
      setShown(next)
      if (share < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [value])
  return { shown, moved }
}
