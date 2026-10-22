import type { ReactNode } from 'react'

export function KeyHints({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft bg-pane/50 px-4 py-2.5 text-meta text-ink-3">
      {children}
    </div>
  )
}
