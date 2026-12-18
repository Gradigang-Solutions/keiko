import { readFileSync } from 'node:fs'
import { serve } from '@hono/node-server'
import { Pool } from 'pg'
import { z } from 'zod'
import { REGISTRATION_MODES } from './admin/registration.ts'
import { webPushSender } from './reminders/push.ts'
import { createServer, migrateAll, type ServerConfig } from './server.ts'

// Heard from the start: as PID 1 the process would otherwise ignore SIGTERM while starting. Before
// serving it exits at once (a cut-off migration rolls back); once serving, requests finish first.
let stop: () => void = () => process.exit(0)
process.once('SIGTERM', () => {
  console.log('Stopping…')
  stop()
})

// An empty variable counts as unset.
const unsetIfEmpty = (value: unknown) => (value === '' ? undefined : value)
const required = z.string({ error: 'is required' }).min(1, { error: 'is required' })
const optional = z.preprocess(unsetIfEmpty, z.string().optional())
const bytes = 'must be a number of bytes, such as 209715200'

const environment = z
  .object({
    DATABASE_URL: required,
    BETTER_AUTH_SECRET: required,
    PUBLIC_URL: required,
    APP_URL: required,
    TRUSTED_ORIGINS: z
      .string()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    DATA_DIR: z.string().default('/data'),
    SNAPSHOT_DIR: optional,
    PORT: z.coerce.number().default(3000),
    S3_ENDPOINT: required,
    S3_PUBLIC_ENDPOINT: required,
    S3_REGION: required,
    S3_BUCKET: required,
    S3_ACCESS_KEY_ID: required,
    S3_SECRET_ACCESS_KEY: required,
    FILES_MAX_SIZE: z.preprocess(
      unsetIfEmpty,
      z.coerce.number({ error: bytes }).int({ error: bytes }).positive({ error: bytes }).optional(),
    ),
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    GITHUB_CLIENT_ID: optional,
    GITHUB_CLIENT_SECRET: optional,
    DISCORD_CLIENT_ID: optional,
    DISCORD_CLIENT_SECRET: optional,
    // Reminders are sent only with all three (`npx web-push generate-vapid-keys`).
    VAPID_PUBLIC_KEY: optional,
    VAPID_PRIVATE_KEY: optional,
    VAPID_SUBJECT: optional,
    REGISTRATION: z.preprocess(unsetIfEmpty, z.enum(REGISTRATION_MODES).optional()),
    METRICS_TOKEN: optional,
  })
  .transform((env, ctx) => {
    const providers: ServerConfig['providers'] = {}
    for (const [key, name] of [
      ['google', 'GOOGLE'],
      ['github', 'GITHUB'],
      ['discord', 'DISCORD'],
    ] as const) {
      const clientId = env[`${name}_CLIENT_ID`]
      const clientSecret = env[`${name}_CLIENT_SECRET`]
      if (!clientId) continue
      if (clientSecret) providers[key] = { clientId, clientSecret }
      else ctx.addIssue({ code: 'custom', path: [`${name}_CLIENT_SECRET`], message: 'is required' })
    }
    return { ...env, providers }
  })

const parsed = environment.safeParse(process.env)
if (!parsed.success) {
  throw new Error(
    parsed.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`).join('\n'),
  )
}
const env = parsed.data

/** Runs `task` now and every `ms`; a run still going isn't joined by the next. */
function every(ms: number, task: () => Promise<void>) {
  let running: Promise<void> | null = null
  const run = () => {
    running ??= task().finally(() => (running = null))
  }
  run()
  return setInterval(run, ms)
}

const pool = new Pool({ connectionString: env.DATABASE_URL })

function releaseVersion(): string | undefined {
  try {
    const release = new URL('../../../release/package.json', import.meta.url)
    return (JSON.parse(readFileSync(release, 'utf8')) as { version?: string }).version
  } catch {
    return undefined
  }
}
const version = releaseVersion()

const {
  app,
  auth,
  files,
  libraries,
  mcpLibraries,
  live,
  reminders,
  collectFiles,
  removeUnusedCopies,
} = createServer({
  pool,
  dataDir: env.DATA_DIR,
  ...(env.SNAPSHOT_DIR ? { snapshotDir: env.SNAPSHOT_DIR } : {}),
  secret: env.BETTER_AUTH_SECRET,
  publicUrl: env.PUBLIC_URL,
  appUrl: env.APP_URL,
  trustedOrigins: env.TRUSTED_ORIGINS,
  providers: env.providers,
  ...(env.REGISTRATION ? { registration: env.REGISTRATION } : {}),
  ...(env.METRICS_TOKEN ? { metricsToken: env.METRICS_TOKEN } : {}),
  ...(version ? { version } : {}),
  files: {
    endpoint: env.S3_ENDPOINT,
    publicEndpoint: env.S3_PUBLIC_ENDPOINT,
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    ...(env.FILES_MAX_SIZE ? { maxSize: env.FILES_MAX_SIZE } : {}),
  },
  ...(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT
    ? {
        push: webPushSender({
          publicKey: env.VAPID_PUBLIC_KEY,
          privateKey: env.VAPID_PRIVATE_KEY,
          subject: env.VAPID_SUBJECT,
        }),
      }
    : {}),
})
await migrateAll(pool, auth)
// Garage may still be starting (compose only waits for its container).
if (files) {
  for (let attempt = 1; ; attempt++) {
    try {
      await files.allowOrigins([env.APP_URL, ...env.TRUSTED_ORIGINS])
      break
    } catch (error) {
      if (attempt >= 30) throw error
      console.log(`Waiting for the object store (${attempt})…`)
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
  }
}

// Snapshots for the host to back up: a live SQLite file copied as it is can be torn.
const snapshotting = env.SNAPSHOT_DIR
  ? every(60 * 60 * 1000, () =>
      libraries.snapshot().catch((error: unknown) => console.error('Snapshot failed', error)),
    )
  : undefined

const collecting = collectFiles
  ? every(24 * 60 * 60 * 1000, () =>
      collectFiles()
        .then((count) => {
          if (count > 0) console.log(`Deleted ${count} files nothing refers to`)
        })
        .catch((error: unknown) => console.error('Collecting files failed', error)),
    )
  : undefined

const pruning = every(24 * 60 * 60 * 1000, () =>
  removeUnusedCopies()
    .then((count) => {
      if (count > 0) console.log(`Removed ${count} unused connected apps copies`)
    })
    .catch((error: unknown) => console.error('Removing unused copies failed', error)),
)

const reminding = every(60 * 1000, () =>
  reminders.tick(Date.now()).catch((error: unknown) => console.error('Reminders failed', error)),
)

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) =>
  console.log(`Keiko server on port ${info.port}`),
)

// Open event streams would hold the stop until the container is killed: end them first.
stop = () => {
  live.close()
  server.close(() => {
    clearInterval(snapshotting)
    clearInterval(collecting)
    clearInterval(reminding)
    clearInterval(pruning)
    void Promise.all([libraries.close(), mcpLibraries.close()])
      .then(() => pool.end())
      .then(() => process.exit(0))
  })
}
