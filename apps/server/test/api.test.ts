import { createTestApp } from '@keiko/commands/testing'
import { afterAll, expect, test } from 'vitest'
import { createHttpTestServer, httpBackend, pool } from './syncBackend.ts'

afterAll(async () => {
  await httpBackend.cleanup?.()
  await pool.end()
})

test('two devices pushing at once through two server processes: one goes first, each seq is used once', async () => {
  const first = await createHttpTestServer()
  const second = await createHttpTestServer({ users: first.users })
  const mac = createTestApp({ server: first.server, deviceId: 'mac' })
  const phone = createTestApp({ server: second.server, deviceId: 'phone' })
  await mac.bus.execute('deck.create', { name: 'From the Mac', color: 'blue' })
  await phone.bus.execute('deck.create', { name: 'From the phone', color: 'blue' })

  await Promise.all([mac.bus.execute('sync.run'), phone.bus.execute('sync.run')])
  await mac.bus.execute('sync.run')

  const log = await (await first.server.projection('user-test')).events()
  expect(log.map((event) => event.seq)).toEqual(log.map((_, i) => i + 1))
  for (const device of [mac, phone]) {
    const names = (await device.bus.query('deck.list')).map((deck) => deck.name)
    expect(names).toEqual(expect.arrayContaining(['From the Mac', 'From the phone']))
  }
})

test('a request without a signed-in user is refused', async () => {
  const { app } = await createHttpTestServer()
  for (const [method, path] of [
    ['GET', '/sync/pull?after=0'],
    ['POST', '/sync/push'],
    ['POST', '/sync/overwrite'],
    ['GET', '/sync/status'],
  ] as const) {
    expect((await app.request(path, { method })).status).toBe(401)
  }
})

test('one user never reads another’s stream', async () => {
  const { server } = await createHttpTestServer()
  const alice = createTestApp({ server, deviceId: 'mac', userId: 'alice' })
  await alice.bus.execute('deck.create', { name: 'Alice’s', color: 'blue' })
  await alice.bus.execute('sync.run')

  expect(await server.head('alice')).toBeGreaterThan(0)
  expect(await server.forUser('bob').pull(0, null)).toMatchObject({ head: 0, events: [] })
  const bob = createTestApp({ server, deviceId: 'phone', userId: 'bob' })
  await bob.bus.execute('sync.run')
  expect(await bob.bus.query('deck.list')).toEqual([])
})
