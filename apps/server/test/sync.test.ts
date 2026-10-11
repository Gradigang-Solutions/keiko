import { syncSuite } from '@keiko/commands/sync-suite'
import { afterAll } from 'vitest'
import { httpBackend, pool } from './syncBackend.ts'

// The sync tests the memory server passes, over HTTP on Postgres (server.md §9).
syncSuite(httpBackend)
afterAll(() => pool.end())
