import { cn } from '@keiko/ui-web/lib/utils'
import type { MouseEvent, ReactNode } from 'react'
import { CountBadge } from './CountBadge'
import { RailTip } from './RailTip'

const plainClick = (event: MouseEvent) =>
  !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0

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
