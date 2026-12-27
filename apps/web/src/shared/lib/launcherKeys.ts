import type { KeyboardEvent } from 'react'
import { composing } from './composing'

export const optionId = (list: string, index: number | 'ask') => `${list}-${index}`

interface LauncherKeys {
  count: number
  setActive: (move: (active: number) => number) => void
  open: () => void
  ask: () => void
}

export function launcherKey(event: KeyboardEvent, { count, setActive, open, ask }: LauncherKeys) {
  if (composing(event)) return true
  const enter = event.key === 'Enter'
  const act =
    event.key === 'ArrowDown'
      ? () => setActive((i) => Math.min(count - 1, i + 1))
      : event.key === 'ArrowUp'
        ? () => setActive((i) => Math.max(0, i - 1))
        : enter && (event.metaKey || event.ctrlKey)
          ? ask
          : enter
            ? open
            : null
  if (!act) return false
  event.preventDefault()
  act()
  return true
}
