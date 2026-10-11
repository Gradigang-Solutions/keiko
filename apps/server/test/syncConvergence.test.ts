import { convergenceSuite } from '@keiko/commands/sync-suite'
import { afterAll } from 'vitest'
import { httpBackend, pool } from './syncBackend.ts'

convergenceSuite(httpBackend)
afterAll(() => pool.end())
