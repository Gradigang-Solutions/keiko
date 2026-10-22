import { cn } from '@keiko/ui-web/lib/utils'
import type { ComponentProps } from 'react'

/** The plain brand text button of a phone bar: Cancel, Save, Done. */
export function PhoneTextButton({
  strong = false,
  className,
  ...props
}: ComponentProps<'button'> & { strong?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        'shrink-0 text-lead text-brand-text disabled:text-ink-4',
        strong && 'font-semibold',
        className,
      )}
      {...props}
    />
  )
}
