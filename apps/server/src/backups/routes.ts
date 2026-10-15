import type { SyncStorage } from '@keiko/data'
import { createSyncService } from '@keiko/data'
import type { SqliteBackups } from '@keiko/store-sqlite/server'
import { Hono } from 'hono'
import type { Auth } from '../auth/auth.ts'
import { signedIn } from '../auth/signedIn.ts'

/** Library backups (server.md §7.1): the list, Back up now, and restore as a new epoch. */
export function backupRoutes(auth: Auth, backups: SqliteBackups, storage: SyncStorage) {
  const app = new Hono<{ Variables: { userId: string } }>()
  const user = signedIn(auth)
  const service = createSyncService(storage)

  app.get('/backups', user, async (c) => c.json({ backups: await backups.list(c.get('userId')) }))

  // The backup at the stream's point: a new one, or the one there already.
  app.post('/backups', user, async (c) => {
    const backup = await backups.create(c.get('userId'))
    if (backup === 'empty') return c.json({ error: 'Nothing to back up yet' }, 409)
    return c.json({ backup })
  })

  // Only the user deletes backups; deleting one again changes nothing.
  app.delete('/backups/:backupId', user, async (c) =>
    c.json({ deleted: await backups.delete(c.get('userId'), c.req.param('backupId')) }),
  )

  // The epoch it replaces becomes a `replaced` backup: restoring is never a loss. At the
  // backup's very point already, nothing changes (`restored` false).
  app.post('/backups/:backupId/restore', user, async (c) => {
    const userId = c.get('userId')
    const history = await backups.historyOf(userId, c.req.param('backupId'))
    if (!history) return c.json({ error: 'This backup is gone or can’t be read whole' }, 404)
    return c.json(await service.restore(userId, { ...history, at: history.at.getTime() }))
  })

  return app
}
