import { cn } from '../lib/utils'

export type KbdTone = 'default' | 'onBrand'

const tones: Record<KbdTone, string> = {
  default: 'border-line bg-surface text-ink-3',
  onBrand: 'border-on-brand/30 bg-on-brand/15 text-on-brand',
}

/** Hidden at phone width (`sm`, as `usePhone`): a phone has no keyboard. */
function Kbd({
  className,
  tone = 'default',
  ...props
}: React.ComponentProps<'kbd'> & { tone?: KbdTone }) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        'pointer-events-none inline-flex h-[18px] max-sm:hidden min-w-[18px] items-center justify-center gap-0.75 rounded-kbd border border-b-2 px-1.25 font-mono text-micro leading-none font-medium select-none',
        "[&_svg:not([class*='size-'])]:size-[10px]",
        tones[tone],
        className,
      )}
      {...props}
    />
  )
}

function KbdGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn('inline-flex items-center gap-1 max-sm:hidden', className)}
      {...props}
    />
  )
}

export { Kbd, KbdGroup }
