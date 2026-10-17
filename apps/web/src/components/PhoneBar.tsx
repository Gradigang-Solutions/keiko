import { createContext, type ReactNode, useContext, useLayoutEffect, useState } from 'react'

/** What a screen shows in the phone's top bar (01 §7), beside or instead of the bar's own. */
export interface PhoneBarContent {
  /** Where the screen goes back to, at the bar's start: its label, which may be the user's text. */
  back?: { label: string; onBack: () => void }
  /**
   * Actions in place of the bar's own (search, New card, the account) while a passing state lasts,
   * a selection: they take the bar rather than a row of the screen's.
   */
  actions?: ReactNode
}

const PhoneBarContext = createContext<{
  content: PhoneBarContent
  set: (content: PhoneBarContent | null) => void
} | null>(null)

/** Holds what the screen shown puts in the phone's top bar. */
export function PhoneBarProvider({ children }: { children: ReactNode }) {
  const [content, set] = useState<PhoneBarContent | null>(null)
  return (
    <PhoneBarContext.Provider value={{ content: content ?? {}, set }}>
      {children}
    </PhoneBarContext.Provider>
  )
}

/** What the screen shown puts in the phone's top bar (the bar reads it). */
export const usePhoneBar = (): PhoneBarContent => useContext(PhoneBarContext)?.content ?? {}

/**
 * Puts a way back and passing actions in the phone's top bar while it's mounted, so a phone screen
 * spends no row of its own on them. Render it only at phone width.
 */
export function PhoneBar({ back, actions }: PhoneBarContent) {
  const set = useContext(PhoneBarContext)?.set
  useLayoutEffect(() => {
    set?.({ ...(back ? { back } : {}), ...(actions ? { actions } : {}) })
  }, [set, back, actions])
  useLayoutEffect(() => () => set?.(null), [set])
  return null
}
