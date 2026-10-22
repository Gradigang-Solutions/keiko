import { useSyncExternalStore } from 'react'

/** In memory only: a reload loses it, and a new one comes from Settings. */
let pending: string | null = null
let after: (() => void) | undefined
const listeners = new Set<() => void>()

function set(key: string | null) {
  pending = key
  for (const listener of listeners) listener()
}

export const showRecoveryKey = (key: string, then?: () => void) => {
  after = then
  set(key)
}

/** Hides the key and runs what was to follow it. */
export function closeRecoveryKey() {
  set(null)
  const next = after
  after = undefined
  next?.()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useRecoveryKey = () => useSyncExternalStore(subscribe, () => pending)

export const useRecoveryKeyShown = () => useSyncExternalStore(subscribe, () => pending !== null)

export function downloadRecoveryKey(key: string, heading: string) {
  const blob = new Blob([`${heading}\n\n${key}\n`], { type: 'text/plain' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'keiko-recovery-key.txt'
  link.click()
  URL.revokeObjectURL(link.href)
}
