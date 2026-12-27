import { type ReactNode, useMemo, useState } from 'react'
import { type PhoneBarContent, PhoneBarContext } from '@/shared/hooks/screen/usePhoneBar'

export function PhoneBarProvider({ children }: { children: ReactNode }) {
  const [content, set] = useState<PhoneBarContent | null>(null)
  const bar = useMemo(() => ({ content: content ?? {}, set }), [content])
  return <PhoneBarContext.Provider value={bar}>{children}</PhoneBarContext.Provider>
}
