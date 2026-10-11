import type { SyncStorage } from '@keiko/data'
import { createSyncService, ReplaceRefused } from '@keiko/data'
import { backupsFull, type PostgresBackups } from '@keiko/store-postgres'
import { Hono } from 'hono'
import type { Auth } from '../auth/auth.ts'
import { signedIn } from '../auth/signedIn.ts'

/** Library backups (server.md §7.1): the list, Back up now, and restore as a new epoch. */
export function backupRoutes(auth: Auth, backups: PostgresBackups, storage: SyncStorage) {
  const app = new Hono<{ Variables: { userId: string } }>()
  const user = signedIn(auth)
  const service = createSyncService(storage)

  app.get('/backups', user, async (c) => c.json({ backups: await backups.list(c.get('userId')) }))

  app.post('/backups', user, async (c) => {
    const backup = await backups.create(c.get('userId'))
    if (backup === 'empty') return c.json({ error: 'Nothing to back up yet' }, 409)
    if (backup === 'full') return c.json({ error: backupsFull }, 409)
    return c.json({ backup })
  })

  // Only the user deletes backups; deleting one again changes nothing.
  app.delete('/backups/:backupId', user, async (c) =>
    c.json({ deleted: await backups.delete(c.get('userId'), c.req.param('backupId')) }),
  )

  // The epoch it replaces becomes a `replaced` backup: restoring is never a loss.
  app.post('/backups/:backupId/restore', user, async (c) => {
    const userId = c.get('userId')
    const events = await backups.eventsOf(userId, c.req.param('backupId'))
    if (!events) return c.json({ error: 'This backup is gone or can’t be read whole' }, 404)
    try {
      return c.json(await service.restore(userId, events))
    } catch (error) {
      // The history it would replace needs room among the backups.
      if (error instanceof ReplaceRefused) return c.json({ error: error.message }, 409)
      throw error
    }
  })

  return app
}
