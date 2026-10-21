import { createContext, type ReactNode, useContext, useLayoutEffect, useState } from 'react'

export interface PhoneBarContent {
  back?: { label: string; onBack: () => void }
  actions?: ReactNode
}

const PhoneBarContext = createContext<{
  content: PhoneBarContent
  set: (content: PhoneBarContent | null) => void
} | null>(null)

export function PhoneBarProvider({ children }: { children: ReactNode }) {
  const [content, set] = useState<PhoneBarContent | null>(null)
  return (
    <PhoneBarContext.Provider value={{ content: content ?? {}, set }}>
      {children}
    </PhoneBarContext.Provider>
  )
}

export const usePhoneBar = (): PhoneBarContent => useContext(PhoneBarContext)?.content ?? {}

export function PhoneBar({ back, actions }: PhoneBarContent) {
  const set = useContext(PhoneBarContext)?.set
  useLayoutEffect(() => {
    set?.({ ...(back ? { back } : {}), ...(actions ? { actions } : {}) })
  }, [set, back, actions])
  useLayoutEffect(() => () => set?.(null), [set])
  return null
}
