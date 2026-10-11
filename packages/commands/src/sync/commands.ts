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

const side = z.enum(['mine', 'theirs'])

/** A sync never starts or rebases during a review session (sync.md §2.1). */
const notReviewing = async (ctx: AvailabilityContext) =>
  !(await reviewInProgress(ctx.local, ctx.settings, ctx.now, ctx.timeZone))

export const syncRun = defineCommand({
  id: 'sync.run',
  title: 'Sync now',
  flags: ['L', 'H', 'A'],
  writes: 'none',
  isEnabled: notReviewing,
  execute: (_params, ctx) => engine(ctx.services, (sync) => sync.run()),
})

export const syncIncomingApply = defineCommand({
  id: 'sync.incoming.apply',
  title: 'Apply and reapply my changes',
  flags: ['L', 'H', 'A'],
  writes: 'none',
  isEnabled: notReviewing,
  execute: (_params, ctx) => engine(ctx.services, (sync) => sync.applyIncoming()),
})

export const syncConflictResolve = defineCommand({
  id: 'sync.conflict.resolve',
  title: 'Resolve conflict',
  schema: z.object({ conflictId: z.string().min(1), keep: side }),
  flags: ['L', 'H'],
  writes: 'none',
  execute: ({ conflictId, keep }, ctx) =>
    engine(ctx.services, (sync) => sync.resolve(conflictId, keep)),
})

export const syncConflictResolveAll = defineCommand({
  id: 'sync.conflict.resolveAll',
  title: 'Keep all mine / Keep all theirs',
  schema: z.object({ keep: side }),
  flags: ['L', 'H'],
  writes: 'none',
  execute: ({ keep }, ctx) => engine(ctx.services, (sync) => sync.resolveAll(keep)),
})

export const syncLocalDiscard = defineCommand({
  id: 'sync.local.discard',
  title: 'Discard local changes',
  /** The user types `discard`. */
  schema: z.object({ confirmation: z.literal('discard') }),
  flags: ['L', 'H', 'D', 'A'],
  writes: 'none',
  execute: (_params, ctx) => engine(ctx.services, (sync) => sync.discardLocal()),
})

export const syncRemoteOverwrite = defineCommand({
  id: 'sync.remote.overwrite',
  title: 'Overwrite server with this device',
  /** The user types `overwrite`. */
  schema: z.object({ confirmation: z.literal('overwrite') }),
  // L: it acts on the server through the sync service, not on the synced store or the outbox,
  // and must run while the sync lock is held (from the conflict screen).
  flags: ['L', 'H', 'D', 'A'],
  writes: 'none',
  execute: (_params, ctx) => engine(ctx.services, (sync) => sync.overwriteRemote()),
})

export const syncStatusGet = defineQuery({
  id: 'sync.status.get',
  title: 'Sync status',
  flags: ['H'],
  async run(_params, ctx) {
    return syncService(ctx.services).status()
  },
})

export const syncIncomingGet = defineQuery({
  id: 'sync.incoming.get',
  title: 'Incoming changes',
  schema: z.object({ syncId: z.string().optional() }),
  flags: ['H'],
  async run({ syncId }, ctx) {
    return syncService(ctx.services).incoming(syncId)
  },
})

export const syncConflictList = defineQuery({
  id: 'sync.conflict.list',
  title: 'Sync conflicts',
  flags: ['H'],
  async run(_params, ctx) {
    return syncService(ctx.services).conflicts()
  },
})
