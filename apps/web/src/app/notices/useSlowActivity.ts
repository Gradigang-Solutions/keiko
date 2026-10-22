import { type Activity, commands, type Progress } from '@keiko/commands'
import { useEffect, useState } from 'react'
import { useDevice } from '@/shared/lib/device/DeviceContext'

const CUE_AFTER_MS = 300

const ownScreen = new Set(commands.filter((c) => c.long).map((c) => c.id))

export function useSlowActivity(): ReadonlyMap<number, Progress | null> {
  const { bus } = useDevice()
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
  return slow
}
