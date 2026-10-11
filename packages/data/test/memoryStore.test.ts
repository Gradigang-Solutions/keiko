import { deviceStoreContract, storeContract } from '../src/contract/index.ts'
import { createMemoryStore, reopenMemoryStore } from '../src/index.ts'

// Listener errors are part of the contract under test, not reports to make.
const quiet = { onListenerError: () => {} }
storeContract('memory', (options) => createMemoryStore({ ...quiet, ...options }))
deviceStoreContract(
  'memory',
  (options) => createMemoryStore({ ...quiet, ...options }),
  (store) => reopenMemoryStore(store, quiet),
)
