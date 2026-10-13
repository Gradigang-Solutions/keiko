import type { UiAction, UiService } from '@keiko/commands'
import { useEffect, useRef } from 'react'

type Type = UiAction['type']
type ActionOf<T extends Type> = Extract<UiAction, { type: T }>

const listeners = new Map<Type, Set<(action: UiAction) => void>>()

/**
 * The `ui` service's `act`: hands what a `ui.*` command asked to whoever on screen handles it (a
 * screen for its own state, the app for the create modals and the card editor). Nobody listening:
 * nothing to do on this screen.
 */
export const act: UiService['act'] = (action) => {
  for (const listener of listeners.get(action.type) ?? []) listener(action)
}

/** Handles one kind of `ui.*` action while the component is mounted. */
export function useUiAction<T extends Type>(type: T, handle: (action: ActionOf<T>) => void) {
  const latest = useRef(handle)
  latest.current = handle
  useEffect(() => {
    const listener = (action: UiAction) => latest.current(action as ActionOf<T>)
    const set = listeners.get(type) ?? new Set()
    set.add(listener)
    listeners.set(type, set)
    return () => {
      set.delete(listener)
    }
  }, [type])
}
