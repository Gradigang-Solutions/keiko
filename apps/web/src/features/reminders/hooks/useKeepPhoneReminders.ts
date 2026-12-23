import { useEffect, useState } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import type { WebDevice } from '@/shared/lib/device'
import { shell } from '@/shared/lib/native/shell'
import { readPhoneAccess } from '../lib/phoneAccess'
import { phoneSchedule } from '../lib/phoneSchedule'

export function useKeepPhoneReminders(device: WebDevice, reviewing: boolean) {
  const t = useT()
  const [schedule] = useState(() => (shell() ? phoneSchedule(device) : null))
  useEffect(() => schedule?.say(t), [schedule, t])
  useEffect(() => schedule?.review(reviewing), [schedule, reviewing])
  useEffect(() => {
    if (!schedule) return
    const stopListening = device.onChange(schedule.changed)
    const looked = () => {
      schedule.looked()
      if (document.visibilityState === 'visible') readPhoneAccess().catch(console.error)
    }
    looked()
    document.addEventListener('visibilitychange', looked)
    return () => {
      stopListening()
      document.removeEventListener('visibilitychange', looked)
      schedule.stop()
    }
  }, [device, schedule])
}
