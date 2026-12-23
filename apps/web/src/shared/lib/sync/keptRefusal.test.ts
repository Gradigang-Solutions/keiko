import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { SyncView } from './view.ts'

const stored = new Map<string, string>()

beforeEach(() => {
  stored.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

async function start(app: string, library = 'mine') {
  vi.resetModules()
  vi.stubEnv('KEIKO_VERSION', app)
  const { createViewStore } = await import('./view.ts')
  const { keepRefusal } = await import('./keptRefusal.ts')
  const view = createViewStore()
  keepRefusal(library, view)
  return view
}

const told = ({ behind, outdated, newer }: SyncView) => ({ behind, outdated, newer })
const nothing = { behind: null, outdated: false, newer: null }
const refusal = { behind: null, outdated: true, newer: '0.9.0' }

test('a refusal outlives a restart, for its own library', async () => {
  const view = await start('0.7.0')
  view.set(refusal)
  view.set({ state: 'offline' })
  expect(told((await start('0.7.0')).get())).toEqual(refusal)
  expect(told((await start('0.7.0', 'other')).get())).toEqual(nothing)
})

test('a refusal is forgotten once lifted, or once the app’s version changes', async () => {
  const view = await start('0.7.0')
  view.set(refusal)
  view.set({ outdated: false })
  expect(told((await start('0.7.0')).get())).toEqual(nothing)
  view.set(refusal)
  expect(told((await start('0.8.0')).get())).toEqual(nothing)
  expect(stored.size).toBe(0)
})
