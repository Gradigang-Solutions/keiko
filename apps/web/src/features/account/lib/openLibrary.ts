import type { WebDevice } from '@/shared/lib/device'

const listeners = new Set<() => void>()

export async function reloadLibrary(device: WebDevice): Promise<void> {
  Object.assign(device.library, await device.registry.get(device.library.id))
  for (const listener of listeners) listener()
}

export function onLibraryReload(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
