import { z } from 'zod'
import { DAY_MS, parseHlc, studyDay, upcastEvent } from '@keiko/core'
import { defineCommand, type LibraryFileService, type Services } from '../define.ts'
import { CommandError } from '../errors.ts'
import { entityId } from '../content/lookup.ts'

/** Events checked between two progress reports (and looks at Cancel). */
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
  flags: ['L', 'H', 'A'],
  writes: 'none',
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
  // L: it replaces the synced store whole (as a reset does), not through events of its own.
  flags: ['L', 'H', 'D', 'A'],
  writes: 'none',
  async execute({ blobId, account }, ctx) {
    const sync = ctx.services.sync
    if (!sync) throw new CommandError('failed', 'Sync is not set up on this device')
    const opened = await refusing(() => libraryFiles(ctx.services).open(blobId))
    const { events } = opened
    if (events.length === 0) throw new CommandError('failed', 'This library file holds nothing')
    // The file is untrusted: every event checked, as a push is, before anything changes.
    const seen = new Set<string>()
    const latest = ctx.clock.now() + DAY_MS
    // One scale: the checks, then (on the account) the upload.
    const total = account ? 2 * events.length : events.length
    for (const [i, event] of events.entries()) {
      if (i % CHECK_STEP === 0) {
        ctx.progress({ done: i, total })
        if (ctx.signal.aborted) throw new CommandError('cancelled', 'Cancelled')
      }
      try {
        upcastEvent(event)
      } catch (error) {
        throw new CommandError(
          'failed',
          `This library file holds an invalid change: ${(error as Error).message}`,
        )
      }
      if (seen.has(event.id)) {
        throw new CommandError('failed', `This library file holds a change twice: ${event.id}`)
      }
      seen.add(event.id)
      // A server refuses a change timed more than a day ahead: the library could never sync.
      if (parseHlc(event.meta.hlc).ms > latest) {
        throw new CommandError(
          'failed',
          'This library file holds changes timed more than a day ahead: check the clock of the device that made it',
        )
      }
    }
    ctx.progress({ done: events.length, total })
    if (ctx.signal.aborted) throw new CommandError('cancelled', 'Cancelled')
    // Its files are kept only once the checks that need none have passed too (in the engine).
    return refusing(() =>
      sync.replaceLibrary(events, {
        remote: account,
        progress: ({ done }) => ctx.progress({ done: events.length + done, total }),
        signal: ctx.signal,
        keepFiles: () => opened.keepFiles(),
      }),
    )
  },
})
