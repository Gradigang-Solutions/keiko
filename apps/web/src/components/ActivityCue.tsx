import { type Activity, commands, type Progress } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import { useEffect, useState } from 'react'
import { useDevice } from '@/lib/device/DeviceContext'
import { useT } from '@/lib/i18n/useT'
import { useLongChanges } from './LongChange'

const CUE_AFTER_MS = 300

const ownScreen = new Set(commands.filter((c) => c.long).map((c) => c.id))

export function ActivityCue() {
  const t = useT()
  const { bus } = useDevice()
  const { showing } = useLongChanges()
  const [slow, setSlow] = useState<ReadonlyMap<number, Progress | null>>(new Map())
  useEffect(() => {
    const running = new Map<number, Progress | null>()
    const timers = new Map<number, ReturnType<typeof setTimeout>>()
    const shown = new Set<number>()
    const publish = () => setSlow(new Map([...running].filter(([key]) => shown.has(key))))
    const stop = bus.onActivity((activity: Activity) => {
      if (ownScreen.has(activity.commandId)) return
      const { key } = activity
      if (activity.done) {
        clearTimeout(timers.get(key))
        timers.delete(key)
        running.delete(key)
        if (shown.delete(key)) publish()
        return
      }
      const known = running.has(key)
      running.set(key, activity.progress ?? running.get(key) ?? null)
      if (!known) {
        timers.set(
          key,
          setTimeout(() => {
            timers.delete(key)
            shown.add(key)
            publish()
          }, CUE_AFTER_MS),
        )
      } else if (shown.has(key)) publish()
    })
    return () => {
      stop()
      for (const timer of timers.values()) clearTimeout(timer)
    }
  }, [bus])
  if (slow.size === 0 || showing) return null
  const progress = [...slow.values()].findLast((p) => p?.total)
  const share = progress?.total ? Math.min(progress.done / progress.total, 1) : null
  return (
    <div
      role="progressbar"
      aria-label={t('activity.working')}
      aria-valuemin={0}
      aria-valuemax={100}
      {...(share === null ? {} : { 'aria-valuenow': Math.round(share * 100) })}
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 overflow-hidden bg-line-soft"
    >
      <div
        className={cn(
          'h-full bg-brand transition-[width] duration-200',
          share === null && 'w-full animate-pulse motion-reduce:animate-none',
        )}
        style={share === null ? undefined : { width: `${share * 100}%` }}
      />
    </div>
  )
}
