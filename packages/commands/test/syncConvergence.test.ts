import { createTestServer } from '../src/testing/index.ts'
import { convergenceSuite } from './sync/index.ts'

convergenceSuite({ create: (options) => createTestServer(options) })
