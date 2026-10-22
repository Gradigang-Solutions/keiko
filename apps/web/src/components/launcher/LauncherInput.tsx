import type { ComponentProps } from 'react'

export function LauncherInput(props: Omit<ComponentProps<'input'>, 'className'>) {
  return (
    <input
      autoFocus
      dir="auto"
      className="min-w-0 flex-1 bg-transparent text-reading outline-none placeholder:text-ink-4"
      {...props}
    />
  )
}
