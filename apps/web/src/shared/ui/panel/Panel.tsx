import { cn } from '@keiko/ui-web/lib/utils'
import type { HTMLAttributes, Ref } from 'react'

const pads = {
  none: '',
  compact: 'flex flex-col gap-3 p-4',
  normal: 'flex flex-col gap-4 px-5 py-4.5',
}
const tones = { plain: 'border-line bg-surface', brand: 'border-brand/30 bg-brand-soft' }
const clips = { hidden: 'overflow-hidden', x: 'overflow-x-auto' }
const sizes = { md: 'rounded-xl', sm: 'rounded-lg' }

export function Panel({
  as: Tag = 'div',
  pad = 'none',
  tone = 'plain',
  clip,
  size = 'md',
  raised = false,
  className,
  ref,
  ...props
}: HTMLAttributes<HTMLElement> & {
  as?: 'div' | 'section' | 'ul' | 'ol' | 'aside' | 'article' | 'figure' | 'button'
  pad?: keyof typeof pads
  tone?: keyof typeof tones
  clip?: keyof typeof clips
  size?: keyof typeof sizes
  raised?: boolean
  ref?: Ref<HTMLElement>
}) {
  return (
    <Tag
      ref={ref as Ref<never>}
      {...((Tag === 'button' ? { type: 'button' } : {}) as object)}
      className={cn(
        'min-w-0 border',
        Tag === 'button' && 'text-start hover:border-ink-4/40',
        pads[pad],
        tones[tone],
        clip && clips[clip],
        sizes[size],
        raised && 'shadow-raised',
        className,
      )}
      {...props}
    />
  )
}
