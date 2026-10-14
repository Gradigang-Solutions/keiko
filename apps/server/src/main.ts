import { serve } from '@hono/node-server'
import { Pool } from 'pg'
import type { OAuthClient } from './auth/auth.ts'
import { createServer, migrateAll } from './server.ts'

/**
 * A stop (redeploy) is heard from the first moment: as PID 1 in its container, the process would
 * otherwise ignore it while starting. Before serving, it exits at once (a migration cut off rolls
 * back, or runs again at the next start); once serving, requests under way finish first.
 */
let stop: () => void = () => process.exit(0)
process.once('SIGTERM', () => {
  console.log('Stopping…')
  stop()
})

/** The server process: configuration from the environment (docker-compose.yml, server.md §13). */
function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is required`)
  return value
}

/** A size in bytes: a positive whole number, or the server doesn't start. */
function bytes(name: string): number {
  const value = Number(required(name))
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a number of bytes, such as 209715200`)
  }
  return value
}

/** A provider is on when its client id is set. */
function provider(name: string): OAuthClient | undefined {
  const clientId = process.env[`${name}_CLIENT_ID`]
  return clientId ? { clientId, clientSecret: required(`${name}_CLIENT_SECRET`) } : undefined
}

const pool = new Pool({ connectionString: required('DATABASE_URL') })
const trustedOrigins = (process.env['TRUSTED_ORIGINS'] ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
const google = provider('GOOGLE')
const github = provider('GITHUB')
const discord = provider('DISCORD')
const { app, auth, files } = createServer({
  pool,
  secret: required('BETTER_AUTH_SECRET'),
  publicUrl: required('PUBLIC_URL'),
  appUrl: required('APP_URL'),
  trustedOrigins,
  providers: {
    ...(google ? { google } : {}),
    ...(github ? { github } : {}),
    ...(discord ? { discord } : {}),
  },
  files: {
    endpoint: required('S3_ENDPOINT'),
    publicEndpoint: required('S3_PUBLIC_ENDPOINT'),
    region: required('S3_REGION'),
    bucket: required('S3_BUCKET'),
    accessKeyId: required('S3_ACCESS_KEY_ID'),
    secretAccessKey: required('S3_SECRET_ACCESS_KEY'),
    ...(process.env['FILES_MAX_SIZE'] ? { maxSize: bytes('FILES_MAX_SIZE') } : {}),
    ...(process.env['FILES_QUOTA'] ? { quota: bytes('FILES_QUOTA') } : {}),
  },
})
await migrateAll(pool, auth)
// The app's origins upload and download straight from the store (server.md §5).
// Garage may still be starting (compose only waits for its container): retried for a minute.
if (files) {
  for (let attempt = 1; ; attempt++) {
    try {
      await files.allowOrigins([required('APP_URL'), ...trustedOrigins])
      break
    } catch (error) {
      if (attempt >= 30) throw error
      console.log(`Waiting for the object store (${attempt})…`)
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
  }
}

const port = Number(process.env['PORT'] ?? 3000)
const server = serve({ fetch: app.fetch, port }, (info) =>
  console.log(`Keiko server on port ${info.port}`),
)

stop = () => server.close(() => void pool.end().then(() => process.exit(0)))
