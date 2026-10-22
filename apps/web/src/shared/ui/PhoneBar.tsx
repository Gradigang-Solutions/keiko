import { useContext, useLayoutEffect } from 'react'
import { type PhoneBarContent, PhoneBarContext } from '@/shared/hooks/screen/usePhoneBar'

export function PhoneBar({ back, actions }: PhoneBarContent) {
  const set = useContext(PhoneBarContext)?.set
  useLayoutEffect(() => {
    set?.({ ...(back ? { back } : {}), ...(actions ? { actions } : {}) })
  }, [set, back, actions])
  useLayoutEffect(() => () => set?.(null), [set])
  return null
}
