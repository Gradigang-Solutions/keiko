import { createMemoryStore } from '../src/index.ts'
import { deviceStoreContract, storeContract } from './storeContract.ts'

storeContract('memory', () => createMemoryStore())
deviceStoreContract('memory', () => createMemoryStore())
