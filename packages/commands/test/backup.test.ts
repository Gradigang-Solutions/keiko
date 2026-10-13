import { expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'

test('backup.create backs the library up on the server', async () => {
  const app = createTestApp()
  expect(await app.bus.execute('backup.create')).toEqual({ backupId: 'backup-1' })
  expect(app.backups.state.backups).toEqual(['backup-1'])
})

test('backup.list lists the backups on the server, newest first', async () => {
  const app = createTestApp()
  await app.bus.execute('backup.create')
  await app.bus.execute('backup.create')
  expect((await app.bus.query('backup.list')).map((backup) => backup.id)).toEqual([
    'backup-2',
    'backup-1',
  ])
})

test('backup.restore restores a backup on the server', async () => {
  const app = createTestApp()
  const { backupId } = await app.bus.execute('backup.create')
  await app.bus.execute('backup.restore', { backupId }, { confirmed: true })
  expect(app.backups.state.restored).toBe(backupId)
})

test('backup.delete deletes a backup on the server; deleting it again changes nothing', async () => {
  const app = createTestApp()
  const { backupId } = await app.bus.execute('backup.create')
  await app.bus.execute('backup.delete', { backupId }, { confirmed: true })
  await app.bus.execute('backup.delete', { backupId }, { confirmed: true })
  expect(app.backups.state.backups).toEqual([])
})
