import type { CommandId } from '@keiko/commands'
import { useEffect, useEffectEvent, type RefObject } from 'react'
import { pressedKeys } from '@/shared/lib/keyNames'
import { useShortcuts } from './useShortcuts'

// Radix marks its open dialogs and menus with data-state.
const OPEN_OVERLAY = ['dialog', 'alertdialog', 'menu']
  .map((role) => `[role="${role}"][data-state="open"]`)
  .join(', ')

// Global commands a screen on view runs itself, with what a key alone can't give (Review's Undo
// takes back only the session's steps).
export const claimed = new Map<string, number>()

export function useScreenKeys(
  scope: string,
  handlers: Partial<Record<CommandId, () => void>>,
  extra: Readonly<Record<string, () => void>> = {},
  /** Set when the screen is itself in a dialog: that dialog doesn't block its keys. */
  container?: RefObject<HTMLElement | null>,
) {
  const bindings = useShortcuts(scope)
  const globals = useShortcuts()
  const handlerOf = useEffectEvent(
    (id: CommandId | undefined, keys: string) => (id && handlers[id]) ?? extra[keys],
  )
  const globalIds = new Set(globals.values())
  const ids = Object.keys(handlers).filter((id) => globalIds.has(id))
  const claims = ids.join(' ')
  useEffect(() => {
    const own = claims ? claims.split(' ') : []
    for (const id of own) claimed.set(id, (claimed.get(id) ?? 0) + 1)
    return () => {
      for (const id of own) {
        const left = (claimed.get(id) ?? 1) - 1
        if (left > 0) claimed.set(id, left)
        else claimed.delete(id)
      }
    }
  }, [claims])
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const keys = pressedKeys(event)
      if (!keys) return
      // A dialog or menu over the screen takes the keys: Space or a digit never acts behind it.
      const own = container?.current
      for (const overlay of document.querySelectorAll(OPEN_OVERLAY)) {
        if (!own || !overlay.contains(own)) return
      }
      // A focused button or link does its own thing with Space and Enter.
      const target = event.target as HTMLElement | null
      if ((keys === 'Space' || keys === 'Enter') && target?.closest('button, a, [role="menuitem"]'))
        return
      const id = (bindings.get(keys) ?? globals.get(keys)) as CommandId | undefined
      const run = handlerOf(id, keys)
      if (!run || event.repeat) return
      event.preventDefault()
      run()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [bindings, globals, container])
}
