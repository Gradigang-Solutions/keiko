import { expect, test } from 'vitest'
import { createTestApp, createTestServer } from '../src/testing/index.ts'

test('account.delete deletes the account on the server', async () => {
  const app = createTestApp()
  await app.bus.execute('account.delete', undefined, { confirmed: true })
  expect(app.account.state).toMatchObject({ deleted: true, devices: new Set() })
})

test('account.delete from an old session asks for a fresh sign-in by its error code', async () => {
  const app = createTestApp()
  app.account.state.freshSignIn = false
  await expect(
    app.bus.execute('account.delete', undefined, { confirmed: true }),
  ).rejects.toMatchObject({ code: 'freshSignInRequired' })
  expect(app.account.state.deleted).toBe(false)
})

test('device.remove signs a device out; removing it again changes nothing', async () => {
  const app = createTestApp()
  await app.bus.execute('device.remove', { deviceId: 'phone' }, { confirmed: true })
  await app.bus.execute('device.remove', { deviceId: 'phone' }, { confirmed: true })
  expect([...app.account.state.devices]).toEqual(['device-test'])
})

test('account.signInMethod.remove removes one, never the last; removing it again changes nothing', async () => {
  const app = createTestApp()
  app.account.state.signInMethods.set('github-1', { kind: 'github', name: null, addedAt: 1 })
  const remove = (id: string) =>
    app.bus.execute('account.signInMethod.remove', { id }, { confirmed: true })

  await remove('github-1')
  await remove('github-1')
  await expect(remove('passkey-1')).rejects.toMatchObject({ code: 'failed' })
  expect(await app.bus.query('account.signInMethod.list')).toMatchObject([{ id: 'passkey-1' }])
})

test('account.passkey.rename renames a passkey; renaming it again changes nothing', async () => {
  const app = createTestApp()
  const rename = () =>
    app.bus.execute('account.passkey.rename', { id: 'passkey-1', name: '  Work laptop ' })

  await rename()
  await rename()
  expect(await app.bus.query('account.signInMethod.list')).toMatchObject([
    { id: 'passkey-1', name: 'Work laptop' },
  ])
})

const ada = { userId: 'user-ada', name: 'Ada', email: 'ada@example.org', image: null }
const accountRow = (app: ReturnType<typeof createTestApp>) => app.store.get('account', 'device')
const deckNames = async (app: ReturnType<typeof createTestApp>) =>
  (await app.store.all('decks')).map((deck) => deck.name).toSorted()

test('account.signIn records the account on the device; account.signOut forgets it, keeping the library', async () => {
  const app = createTestApp()
  await app.bus.execute('account.signIn', { account: ada })
  await app.bus.execute('account.signIn', { account: ada })
  expect(await accountRow(app)).toMatchObject({
    userId: 'user-ada',
    name: 'Ada',
    libraryUserId: 'user-ada',
  })
  expect(app.runs.at(-1)!.tables).toEqual([])

  await app.bus.execute('account.signOut', undefined, { confirmed: true })
  expect(await accountRow(app)).toMatchObject({
    userId: null,
    name: null,
    libraryUserId: 'user-ada',
  })
  expect(app.account.state.signOuts).toBe(1)
})

test('a library that never synced attaches to the first account; another account is refused', async () => {
  const app = createTestApp()
  await app.bus.execute('deck.create', { name: 'Offline', color: 'blue' })
  await app.bus.execute('account.signIn', { account: ada })
  await app.bus.execute('account.signOut', undefined, { confirmed: true })

  await expect(
    app.bus.execute('account.signIn', { account: { ...ada, userId: 'user-bob', name: 'Bob' } }),
  ).rejects.toThrow('another account’s library')
  expect(app.account.state.signOuts).toBe(2)
  expect(await accountRow(app)).toMatchObject({ userId: null, libraryUserId: 'user-ada' })
})

test('account.profile.update renames the account on the server and here', async () => {
  const app = createTestApp()
  await app.bus.execute('account.signIn', { account: { ...ada, name: 'Keiko' } })
  await app.bus.execute('account.profile.update', { name: ' Ada ' })
  expect(app.account.state.name).toBe('Ada')
  expect(await accountRow(app)).toMatchObject({ userId: 'user-ada', name: 'Ada' })
})

test('account.profile.update sets a picture from a file on this device, and removes it', async () => {
  const app = createTestApp()
  await app.bus.execute('account.signIn', { account: ada })
  const picture = 'a'.repeat(64)
  app.files.upload(picture)

  await app.bus.execute('account.profile.update', { image: picture })
  expect(app.account.state.pictures).toEqual([picture])
  expect(app.account.state.image).toBe(`https://keiko.test/pictures/user-ada/${picture}`)
  expect(await accountRow(app)).toMatchObject({
    image: `https://keiko.test/pictures/user-ada/${picture}`,
  })

  await app.bus.execute('account.profile.update', { image: null })
  expect(app.account.state.image).toBeNull()
  expect(await accountRow(app)).toMatchObject({ image: null, name: ada.name })
})

test('account.useOffline records the choice once', async () => {
  const app = createTestApp()
  await app.bus.execute('account.useOffline')
  await app.bus.execute('account.useOffline')
  expect(await accountRow(app)).toMatchObject({ offline: true, userId: null })
  expect(app.runs.at(-1)!.tables).toEqual([])
})

test('device.register makes the session this device, listed by device.list; registering again changes nothing', async () => {
  const app = createTestApp()
  const device = { deviceId: 'laptop', name: 'Chrome on macOS', platform: 'web' }
  await app.bus.execute('device.register', device)
  await app.bus.execute('device.register', device)
  expect([...app.account.state.devices]).toEqual(['device-test', 'phone', 'laptop'])
  expect(await app.bus.query('device.list')).toContainEqual({
    deviceId: 'laptop',
    name: 'Chrome on macOS',
    platform: 'web',
    lastSyncAt: null,
  })
})

test('an offline library reaches an empty account as it is, and rebases onto one with data', async () => {
  const server = createTestServer()
  const first = createTestApp({ server, deviceId: 'first' })
  const second = createTestApp({ server, deviceId: 'second' })
  await first.bus.execute('deck.create', { name: 'From the first', color: 'blue' })
  await second.bus.execute('deck.create', { name: 'From the second', color: 'green' })
  for (const app of [first, second]) await app.bus.execute('account.signIn', { account: ada })

  await first.bus.execute('sync.run')
  expect(await server.head('user-test')).toBeGreaterThan(0)
  await second.bus.execute('sync.run')
  await first.bus.execute('sync.run')

  expect(await deckNames(first)).toEqual(['From the first', 'From the second'])
  expect(await deckNames(second)).toEqual(await deckNames(first))
})
