import { type ReactNode, useState } from 'react'
import { type PhoneBarContent, PhoneBarContext } from '@/shared/hooks/screen/usePhoneBar'

export function PhoneBarProvider({ children }: { children: ReactNode }) {
  const [content, set] = useState<PhoneBarContent | null>(null)
  return (
    <PhoneBarContext.Provider value={{ content: content ?? {}, set }}>
      {children}
    </PhoneBarContext.Provider>
  )
}
