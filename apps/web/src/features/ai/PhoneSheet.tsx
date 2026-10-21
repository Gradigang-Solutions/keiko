import { DialogContent } from '@keiko/ui-web/components/dialog'
import type { ReactNode } from 'react'

export function PhoneSheet({ children }: { children: ReactNode }) {
  return (
    <DialogContent
      showCloseButton={false}
      className="inset-x-0 top-auto bottom-0 flex max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none rounded-t-2xl p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto mt-1 mb-2 h-1 w-9 shrink-0 rounded-full bg-line" />
      {children}
    </DialogContent>
  )
}
