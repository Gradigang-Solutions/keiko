import { createMemorySyncServer } from '@keiko/data'
import { syncSuite } from './sync/index.ts'

syncSuite({ create: (options) => createMemorySyncServer(options) })
