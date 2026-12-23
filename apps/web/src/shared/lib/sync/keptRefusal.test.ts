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

async function failing() {
  vi.stubGlobal('navigator', { onLine: true })
  const view = await start('0.7.0')
  const { failure } = await import('./failure.ts')
  const { receiveError, sendError } = await import('../../../worker/errors.ts')
  const kept = (error: unknown, before: Partial<SyncView> = refusal) => {
    view.set({ ...nothing, ...before })
    view.set(failure(receiveError(sendError(error))))
    return told(view.get())
  }
  return { view, kept }
}

test('any other answer of the server lifts a refusal, but not rows the app can’t read', async () => {
  const { kept } = await failing()
  const { CommandError } = await import('@keiko/commands')
  const { NEWER_APP } = await import('@keiko/data')
  const behind = { behind: { version: '0.6.0' } }
  const refused = new CommandError('failed', 'The server refused a change: too far ahead')
  const noRoom = Object.assign(new Error('No room'), { name: 'FileError', status: 413 })
  expect(kept(refused, behind)).toEqual(nothing)
  expect(kept(noRoom)).toEqual({ ...nothing, newer: '0.9.0' })
  expect(kept(new CommandError('failed', NEWER_APP), behind)).toEqual({
    ...nothing,
    outdated: true,
  })
  expect(kept(new CommandError('unavailable', 'Not now'))).toEqual(refusal)
})

test('a server that can’t be reached is offline and keeps a refusal, a fault is neither', async () => {
  const { view, kept } = await failing()
  const { serverFetch } = await import('./serverFetch.ts')
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
  const unreached = await serverFetch('/api/sync/pull', { method: 'GET', headers: {} }).catch(
    (error: unknown) => error,
  )
  expect(kept(unreached)).toEqual(refusal)
  expect(view.get().state).toBe('offline')
  expect(kept(new TypeError('x is undefined'))).toEqual(refusal)
  expect(view.get()).toMatchObject({ state: 'failed', reason: 'x is undefined' })
})
