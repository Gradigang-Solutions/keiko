import type { JsonValue } from '@keiko/core'
import { useSyncExternalStore } from 'react'

/**
 * A setting shown with another value without changing it: the palette's live preview (12 · S4),
 * and Appearance's for the theme pointed at. The theme, card font and density read it over their
 * stored values; it goes when a value is applied, the palette closes or the pointer leaves.
 */
let previewed: { key: string; value: JsonValue } | null = null
const listeners = new Set<() => void>()

export function setPreview(next: { key: string; value: JsonValue } | null) {
  previewed = next
  for (const listener of listeners) listener()
}

/** The value previewed for `key`, if one is. */
export function usePreview(key: string): JsonValue | undefined {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => previewed,
  )
  return current?.key === key ? current.value : undefined
}
