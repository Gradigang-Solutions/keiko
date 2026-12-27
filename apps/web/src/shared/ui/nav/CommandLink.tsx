import type { ComponentProps, MouseEvent } from 'react'

const plainClick = (event: MouseEvent) =>
  !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0

export function CommandLink({
  href,
  current = false,
  run,
  onClick,
  children,
  ...anchor
}: Omit<ComponentProps<'a'>, 'href' | 'aria-current'> & {
  href: string
  current?: boolean
  run: () => void
}) {
  return (
    <a
      {...anchor}
      href={href}
      aria-current={current ? 'page' : undefined}
      onClick={(event) => {
        onClick?.(event)
        if (!plainClick(event)) return
        event.preventDefault()
        run()
      }}
    >
      {children}
    </a>
  )
}
