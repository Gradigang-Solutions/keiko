import { useEffect, useReducer } from 'react'
import type { WebDevice } from '@/app/device'
import { useDevice } from './deviceContext'
import type { Library } from './libraries'

const listeners = new Set<() => void>()

/** Reads the open library from the registry again (renamed, detached), for every screen showing it. */
export async function reloadLibrary(device: WebDevice): Promise<void> {
  Object.assign(device.library, await device.registry.get(device.library.id))
  for (const listener of listeners) listener()
}

/** The open library, as the registry has it: shown again when it changes (`reloadLibrary`). */
export function useOpenLibrary(): Library {
  const device = useDevice()
  const [, changed] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    listeners.add(changed)
    return () => {
      listeners.delete(changed)
    }
  }, [])
  return device.library
}
