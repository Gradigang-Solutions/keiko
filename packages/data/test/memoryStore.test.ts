import { deviceStoreContract, storeContract } from '../src/contract/index.ts'
import { createMemoryStore, reopenMemoryStore } from '../src/index.ts'

// Listener errors are part of the contract under test, not reports to make.
const quiet = { onListenerError: () => {} }
storeContract('memory', { create: (options) => createMemoryStore({ ...quiet, ...options }) })
deviceStoreContract('memory', {
  create: (options) => createMemoryStore({ ...quiet, ...options }),
  reopen: (store) => reopenMemoryStore(store, quiet),
})
