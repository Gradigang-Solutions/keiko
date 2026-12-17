import { useContext, useLayoutEffect } from 'react'
import { type PhoneBarContent, PhoneBarContext } from '@/shared/hooks/screen/usePhoneBar'

export function PhoneBar({ back, title, actions, fill, hidden, fullscreen }: PhoneBarContent) {
  const set = useContext(PhoneBarContext)?.set
  useLayoutEffect(() => {
    set?.({
      ...(back ? { back } : {}),
      ...(title ? { title } : {}),
      ...(actions ? { actions } : {}),
      ...(fill ? { fill } : {}),
      ...(hidden ? { hidden } : {}),
      ...(fullscreen ? { fullscreen } : {}),
    })
  }, [set, back, title, actions, fill, hidden, fullscreen])
  useLayoutEffect(() => () => set?.(null), [set])
  return null
}
