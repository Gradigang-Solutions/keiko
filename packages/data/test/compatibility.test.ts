import { describe, expect, test } from 'vitest'
import {
  compareVersions,
  compatibility,
  readRelease,
  serverRelease,
} from '../src/sync/compatibility.ts'

const app = (version: string, server = '>=0.7.0', accepted = '>=0.7.0') => ({
  version,
  compatibility: { server, app: accepted },
})

const server = (version: string | null, accepted: string | null = '>=0.7.0') => ({
  version,
  app: accepted,
})

describe('app and server versions', () => {
  test('sync while each is in the other’s range, whichever is newer', () => {
    expect(compatibility(server('0.7.2'), app('0.7.2'))).toBe('compatible')
    expect(compatibility(server('0.9.0'), app('0.7.0'))).toBe('compatible')
    expect(compatibility(server('0.7.0'), app('0.9.0'))).toBe('compatible')
    expect(compatibility(server('0.7.0'), app('0.9.0', '>=0.8.0'))).toBe('serverTooOld')
    expect(compatibility(server('0.9.0', '>=0.8.0'), app('0.7.0'))).toBe('appTooOld')
  })

  test('count a candidate as a version like any other', () => {
    expect(compatibility(server('0.8.0-rc.0'), app('0.8.0'))).toBe('compatible')
    expect(compatibility(server('0.8.0'), app('0.8.0', '>=0.8.0-rc.0'))).toBe('compatible')
    expect(compatibility(server('0.8.0-rc.0'), app('0.8.0', '>=0.8.0'))).toBe('serverTooOld')
    expect(compatibility(server('0.9.0', '>=0.8.0-rc.0'), app('0.8.0-rc.1'))).toBe('compatible')
  })

  test('can leave a gap for a hotfix', () => {
    const range = '0.7.3 || >=0.8.0'
    expect(compatibility(server('0.7.3'), app('0.9.0', range))).toBe('compatible')
    expect(compatibility(server('0.7.4'), app('0.9.0', range))).toBe('serverTooOld')
    expect(compatibility(server('0.8.0'), app('0.9.0', range))).toBe('compatible')
  })

  test('refuse a server stating no version', () => {
    expect(compatibility(server(null), app('0.7.0'))).toBe('serverTooOld')
    expect(compatibility(server('x'), app('0.7.0'))).toBe('serverTooOld')
  })

  test('accept the app when the server states no range it can read', () => {
    expect(compatibility(server('0.7.0', null), app('0.1.0'))).toBe('compatible')
    expect(compatibility(server('0.7.0', 'newer'), app('0.1.0'))).toBe('compatible')
  })

  test('are read from the server’s headers', () => {
    const headers = new Map([
      ['Keiko-Version', '0.8.0'],
      ['Keiko-Compatible-App', '>=0.7.0'],
    ])
    expect(serverRelease({ get: (name) => headers.get(name) ?? null })).toEqual(
      server('0.8.0', '>=0.7.0'),
    )
    expect(serverRelease({ get: () => null })).toEqual(server(null, null))
  })

  test('stand in for next, in a manifest’s ranges', () => {
    expect(readRelease(app('0.8.0-rc.0', '>=next', '0.7.3 || >=next'))).toEqual(
      app('0.8.0-rc.0', '>=0.8.0-rc.0', '0.7.3 || >=0.8.0-rc.0'),
    )
    expect(readRelease(app('0.8.0', '>=0.8.0-next.1', '>=nextish')).compatibility).toEqual({
      server: '>=0.8.0-next.1',
      app: '>=nextish',
    })
  })

  test('are ordered as semver orders them', () => {
    expect(compareVersions('0.8.0', '0.8.0-rc.1')).toBe(1)
    expect(compareVersions('0.8.0-rc.2', '0.8.0-rc.10')).toBe(-1)
    expect(compareVersions('0.8.0', '0.8.0')).toBe(0)
  })
})
