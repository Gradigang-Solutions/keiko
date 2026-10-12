import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

/**
 * A sidebar link: a real link (new tab, copy address), which runs `run` (a `nav.*` command) on a
 * plain click.
 */
export function NavItem(props: {
  href: string
  run: () => void
  active?: boolean
  icon?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <a
      href={props.href}
      aria-current={props.active ? 'page' : undefined}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
          return
        event.preventDefault()
        props.run()
      }}
      className={cn(
        'flex h-8 items-center gap-2.5 rounded-nav px-2.5 text-ink-2 transition-colors hover:bg-pane [&_svg]:size-4 [&_svg]:shrink-0',
        props.active &&
          'bg-surface font-medium text-ink-1 shadow-[0_0_0_1px_var(--line),0_1px_2px_rgba(20,20,30,0.04)] hover:bg-surface',
        props.className,
      )}
    >
      {props.icon}
      {props.children}
    </a>
  )
}
