import { createContext, useContext } from 'react'
import type { WebDevice } from '@/shared/lib/device'

export const DeviceContext = createContext<WebDevice | null>(null)

export function useDevice(): WebDevice {
  const device = useContext(DeviceContext)
  if (!device) throw new Error('useDevice outside the device')
  return device
}
