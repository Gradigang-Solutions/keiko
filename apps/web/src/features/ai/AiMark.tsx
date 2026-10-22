import { cn } from '@keiko/ui-web/lib/utils'
import { Sparkle } from 'lucide-react'

/** The sparkle tile that marks the AI: beside an answer, or over a welcome. */
export function AiMark({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return (
    <span
      aria-hidden={size === 'sm' ? true : undefined}
      className={cn(
        'flex shrink-0 items-center justify-center bg-brand-soft text-brand-text',
        size === 'sm' ? 'mt-0.5 size-6 rounded-md' : 'size-10 rounded-xl',
      )}
    >
      <Sparkle className={size === 'sm' ? 'size-3.5' : 'size-4'} />
    </span>
  )
}
