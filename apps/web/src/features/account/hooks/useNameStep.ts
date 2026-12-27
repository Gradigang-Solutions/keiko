import { useSyncExternalStore } from 'react'

/** In session storage, so the question survives the reload into the new library. */
const asked = 'keiko:askName'
const listeners = new Set<() => void>()

const set = (userId: string | null) => {
  if (userId === null) sessionStorage.removeItem(asked)
  else sessionStorage.setItem(asked, userId)
  for (const listener of listeners) listener()
}

export const askName = (userId: string) => set(userId)
export const endNameStep = () => set(null)

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useNameStep = () =>
  useSyncExternalStore(subscribe, () => sessionStorage.getItem(asked))
