import { cn } from '@keiko/ui-web/lib/utils'
import type { ComponentProps } from 'react'

const sizes = { sm: 'size-7', md: 'size-8', lg: 'size-9' }
const shapes = { square: 'rounded-md', round: 'rounded-full' }
const tones = { normal: 'text-ink-2', muted: 'text-ink-3' }

/** A button holding only an icon; `label` names it for screen readers and its tooltip. */
export function IconButton({
  label,
  size = 'md',
  shape = 'square',
  tone = 'muted',
  inkOnHover = false,
  reveal,
  pressed,
  className,
  ...props
}: Omit<ComponentProps<'button'>, 'aria-label' | 'aria-pressed'> & {
  label: string
  size?: keyof typeof sizes
  shape?: keyof typeof shapes
  tone?: keyof typeof tones
  inkOnHover?: boolean
  reveal?: 'hover'
  pressed?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cn(
        "flex shrink-0 items-center justify-center transition-colors hover:bg-pane active:bg-pane disabled:pointer-events-none disabled:opacity-35 [&_svg:not([class*='size-'])]:size-4",
        sizes[size],
        shapes[shape],
        tones[tone],
        inkOnHover && 'hover:text-ink-1',
        reveal === 'hover' &&
          'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-sm:opacity-100',
        pressed && 'bg-brand-soft text-brand-text hover:bg-brand-soft',
        className,
      )}
      {...props}
    />
  )
}
