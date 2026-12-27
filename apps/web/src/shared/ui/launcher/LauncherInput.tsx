import type { ComponentProps } from 'react'
import { optionId } from '@/shared/lib/launcherKeys'

export function LauncherInput({
  options,
  active,
  ...props
}: Omit<ComponentProps<'input'>, 'className'> & { options: string; active: number | null }) {
  return (
    <input
      // react-doctor-disable-next-line react-doctor/no-autofocus -- the user just opened this launcher to type
      autoFocus
      dir="auto"
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={active !== null}
      aria-controls={options}
      aria-activedescendant={active === null ? undefined : optionId(options, active)}
      className="min-w-0 flex-1 bg-transparent text-reading outline-none placeholder:text-ink-4"
      {...props}
    />
  )
}
