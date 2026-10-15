import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { Dexie } from 'dexie'
import { afterEach, expect, test } from 'vitest'
import { eventCatalog, type KeikoEvent } from '@keiko/core'
import { deviceStoreContract, storeContract } from '@keiko/data/contract'
import { openDexieStore, type DexieStore } from '../src/index.ts'

// IndexedDB in memory; each test's stores get databases of their own.
const indexedDB = new IDBFactory()
const open: DexieStore[] = []
let n = 0

// Listener errors are part of the contract under test, not reports to make.
const quiet = { onListenerError: () => {} }
// Tiny chunks, and a rebase builds aside from a few staged events: the tests reach the paths a
// long history takes (tables written out by pages mid-build, the stage projected aside).
const paged = { chunk: 16, asideFrom: 3 }

async function openStore(name: string, options = {}) {
  const store = await openDexieStore({
    name,
    indexedDB,
    IDBKeyRange,
    ...quiet,
    ...paged,
    ...options,
  })
  open.push(store)
  return store
}

const names = new WeakMap<DexieStore, string>()

async function create(options = {}) {
  const name = `keiko-${++n}`
  const store = await openStore(name, options)
  names.set(store, name)
  return store
}

async function cleanup() {
  for (const store of open.splice(0)) store.close()
}

// The suites clean up after their own tests; this covers the ones below.
afterEach(cleanup)

storeContract('dexie', { create, cleanup })
deviceStoreContract('dexie', {
  create,
  async reopen(store) {
    const name = names.get(store as DexieStore)!
    const reopened = await openStore(name)
    names.set(reopened, name)
    return reopened
  },
  cleanup,
  // Storing 150,000 events in `fake-indexeddb` takes most of 30 s on CI; the store writes and
  // builds by pages (and chunks of 16 here), so 30,000 crosses them as many times as matters.
  largeLog: 30_000,
})

test('rows stored before an index existed are in it once the store opens', async () => {
  const store = await create()
  const card = { noteId: 'note-1', deckId: 'deck-a', slot: 'card1', flag: null }
  const created = {
    id: 'event-card',
    seq: null,
    epoch: 'epoch-1',
    type: 'CardCreated',
    version: eventCatalog.CardCreated.version,
    entity: { kind: 'card', id: 'card-1' },
    data: { card: { ...card, suspended: false, buriedUntil: null, createdAt: 0 }, position: 0 },
    meta: {
      commandId: 'card.create',
      commandRunId: 'run-card',
      actor: 'user',
      deviceId: 'device-1',
      hlc: '000000000000001:00000:device-1',
      index: 0,
    },
  } as KeikoEvent
  await store.transaction(async (tx) => tx.append(created))
  const name = names.get(store)!
  store.close()

  // As an older app left it: the cards' `deckId` index didn't exist, so no row has its key.
  const raw = new Dexie(name, { indexedDB, IDBKeyRange })
  await raw.open()
  await raw
    .table('t_cards')
    .toCollection()
    .modify((record: Record<string, unknown>) => {
      delete record['e_deckId']
    })
  await raw.table('system').put({ key: 'layout', value: 'older' })
  raw.close()

  const reopened = await openStore(name)
  expect((await reopened.where('cards', 'deckId', 'deck-a')).map((row) => row.id)).toEqual([
    'card-1',
  ])
})

test('a store open in two contexts acts on what the other wrote, before or without its message', async () => {
  let n = 0
  const setting = (key: string, value: string) =>
    ({
      id: `event-setting-${++n}`,
      seq: null,
      epoch: 'epoch-1',
      type: 'SettingChanged',
      version: eventCatalog.SettingChanged.version,
      entity: { kind: 'setting', id: key },
      data: { key, value, previous: null },
      meta: {
        commandId: 'settings.set',
        commandRunId: `run-setting-${n}`,
        actor: 'user',
        deviceId: 'device-1',
        hlc: `${String(n).padStart(15, '0')}:00000:device-1`,
        index: 0,
      },
    }) as KeikoEvent
  // No messages between them: what each learns of the other, it learns from the database.
  const channel = globalThis.BroadcastChannel
  Reflect.deleteProperty(globalThis, 'BroadcastChannel')
  try {
    const one = await create()
    const other = await openStore(names.get(one)!)
    await other.transaction(async (tx) => tx.append(setting('appearance.theme', 'dark')))
    expect(await one.get('settings', 'appearance.theme')).toMatchObject({ value: 'dark' })

    await other.transaction(async (tx) => tx.append(setting('appearance.theme', 'light')))
    await one.transaction(async (tx) => {
      expect(await tx.get('settings', 'appearance.theme')).toMatchObject({ value: 'light' })
    })

    // The other rebuilds (new slots, the old ones cleared): a write here lands in the new ones.
    await other.rebuildProjections(['settings'])
    await one.transaction(async (tx) => tx.append(setting('general.weekStart', 'sunday')))
    expect(await other.get('settings', 'general.weekStart')).toMatchObject({ value: 'sunday' })
  } finally {
    globalThis.BroadcastChannel = channel
  }
})
