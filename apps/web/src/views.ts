import type { DeckSort, UiService } from '@keiko/commands'
import { useSyncExternalStore } from 'react'

/**
 * How screens show their content on this device (`ui.*` view commands): remembered per library
 * in the browser's storage, a convenience that can be lost (a private window, cleared data).
 */
interface Views {
  'home.deckSort': DeckSort
}

const defaults: Views = { 'home.deckSort': 'due' }

let library = 'none'
const listeners = new Set<() => void>()
const key = (name: keyof Views) => `keiko.view.${library}.${name}`

/** The library the views belong to (set when it opens). */
export function viewsFor(libraryId: string) {
  library = libraryId
}

function read<K extends keyof Views>(name: K): Views[K] {
  try {
    return (localStorage.getItem(key(name)) as Views[K] | null) ?? defaults[name]
  } catch {
    return defaults[name]
  }
}

/** The `ui` service's part that remembers views. */
export const setView: UiService['setView'] = (name, value) => {
  try {
    localStorage.setItem(key(name), value)
  } catch {
    // Storage unavailable: the choice holds until the page is left.
    defaults[name] = value
  }
  for (const listener of listeners) listener()
}

export function useView<K extends keyof Views>(name: K): Views[K] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => read(name),
  )
}
