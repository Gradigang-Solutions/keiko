import { cn } from '../lib/utils'

/** Hidden at phone width (`sm`, as `usePhone`): a phone has no keyboard. */
function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        'pointer-events-none inline-flex h-[18px] max-sm:hidden min-w-[18px] items-center justify-center gap-0.75 rounded-kbd border border-b-2 border-line bg-surface px-1.25 font-mono text-micro leading-none font-medium text-ink-3 select-none',
        "[&_svg:not([class*='size-'])]:size-[10px]",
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
