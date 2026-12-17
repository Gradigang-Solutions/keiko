import { createContext, type ReactNode, useContext } from 'react'

export interface PhoneBarContent {
  back?: { label: string; onBack: () => void }
  title?: string
  actions?: ReactNode
  fill?: ReactNode
  hidden?: boolean
  fullscreen?: boolean
}

export const PhoneBarContext = createContext<{
  content: PhoneBarContent
  set: (content: PhoneBarContent | null) => void
} | null>(null)

export const usePhoneBar = (): PhoneBarContent => useContext(PhoneBarContext)?.content ?? {}
