import { createTestServer } from '../src/testing/index.ts'
import { syncSuite } from './sync/index.ts'

syncSuite({ create: (options) => createTestServer(options) })
