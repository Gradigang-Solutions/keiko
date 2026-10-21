import { syncSuite } from '@keiko/commands/sync-suite'
import { afterAll } from 'vitest'
import { httpBackend, pool } from './syncBackend.ts'

syncSuite(httpBackend)
afterAll(() => pool.end())
