import { useDirection } from '@keiko/ui-web/components/direction'
import { Tooltip, TooltipContent, TooltipTrigger } from '@keiko/ui-web/components/tooltip'
import { cn } from 'cn'
import type { ReactElement, ReactNode } from 'react'

/** The rail's items: icons only, each named in a tooltip beside it, toward the content. */
export function RailTip({
  rail,
  label,
  children,
}: {
  rail: boolean
  label: string
  children: ReactElement
}) {
  // direction-ok: Radix's sides are physical; this one faces the content in either direction.
  const side = useDirection() === 'rtl' ? 'left' : 'right'
  if (!rail) return children
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  )
}

/**
 * A sidebar link: a real link (new tab, copy address), which runs `run` (a `nav.*` command) on a
 * plain click. On the rail, its icon alone, `label` its name.
 */
export function NavItem(props: {
  href: string
  run: () => void
  active?: boolean
  icon?: ReactNode
  className?: string
  rail?: boolean
  label: string
  children: ReactNode
}) {
  const rail = props.rail ?? false
  return (
    <RailTip rail={rail} label={props.label}>
      <a
        href={props.href}
        aria-current={props.active ? 'page' : undefined}
        aria-label={rail ? props.label : undefined}
        onClick={(event) => {
          if (
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey ||
            event.button !== 0
          )
            return
          event.preventDefault()
          props.run()
        }}
        className={cn(
          'flex h-8 items-center gap-2.5 rounded-nav px-2.5 text-ink-2 transition-colors hover:bg-pane [&_svg]:size-4 [&_svg]:shrink-0',
          props.active &&
            'bg-surface font-medium text-ink-1 shadow-[0_0_0_1px_var(--line),0_1px_2px_rgba(20,20,30,0.04)] hover:bg-surface',
          props.className,
          rail && 'w-9 justify-center gap-0 px-0',
        )}
      >
        {props.icon}
        {!rail && props.children}
      </a>
    </RailTip>
  )
}
