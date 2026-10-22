import type { ReactNode } from 'react'

export function FieldLabel({ htmlFor, children }: { htmlFor?: string; children: ReactNode }) {
  return (
    <label
      htmlFor={htmlFor}
      className="text-caption font-medium tracking-caps text-ink-4 uppercase"
    >
      {children}
    </label>
  )
}
