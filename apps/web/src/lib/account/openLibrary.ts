import { useEffect, useReducer } from 'react'
import type { WebDevice } from '@/lib/device/types'
import { useDevice } from '@/lib/device/DeviceContext'
import type { Library } from '@/lib/account/library'

const listeners = new Set<() => void>()

export async function reloadLibrary(device: WebDevice): Promise<void> {
  Object.assign(device.library, await device.registry.get(device.library.id))
  for (const listener of listeners) listener()
}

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
