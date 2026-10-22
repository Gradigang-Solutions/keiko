import type { KeyboardEvent } from 'react'

interface LauncherKeys {
  /** How many rows there are to move through. */
  count: number
  setActive: (move: (active: number) => number) => void
  open: () => void
  ask: () => void
}

/**
 * The launcher input's own keys: the arrows move through the rows, Enter opens the active one,
 * Mod+Enter asks the AI. True when the key was one of them.
 */
export function launcherKey(event: KeyboardEvent, { count, setActive, open, ask }: LauncherKeys) {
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
