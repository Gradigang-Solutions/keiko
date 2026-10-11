import { createMemoryStore, reopenMemoryStore } from '../src/index.ts'
import { deviceStoreContract, storeContract } from './storeContract.ts'

// Listener errors are part of the contract under test, not reports to make.
const quiet = { onListenerError: () => {} }
storeContract('memory', () => createMemoryStore(quiet))
deviceStoreContract(
  'memory',
  () => createMemoryStore(quiet),
  (store) => reopenMemoryStore(store, quiet),
)
