import type { WebDevice } from '@/shared/lib/device'
import { endReminders } from '@/shared/lib/native/reminders'

const signingOut = new Set(['account.signOut', 'account.delete'])

type Run = (id: string, ...rest: unknown[]) => Promise<unknown>

export function endingReminders(device: WebDevice): WebDevice {
  const execute = device.bus.execute as unknown as Run
  const { remove } = device.registry
  const run: Run = (id, ...rest) =>
    signingOut.has(id)
      ? endReminders(device.library.id, false, () => execute(id, ...rest))
      : execute(id, ...rest)
  return {
    ...device,
    bus: { ...device.bus, execute: run as never },
    registry: {
      ...device.registry,
      remove: (id) => endReminders(id, id === device.library.id, () => remove(id)),
    },
  }
}
