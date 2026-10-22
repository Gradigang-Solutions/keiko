import { useDirection } from '@keiko/ui-web/components/direction'
import { Tooltip, TooltipContent, TooltipTrigger } from '@keiko/ui-web/components/tooltip'
import { cn } from '@keiko/ui-web/lib/utils'
import type { MouseEvent, ReactElement, ReactNode } from 'react'
import { CountBadge } from './CountBadge'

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

const plainClick = (event: MouseEvent) =>
  !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0

/** A sidebar row: a real link when it has `href` (new tab, copy address), else a button. */
export function NavItem(props: {
  href?: string
  run: () => void
  active?: boolean
  icon?: ReactNode
  rail?: boolean
  label: string
  count?: string
  title?: string
  className?: string
  children?: ReactNode
}) {
  const rail = props.rail ?? false
  const className = cn(
    'relative flex h-8 items-center gap-2.5 rounded-nav px-2.5 text-ink-2 transition-colors hover:bg-pane [&_svg]:size-4 [&_svg]:shrink-0',
    props.active && 'bg-surface font-medium text-ink-1 shadow-selected hover:bg-surface',
    props.className,
    rail && 'w-9 justify-center gap-0 px-0',
  )
  const content = (
    <>
      {props.icon}
      {!rail &&
        (props.children ?? <span className="min-w-0 truncate text-start">{props.label}</span>)}
      {props.count !== undefined && (
        <CountBadge count={props.count} place={rail ? 'rail' : 'inline'} />
      )}
    </>
  )
  const shared = {
    'aria-label': rail ? props.label : undefined,
    title: rail ? undefined : props.title,
    className,
  }
  return (
    <RailTip rail={rail} label={props.label}>
      {props.href === undefined ? (
        <button type="button" {...shared} onClick={props.run}>
          {content}
        </button>
      ) : (
        <a
          href={props.href}
          aria-current={props.active ? 'page' : undefined}
          {...shared}
          onClick={(event) => {
            if (!plainClick(event)) return
            event.preventDefault()
            props.run()
          }}
        >
          {content}
        </a>
      )}
    </RailTip>
  )
}
