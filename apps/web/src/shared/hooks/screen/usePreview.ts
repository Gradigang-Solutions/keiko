import type { JsonValue } from '@keiko/core'
import { useSyncExternalStore } from 'react'

// A value shown without changing the setting; it goes when a value is applied, the palette closes
// or the pointer leaves.
let previewed: { key: string; value: JsonValue } | null = null
const listeners = new Set<() => void>()

export function setPreview(next: { key: string; value: JsonValue } | null) {
  previewed = next
  for (const listener of listeners) listener()
}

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
