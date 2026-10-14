import { createContext, useContext } from 'react'
import type { WebDevice } from '@/app/device'

export const DeviceContext = createContext<WebDevice | null>(null)

/** The running device: its bus and stores. */
export function useDevice(): WebDevice {
  const device = useContext(DeviceContext)
  if (!device) throw new Error('useDevice outside the device')
  return device
}
