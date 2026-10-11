import { expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'

test('account.delete deletes the account on the server', async () => {
  const app = createTestApp()
  await app.bus.execute('account.delete', undefined, { confirmed: true })
  expect(app.account.state).toMatchObject({ deleted: true, devices: new Set() })
})

test('device.remove signs a device out; removing it again changes nothing', async () => {
  const app = createTestApp()
  await app.bus.execute('device.remove', { deviceId: 'phone' }, { confirmed: true })
  await app.bus.execute('device.remove', { deviceId: 'phone' }, { confirmed: true })
  expect([...app.account.state.devices]).toEqual(['device-test'])
})
