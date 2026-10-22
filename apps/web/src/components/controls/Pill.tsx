import type { ComponentProps } from 'react'
import { cn } from '@keiko/ui-web/lib/utils'

const tones = {
  neutral: 'bg-pane text-ink-3',
  brand: 'bg-brand-soft text-brand-text',
  ok: 'bg-green/12 text-green',
  warn: 'bg-amber/15 text-amber',
}

const radii = { sm: 'rounded', md: 'rounded-md' }

export function Pill({
  tone = 'neutral',
  caps = false,
  mono = false,
  radius = 'sm',
  className,
  ...props
}: ComponentProps<'span'> & {
  tone?: keyof typeof tones
  caps?: boolean
  mono?: boolean
  radius?: keyof typeof radii
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center px-1.5 py-0.5 text-micro',
        mono ? 'font-mono font-medium' : 'font-semibold',
        caps && 'tracking-caps uppercase',
        tones[tone],
        radii[radius],
        className,
      )}
      {...props}
    />
  )
}
