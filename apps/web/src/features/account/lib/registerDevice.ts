import type { WebDevice } from '@/shared/lib/device'
import { deviceName } from './deviceName'

export const registerDevice = ({ bus, deviceId }: WebDevice) =>
  bus.execute('device.register', { deviceId, name: deviceName(), platform: 'web' })
