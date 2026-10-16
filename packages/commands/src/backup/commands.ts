import { z } from 'zod'
import { defineCommand, defineQuery, type BackupService, type Services } from '../define.ts'
import { CommandError } from '../errors.ts'

/** Runs a call to the server's backups, turning its refusals into command errors. */
async function backups<T>(services: Services, call: (backups: BackupService) => Promise<T>) {
  if (!services.backups) throw new CommandError('failed', 'Sign in to an account first')
  try {
    return await call(services.backups)
  } catch (error) {
    if (error instanceof Error && error.name === 'BackupError')
      throw new CommandError('failed', error.message)
    throw error
  }
}

export const backupList = defineQuery({
  id: 'backup.list',
  title: 'Backups',
  ai: 'never',
  run: (_params, ctx) => backups(ctx.services, (b) => b.list()),
})

export const backupCreate = defineCommand({
  id: 'backup.create',
  title: 'Back up now',
  // The server backs up the library as it has it (server.md §7.1); nothing is written here.
  writes: false,
  ai: 'never',
  long: true,
  execute: (_params, ctx) => backups(ctx.services, (b) => b.create()),
})

export const backupDelete = defineCommand({
  id: 'backup.delete',
  title: 'Delete backup',
  schema: z.object({ backupId: z.string().min(1).max(100) }),
  // On the server: backups go only when the user deletes them (server.md §7.1).
  writes: false,
  confirm: true,
  ai: 'never',
  long: true,
  execute: ({ backupId }, ctx) => backups(ctx.services, (b) => b.delete(backupId)),
})

export const backupRestore = defineCommand({
  id: 'backup.restore',
  title: 'Restore backup',
  schema: z.object({ backupId: z.string().min(1).max(100) }),
  // A new epoch on the server; this device sees it at its next sync and reviews its pending
  // changes (sync.md §8). Nothing is written here. At the backup's point already, nothing
  // happens (`restored` false).
  writes: false,
  confirm: true,
  ai: 'never',
  long: true,
  execute: ({ backupId }, ctx) => backups(ctx.services, (b) => b.restore(backupId)),
})
