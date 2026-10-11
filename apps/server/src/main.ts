import { serve } from '@hono/node-server'
import { Pool } from 'pg'
import type { OAuthClient } from './auth.ts'
import { createServer, migrateAll } from './server.ts'

/** The server process: configuration from the environment (docker-compose.yml, server.md §13). */
function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is required`)
  return value
}

/** A provider is on when its client id is set. */
function provider(name: string): OAuthClient | undefined {
  const clientId = process.env[`${name}_CLIENT_ID`]
  return clientId ? { clientId, clientSecret: required(`${name}_CLIENT_SECRET`) } : undefined
}

const pool = new Pool({ connectionString: required('DATABASE_URL') })
const google = provider('GOOGLE')
const github = provider('GITHUB')
const discord = provider('DISCORD')
const { app, auth } = createServer({
  pool,
  secret: required('BETTER_AUTH_SECRET'),
  publicUrl: required('PUBLIC_URL'),
  appUrl: required('APP_URL'),
  trustedOrigins: (process.env['TRUSTED_ORIGINS'] ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  providers: {
    ...(google ? { google } : {}),
    ...(github ? { github } : {}),
    ...(discord ? { discord } : {}),
  },
})
await migrateAll(pool, auth)

const port = Number(process.env['PORT'] ?? 3000)
serve({ fetch: app.fetch, port }, (info) => console.log(`Keiko server on port ${info.port}`))
