import { z } from 'zod'
import { checkRow, DAY_MS, parseHlc, studyDay, type SyncRow } from '@keiko/core'
import { defineCommand, defineQuery, type CommandContext } from '../define.ts'
import type { LibraryFileService, Services } from '../services.ts'
import { CommandError } from '../errors.ts'
import { entityId } from '../content/lookup.ts'

/** Rows checked between two progress reports and looks at Cancel. */
const CHECK_STEP = 2000

function libraryFiles(services: Services): LibraryFileService {
  if (!services.libraryFiles) {
    throw new CommandError('failed', 'Library files are not set up on this device')
  }
  return services.libraryFiles
}

async function refusing<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (error) {
    if (error instanceof Error && ['SyncError', 'LibraryFileError'].includes(error.name)) {
      throw new CommandError('failed', error.message)
    }
    if (error instanceof Error && error.name === 'CancelledError') {
      throw new CommandError('cancelled', 'Cancelled')
    }
    throw error
  }
}

const libraryExport = defineCommand({
  id: 'library.export',
  title: 'Export library file',
  schema: z.object({
    media: z.boolean().default(true),
  }),
  writes: false,
  ai: 'never',
  long: true,
  async execute({ media }, ctx) {
    const today = studyDay(ctx.clock.now(), ctx.clock.timeZone, '00:00')
    return refusing(() =>
      libraryFiles(ctx.services).write({ media, name: `Keiko - ${today}.keiko` }),
    )
  },
})

const libraryImport = defineCommand({
  id: 'library.import',
  title: 'Import library file',
  schema: z.object({
    blobId: entityId,
    confirmation: z.literal('replace'),
    /** The server's is replaced too, in the same step. */
    account: z.boolean(),
  }),
  // It replaces the library whole, through the sync engine (as a download does).
  writes: false,
  confirm: true,
  ai: 'never',
  long: true,
  async execute({ blobId, account }, ctx) {
    const opened = await refusing(() => libraryFiles(ctx.services).open(blobId))
    if (opened.rows.every((row) => row.row === null)) {
      throw new CommandError('failed', 'This library file holds nothing')
    }
    return replaceWith(ctx, opened, account, 'file')
  },
})

async function replaceWith(
  ctx: CommandContext,
  opened: { rows: SyncRow[]; keepFiles(): Promise<void> },
  account: boolean,
  reason: 'file' | 'version',
) {
  const sync = ctx.services.sync
  if (!sync) throw new CommandError('failed', 'Sync is not set up on this device')
  const { rows } = opened
  // Untrusted: every row checked, as a push is, before anything changes.
  const seen = new Set<string>()
  const latest = ctx.clock.now() + DAY_MS
  // One scale: the checks, then the load (and, on the account, the upload).
  const total = 2 * rows.length
  for (const [i, row] of rows.entries()) {
    if (i % CHECK_STEP === 0) {
      ctx.progress({ done: i, total })
      if (ctx.signal.aborted) throw new CommandError('cancelled', 'Cancelled')
    }
    try {
      const checked = checkRow(row.table, row.row)
      if (checked && checked.id !== row.id) throw new Error(`A ${row.table} row is misfiled`)
      parseHlc(row.hlc)
    } catch (error) {
      throw new CommandError(
        'failed',
        `This library file holds an invalid row: ${(error as Error).message}`,
      )
    }
    const key = `${row.table}\0${row.id}`
    if (seen.has(key)) {
      throw new CommandError('failed', `This library file holds a row twice: ${row.id}`)
    }
    seen.add(key)
    // A server refuses a row timed more than a day ahead: the library could never sync.
    if (parseHlc(row.hlc).ms > latest) {
      throw new CommandError(
        'failed',
        'This library file holds changes timed more than a day ahead: check the clock of the device that made it',
      )
    }
  }
  ctx.progress({ done: rows.length, total })
  if (ctx.signal.aborted) throw new CommandError('cancelled', 'Cancelled')
  // Its files are kept only once the checks that need none have passed too (in the engine).
  return refusing(() =>
    sync.replaceLibrary(rows, {
      remote: account,
      reason,
      progress: ({ done }) => ctx.progress({ done: rows.length + done, total }),
      signal: ctx.signal,
      keepFiles: () => opened.keepFiles(),
    }),
  )
}

const libraryVersionList = defineQuery({
  id: 'library.version.list',
  title: 'Earlier versions on this device',
  ai: 'never',
  async run(_params, ctx) {
    return libraryFiles(ctx.services).versions()
  },
})

const libraryVersionRestore = defineCommand({
  id: 'library.version.restore',
  title: 'Restore an earlier version',
  schema: z.object({
    versionId: z.string().min(1).max(100),
    confirmation: z.literal('replace'),
    account: z.boolean(),
  }),
  // On an account, every device follows.
  writes: false,
  confirm: true,
  ai: 'never',
  long: true,
  async execute({ versionId, account }, ctx) {
    const opened = await refusing(() => libraryFiles(ctx.services).openVersion(versionId))
    return replaceWith(ctx, { rows: opened.rows, keepFiles: async () => {} }, account, 'version')
  },
})

const libraryDetach = defineCommand({
  id: 'library.detach',
  title: 'Keep on this device only',
  // The library leaves its account (one just deleted): an account that signs in later takes it
  // whole, as one made without an account.
  writes: true,
  undo: false,
  ai: 'never',
  // Sync forgets the account first (outside the transaction): every row to push again.
  async prepare(_params, ctx) {
    const row = await ctx.store.get('account', 'device')
    if (row?.userId) throw new CommandError('failed', 'Sign out first')
    const sync = ctx.services.sync
    if (!sync) throw new CommandError('failed', 'Sync is not set up on this device')
    await sync.leaveAccount()
  },
  async execute(_params, ctx) {
    const row = await ctx.store.get('account', 'device')
    if (row?.userId) throw new CommandError('failed', 'Sign out first')
    if (row && row.libraryUserId === null && row.offline) return
    await ctx.store.put('account', {
      id: 'device',
      userId: null,
      name: null,
      email: null,
      image: null,
      libraryUserId: null,
      offline: true,
    })
  },
})

export const commands = [
  libraryExport,
  libraryImport,
  libraryDetach,
  libraryVersionRestore,
] as const

export const queries = [libraryVersionList] as const
