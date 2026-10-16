import { z } from 'zod'
import { checkRow, DAY_MS, parseHlc, studyDay } from '@keiko/core'
import { defineCommand, type LibraryFileService, type Services } from '../define.ts'
import { CommandError } from '../errors.ts'
import { entityId } from '../content/lookup.ts'

/** Rows checked between two progress reports (and looks at Cancel). */
const CHECK_STEP = 2000

function libraryFiles(services: Services): LibraryFileService {
  if (!services.libraryFiles) {
    throw new CommandError('failed', 'Library files are not set up on this device')
  }
  return services.libraryFiles
}

/** A refusal the services make (a damaged file, the server's), as a command error. */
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

export const libraryExport = defineCommand({
  id: 'library.export',
  title: 'Export library file',
  // Reads the synced library and writes a file on this device: nothing changes.
  schema: z.object({
    /** The files the library refers to (media, documents), in the file too. */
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

export const libraryImport = defineCommand({
  id: 'library.import',
  title: 'Import library file',
  schema: z.object({
    /** The library file, on this device (`files.put`). */
    blobId: entityId,
    /** The user types `replace`. */
    confirmation: z.literal('replace'),
    /** The library is an account's: the server's is replaced too, in the same step. */
    account: z.boolean(),
  }),
  // It replaces the library whole, through the sync engine (as a download does).
  writes: false,
  confirm: true,
  ai: 'never',
  long: true,
  async execute({ blobId, account }, ctx) {
    const sync = ctx.services.sync
    if (!sync) throw new CommandError('failed', 'Sync is not set up on this device')
    const opened = await refusing(() => libraryFiles(ctx.services).open(blobId))
    const { rows } = opened
    if (rows.every((row) => row.row === null)) {
      throw new CommandError('failed', 'This library file holds nothing')
    }
    // The file is untrusted: every row checked, as a push is, before anything changes.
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
        progress: ({ done }) => ctx.progress({ done: rows.length + done, total }),
        signal: ctx.signal,
        keepFiles: () => opened.keepFiles(),
      }),
    )
  },
})

export const libraryDetach = defineCommand({
  id: 'library.detach',
  title: 'Keep on this device only',
  // The library leaves its account (one just deleted): it's this device's alone, used without an
  // account, and an account that signs in later takes it whole, as one made without an account.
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
