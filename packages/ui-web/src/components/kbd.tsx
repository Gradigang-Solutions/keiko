import { cn } from '@keiko/ui-web/lib/utils'

/** One key, as the design system draws it: mono, hairline border, a heavier bottom edge. */
function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        'pointer-events-none inline-flex h-[18px] min-w-[18px] items-center justify-center gap-[3px] rounded-kbd border border-b-2 border-line bg-surface px-[5px] font-mono text-[11px] leading-none font-medium text-ink-3 select-none',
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
      className={cn('inline-flex items-center gap-1', className)}
      {...props}
    />
  )
}

export { Kbd, KbdGroup }
