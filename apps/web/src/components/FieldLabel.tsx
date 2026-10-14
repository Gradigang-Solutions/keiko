import type { ReactNode } from 'react'

/** A form label in small caps, as the create modals show them. */
export function FieldLabel({ htmlFor, children }: { htmlFor?: string; children: ReactNode }) {
  return (
    <label
      htmlFor={htmlFor}
      className="text-[11.5px] font-medium tracking-[0.04em] text-ink-4 uppercase"
    >
      {children}
    </label>
  )
}
