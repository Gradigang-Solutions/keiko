import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client, Pool } from 'pg'
import { expect, test } from 'vitest'
import { createServer, migrateAll } from '../../src/server.ts'
import { FROZEN } from './freeze.ts'

const base = process.env['KEIKO_TEST_DATABASE_URL'] ?? 'postgres://keiko:keiko@localhost:5432/keiko'
const dumps = readdirSync(import.meta.dirname).filter((name) => name.endsWith('.sql'))

async function withDatabase(dump: string, use: (url: string) => Promise<void>) {
  const name = `keiko_stored_${randomUUID().replaceAll('-', '')}`
  const url = new URL(base)
  url.pathname = `/${name}`
  const admin = new Client({ connectionString: base })
  await admin.connect()
  try {
    await admin.query(`CREATE DATABASE ${name}`)
    const loader = new Client({ connectionString: url.toString() })
    await loader.connect()
    try {
      await loader.query(readFileSync(join(import.meta.dirname, dump), 'utf8'))
    } finally {
      await loader.end()
    }
    await use(url.toString())
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
    await admin.end()
  }
}

async function endPool(pool: Pool) {
  let open = pool.totalCount
  const closed = new Promise<void>((resolve) => {
    if (open === 0) resolve()
    pool.on('remove', () => {
      open -= 1
      if (open === 0) resolve()
    })
  })
  await pool.end()
  await closed
}

test.each(dumps)('a database stored by %s upgrades and keeps its accounts', async (dump) => {
  await withDatabase(dump, async (url) => {
    const pool = new Pool({ connectionString: url })
    const dataDir = mkdtempSync(join(tmpdir(), 'keiko-stored-'))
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
      const response = await server.app.fetch(
        new Request('http://localhost:4100/devices', {
          headers: { authorization: `Bearer ${FROZEN.token}` },
        }),
      )
      expect(response.status).toBe(200)
      expect(await response.json()).toMatchObject({
        devices: [{ deviceId: FROZEN.deviceId, name: 'Phone', platform: 'web' }],
      })
      const reminders = await pool.query(
        'SELECT device_id, daily_time, streak_time FROM keiko_reminders WHERE user_id = $1',
        [FROZEN.userId],
      )
      expect(reminders.rows).toEqual([
        { device_id: FROZEN.deviceId, daily_time: '09:00', streak_time: '21:00' },
      ])
      const access = await server.app.fetch(
        new Request('http://localhost:4100/admin/access', {
          headers: { authorization: `Bearer ${FROZEN.token}` },
        }),
      )
      expect(await access.json()).toEqual({ admin: true })
    } finally {
      await server.libraries.close()
      await server.mcpLibraries.close()
      await endPool(pool)
      rmSync(dataDir, { recursive: true, force: true })
    }
  })
})
