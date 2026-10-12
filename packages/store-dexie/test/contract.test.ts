import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { deviceStoreContract, storeContract } from '@keiko/data/contract'
import { openDexieStore, type DexieStore } from '../src/index.ts'

// IndexedDB in memory; each test's stores get databases of their own.
const indexedDB = new IDBFactory()
const open: DexieStore[] = []
let n = 0

// Listener errors are part of the contract under test, not reports to make.
const quiet = { onListenerError: () => {} }

async function openStore(name: string, options = {}) {
  const store = await openDexieStore({ name, indexedDB, IDBKeyRange, ...quiet, ...options })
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
})
