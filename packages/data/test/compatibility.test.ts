import { expect, test } from 'vitest'
import { compatibility, serverRange } from '../src/sync/compatibility.ts'

test('app and server sync while each is in the other’s range', () => {
  const app = { protocol: 5, oldestServer: 3 }
  expect(compatibility({ protocol: 5, oldestApp: 5 }, app)).toBe('compatible')
  expect(compatibility({ protocol: 3, oldestApp: 1 }, app)).toBe('compatible')
  expect(compatibility({ protocol: 9, oldestApp: 5 }, app)).toBe('compatible')
  expect(compatibility({ protocol: 2, oldestApp: 1 }, app)).toBe('serverTooOld')
  expect(compatibility({ protocol: 9, oldestApp: 6 }, app)).toBe('appTooOld')
  expect(serverRange({ get: () => null })).toEqual({ protocol: 0, oldestApp: 0 })
  expect(serverRange({ get: () => 'x' })).toEqual({ protocol: 0, oldestApp: 0 })
})
