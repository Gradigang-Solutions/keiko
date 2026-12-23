import { afterEach, expect, test, vi } from 'vitest'
import { createViewStore, type SyncView } from './view.ts'

vi.stubEnv('KEIKO_VERSION', '0.7.0')
const { newerThanApp, updateFor } = await import('./versions.ts')
const { versionNotice } = await import('./versionNotice.ts')

const release = (version: string) =>
  `https://github.com/Gradigang-Solutions/keiko/releases/tag/v${version}`

const view = (patch: Partial<SyncView> = {}): SyncView => ({ ...createViewStore().get(), ...patch })

afterEach(() => vi.unstubAllGlobals())

test('an update is the server’s release, when it’s newer and of the app’s kind', () => {
  expect(updateFor('0.8.0', '0.7.0')).toBe(release('0.8.0'))
  expect(updateFor('0.8.0-rc.10', '0.8.0-rc.9')).toBe(release('0.8.0-rc.10'))
  expect(updateFor('0.8.0-rc.0', '0.7.0')).toBeNull()
  expect(updateFor('0.8.0', '0.8.0-rc.1')).toBeNull()
  expect(updateFor('0.6.9', '0.7.0')).toBeNull()
  expect(updateFor('0.7.0', '0.7.0')).toBeNull()
})

test('a refusal says which side to update, before any update', () => {
  const tooOld = { kind: 'appTooOld', version: '0.8.0' }
  expect(versionNotice(view({ outdated: true, newer: '0.8.0' }), null)).toEqual(tooOld)
  expect(versionNotice(view({ state: 'blocked', newer: '0.8.0' }), '0.8.0')).toEqual(tooOld)
  expect(versionNotice(view({ state: 'blocked' }), null)).toEqual({ ...tooOld, version: null })
  expect(versionNotice(view({ behind: { version: '0.6.0' }, newer: '0.8.0' }), null)).toEqual({
    kind: 'serverTooOld',
    version: '0.6.0',
  })
})

test('an update is unseen until its version is seen', () => {
  const update = { kind: 'update', version: '0.8.0' }
  const newer = view({ newer: '0.8.0' })
  expect(versionNotice(newer, null)).toEqual({ ...update, unseen: true })
  expect(versionNotice(newer, '0.7.5')).toEqual({ ...update, unseen: true })
  expect(versionNotice(newer, '0.8.0')).toEqual({ ...update, unseen: false })
})

test('an app newer than its server, or as new, is told nothing', () => {
  for (const server of ['0.6.0', '0.7.0', null]) {
    expect(versionNotice(view({ newer: newerThanApp(server) }), null)).toBeNull()
  }
})

test('the Android app is told only of an update it can install', () => {
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true, Plugins: { KeikoShell: {} } })
  expect(versionNotice(view({ newer: '0.8.0-rc.0' }), null)).toBeNull()
  expect(versionNotice(view({ newer: '0.8.0' }), null)).toMatchObject({ kind: 'update' })
})
