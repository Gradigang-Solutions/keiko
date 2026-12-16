import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Pool } from 'pg'
import { createServer, migrateAll } from '../../src/server.ts'

export const FROZEN = {
  userId: '00000000-0000-4000-8000-000000000001',
  token: 'frozen-session-token-frozen-session-token',
  deviceId: 'frozen-phone',
  secret: 'local-development-secret-not-for-production',
}

const base = process.env['KEIKO_TEST_DATABASE_URL'] ?? 'postgres://keiko:keiko@localhost:5432/keiko'

async function freeze(file: string) {
  const database = 'keiko_freeze'
  const admin = new Pool({ connectionString: base })
  await admin.query(`DROP DATABASE IF EXISTS ${database}`)
  await admin.query(`CREATE DATABASE ${database}`)
  const url = new URL(base)
  url.pathname = `/${database}`
  const pool = new Pool({ connectionString: url.toString() })
  const dataDir = mkdtempSync(join(tmpdir(), 'keiko-freeze-'))
  const server = createServer({
    pool,
    dataDir,
    secret: FROZEN.secret,
    publicUrl: 'http://localhost:4100',
    appUrl: 'http://app.keiko.test',
    trustedOrigins: [],
    providers: {},
    rateLimit: false,
  })
  try {
    await migrateAll(pool, server.auth)
    const context = await server.auth.$context
    await context.adapter.create({
      model: 'user',
      forceAllowId: true,
      data: {
        id: FROZEN.userId,
        name: 'Frozen',
        email: 'frozen@example.com',
        emailVerified: true,
        createdAt: new Date('2026-12-16T12:00:00Z'),
        updatedAt: new Date('2026-12-16T12:00:00Z'),
      },
    })
    await context.adapter.create({
      model: 'session',
      data: {
        userId: FROZEN.userId,
        token: FROZEN.token,
        expiresAt: new Date('2100-01-01T00:00:00Z'),
        createdAt: new Date('2026-12-16T12:00:00Z'),
        updatedAt: new Date('2026-12-16T12:00:00Z'),
      },
    })
    const headers = {
      authorization: `Bearer ${FROZEN.token}`,
      'content-type': 'application/json',
    }
    const call = async (method: string, path: string, body: unknown) => {
      const response = await server.app.fetch(
        new Request(`http://localhost:4100${path}`, {
          method,
          headers,
          body: JSON.stringify(body),
        }),
      )
      if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`)
    }
    await call('POST', '/devices', { deviceId: FROZEN.deviceId, name: 'Phone', platform: 'web' })
    await call('PUT', `/devices/${FROZEN.deviceId}/reminders`, {
      subscription: {
        endpoint: 'https://push.example.com/frozen',
        keys: { p256dh: 'frozen-p256dh', auth: 'frozen-auth' },
      },
      timeZone: 'Europe/Paris',
      language: 'en',
      daily: '09:00',
      streak: '21:00',
    })
    const dump = execFileSync(
      'docker',
      [
        'compose',
        'exec',
        '-T',
        'postgres',
        'pg_dump',
        '--username=keiko',
        '--inserts',
        '--no-owner',
        '--no-privileges',
        database,
      ],
      { encoding: 'utf8', maxBuffer: 64 << 20 },
    )
    writeFileSync(
      file,
      dump
        .split('\n')
        .filter((line) => !line.startsWith('\\'))
        .join('\n'),
    )
  } finally {
    await server.libraries.close()
    await server.mcpLibraries.close()
    await pool.end()
    await admin.query(`DROP DATABASE IF EXISTS ${database}`)
    await admin.end()
    rmSync(dataDir, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const file = process.argv[2]
  if (!file) throw new Error('Usage: node --conditions=@keiko/source freeze.ts <file.sql>')
  await freeze(file)
}
