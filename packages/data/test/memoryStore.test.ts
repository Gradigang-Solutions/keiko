import { createMemoryStore } from '../src/index.ts'
import { storeContract } from './storeContract.ts'

storeContract('memory', () => createMemoryStore())
