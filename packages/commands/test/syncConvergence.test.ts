import { createMemorySyncServer } from '@keiko/data'
import { convergenceSuite } from './sync/index.ts'

convergenceSuite({ create: (options) => createMemorySyncServer(options) })
