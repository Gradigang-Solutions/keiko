import { serve } from '@hono/node-server'
import { createPostgresSyncStorage, migrate } from '@keiko/store-postgres'
import { Pool } from 'pg'
import { createApp } from './app.ts'

/** The server process: configuration from the environment (docker-compose.yml, server.md §13). */
const databaseUrl = process.env['DATABASE_URL']
if (!databaseUrl) throw new Error('DATABASE_URL is required')
const port = Number(process.env['PORT'] ?? 3000)

const pool = new Pool({ connectionString: databaseUrl })
await migrate(pool)

const app = createApp({
  storage: createPostgresSyncStorage({ pool }),
  // No sign-in yet (accounts come next, S3): every sync request is refused.
  userOf: () => null,
})

serve({ fetch: app.fetch, port }, (info) => console.log(`Keiko server on port ${info.port}`))
