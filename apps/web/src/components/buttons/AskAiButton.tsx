import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { Sparkle } from 'lucide-react'
import type { ReactNode } from 'react'

const sizes = { sm: 'gap-1.5', md: 'h-10 gap-2 px-3.5 text-body' }

/** The brand-tinted button, with a sparkle, that hands something to the AI. */
export function AskAiButton({
  onClick,
  size = 'sm',
  className,
  children,
}: {
  onClick: () => void
  size?: keyof typeof sizes
  className?: string
  children: ReactNode
}) {
  return (
    <Button
      variant="secondary"
      size={size === 'sm' ? 'sm' : 'default'}
      className={cn('bg-brand-soft text-brand-text hover:bg-brand-soft/80', sizes[size], className)}
      onClick={onClick}
    >
      <Sparkle />
      {children}
    </Button>
  )
}
