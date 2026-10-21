import { z } from 'zod'
import {
  defineCommand,
  defineQuery,
  type AvailabilityContext,
  type Services,
  type SyncService,
} from '../define.ts'
import { CommandError } from '../errors.ts'
import { reviewInProgress } from '../review/load.ts'

function syncService(services: Services): SyncService {
  if (!services.sync) throw new CommandError('failed', 'Sync is not set up on this device')
  return services.sync
}

/** Runs an engine call, turning its refusals into command errors. */
async function engine<T>(services: Services, call: (sync: SyncService) => Promise<T>): Promise<T> {
  try {
    return await call(syncService(services))
  } catch (error) {
    if (error instanceof Error && error.name === 'SyncError')
      throw new CommandError('failed', error.message)
    throw error
  }
}

/** A sync never starts during a review session: the card shown stays as it is. */
const notReviewing = async (ctx: AvailabilityContext) =>
  !(await reviewInProgress(ctx.store, ctx.settings, ctx.now, ctx.timeZone))

export const syncRun = defineCommand({
  id: 'sync.run',
  effects: ['sync'],
  title: 'Sync now',
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: notReviewing,
  execute: (_params, ctx) => engine(ctx.services, (sync) => sync.run()),
})

export const syncLocalDiscard = defineCommand({
  id: 'sync.local.discard',
  effects: ['sync'],
  title: 'Download from server',
  /** The user types `discard`: this device's changes not synced yet are dropped. */
  schema: z.object({ confirmation: z.literal('discard') }),
  writes: false,
  confirm: true,
  ai: 'never',
  long: true,
  execute: (_params, ctx) => engine(ctx.services, (sync) => sync.download()),
})

export const syncRemoteOverwrite = defineCommand({
  id: 'sync.remote.overwrite',
  effects: ['sync'],
  title: 'Upload this device',
  /** The user types `overwrite`: the server's library is replaced, on every device. */
  schema: z.object({ confirmation: z.literal('overwrite') }),
  writes: false,
  confirm: true,
  ai: 'never',
  long: true,
  execute: (_params, ctx) => engine(ctx.services, (sync) => sync.upload()),
})

export const syncStatusGet = defineQuery({
  id: 'sync.status.get',
  title: 'Sync status',
  ai: 'never',
  async run(_params, ctx) {
    return syncService(ctx.services).status()
  },
})
