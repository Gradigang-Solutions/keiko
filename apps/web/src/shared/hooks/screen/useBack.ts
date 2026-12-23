import { useEffect, useEffectEvent } from 'react'
import { onBack } from '@/shared/lib/native/back'

export function useBack(active: boolean, handler: () => void) {
  const run = useEffectEvent(handler)
  useEffect(() => (active ? onBack(() => run()) : undefined), [active])
}
