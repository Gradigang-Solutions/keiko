import type { MessageKey } from '@keiko/i18n'
import { useEffect, useSyncExternalStore } from 'react'

/**
 * The side panel of the screen showing (the topic tree, Ask AI's chats, Settings' sections), as
 * that screen declares it: the top bar's button toggles it (`ui.sidePanel.set`), and the screen
 * keeps whether it's open.
 */
export interface SidePanel {
  open: boolean
  /** The button's name: "Show the topic tree". */
  label: MessageKey
  /** Shown on narrow windows too; otherwise from `lg` only, as the panel is. */
  narrow?: boolean
}

let current: SidePanel | null = null
const listeners = new Set<() => void>()
const notify = () => {
  for (const listener of listeners) listener()
}

/** Declares the screen's side panel while it's mounted; null when it has none showing. */
export function useOwnSidePanel(panel: SidePanel | null) {
  const { open, label, narrow } = panel ?? {}
  useEffect(() => {
    if (open === undefined || !label) return
    const mine: SidePanel = { open, label, ...(narrow ? { narrow } : {}) }
    current = mine
    notify()
    return () => {
      // Another screen may have declared its own since.
      if (current === mine) {
        current = null
        notify()
      }
    }
  }, [open, label, narrow])
}

/** The side panel of the screen showing, if it has one. */
export function useSidePanelShown(): SidePanel | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
  )
}
