import {
  checkRow,
  compareHlc,
  MAX_CLOCK_AHEAD_MS,
  parseHlc,
  type SyncRow,
  type SyncedTable,
} from '@keiko/core'
import type {
  PullResult,
  PushResult,
  ServerStatus,
  SyncServer,
  SyncServerHost,
  UploadResult,
} from './types.ts'

export type StoredSyncRow = SyncRow & { seq: number }

export interface LibraryRead {
  generation: string
  head: number
  rows(after: number, limit: number, graves?: boolean): Promise<StoredSyncRow[]>
  count(after: number, graves?: boolean): Promise<number>
}

/** No other write of that user runs meanwhile; it stores all of its changes or, when it throws, none. */
export interface LibraryWrite {
  readonly generation: string
  readonly head: number
  hlcOf(table: SyncedTable, id: string): Promise<string | undefined>
  put(row: SyncRow): Promise<void>
  replace(): Promise<string>
  upload(): Promise<{ uploadId: string; next: number } | null>
  /** Part 0 starts the upload, dropping any other. */
  addPart(uploadId: string, part: number, rows: readonly SyncRow[]): Promise<void>
  takeUpload(): Promise<SyncRow[]>
}

export interface SyncStorage {
  read<T>(userId: string, fn: (library: LibraryRead) => Promise<T>): Promise<T>
  write<T>(userId: string, fn: (library: LibraryWrite) => Promise<T>): Promise<T>
}

export interface SyncServiceOptions {
  now?: () => number
  pullBytes?: number
  /** Called once the change is stored; `from` is the session that made it. */
  onChanged?: (userId: string, head: number, from?: string) => void
}

const READ = 500
const ROW_OVERHEAD = 100

const sizeOf = (row: SyncRow) => ROW_OVERHEAD + (row.row ? JSON.stringify(row.row).length : 0)
const withoutSeq = ({ seq: _seq, ...row }: StoredSyncRow): SyncRow => row

async function keepNewer(library: LibraryWrite, rows: readonly SyncRow[]) {
  for (const row of rows) {
    const here = await library.hlcOf(row.table, row.id)
    if (here === undefined || compareHlc(row.hlc, here) > 0) await library.put(row)
  }
}

export function createSyncService(storage: SyncStorage, options: SyncServiceOptions = {}) {
  const now = options.now ?? (() => Date.now())
  const pullBytes = options.pullBytes ?? 4 * 1024 * 1024

  function refusal(rows: readonly SyncRow[]): string | null {
    for (const row of rows) {
      try {
        const checked = checkRow(row.table, row.row)
        if (checked && checked.id !== row.id) return `A ${row.table} row came under another id`
        if (parseHlc(row.hlc).ms - now() > MAX_CLOCK_AHEAD_MS) {
          return 'Its time is more than a day ahead of the server: check this device’s clock'
        }
      } catch (error) {
        return error instanceof Error ? error.message : String(error)
      }
    }
    return null
  }

  function forUser(userId: string, session?: string): SyncServer {
    return {
      pull(after, generation, asked = {}): Promise<PullResult> {
        const graves = asked.graves ?? true
        return storage.read(userId, async (library) => {
          const replaced = generation !== null && generation !== library.generation
          const rows: StoredSyncRow[] = []
          let bytes = 0
          let more = false
          let from = replaced ? 0 : after
          const left = await library.count(from, graves)
          fill: for (;;) {
            const page = await library.rows(from, READ, graves)
            for (const row of page) {
              const size = sizeOf(row)
              if (rows.length > 0 && bytes + size > pullBytes) {
                more = true
                break fill
              }
              rows.push(row)
              bytes += size
              from = row.seq
            }
            if (page.length < READ) break
          }
          return {
            generation: library.generation,
            head: library.head,
            rows: rows.map(withoutSeq),
            next: more ? rows.at(-1)!.seq : library.head,
            more,
            left,
            replaced,
          }
        })
      },
      async push({ generation, after, rows }): Promise<PushResult> {
        const refused = refusal(rows)
        if (refused) return { ok: false, reason: 'invalid', message: refused }
        let kept = false
        const result = await storage.write(userId, async (library): Promise<PushResult> => {
          if (generation !== null && generation !== library.generation) {
            return { ok: false, reason: 'replaced', generation: library.generation }
          }
          const before = library.head
          await keepNewer(library, rows)
          kept = library.head !== before
          return {
            ok: true,
            generation: library.generation,
            head: library.head,
            cursor: after === before ? library.head : null,
          }
        })
        if (result.ok && kept) options.onChanged?.(userId, result.head, session)
        return result
      },
      async upload({ uploadId, part, last, rows }): Promise<UploadResult> {
        const refused = refusal(rows)
        if (refused) return { ok: false, reason: 'invalid', message: refused }
        const result = await storage.write(userId, async (library): Promise<UploadResult> => {
          const held = part === 0 ? { uploadId, next: 0 } : await library.upload()
          if (!held || held.uploadId !== uploadId || held.next !== part) {
            return {
              ok: false,
              reason: 'invalid',
              message: `Part ${part} of ${uploadId} is out of order`,
            }
          }
          await library.addPart(uploadId, part, rows)
          if (!last) return { ok: true, done: false }
          const all = await library.takeUpload()
          const generation = await library.replace()
          await keepNewer(library, all)
          return { ok: true, done: true, generation, head: library.head }
        })
        if (result.ok && result.done) options.onChanged?.(userId, result.head, session)
        return result
      },
      status: () => status(userId),
    }
  }

  function status(userId: string): Promise<ServerStatus> {
    return storage.read(userId, async (library) => ({
      generation: library.generation,
      head: library.head,
      time: now(),
    }))
  }

  return {
    forUser,
    status,
  }
}

export type SyncService = ReturnType<typeof createSyncService>

export interface TestSyncServer extends SyncServerHost {
  rows(userId: string): Promise<StoredSyncRow[]>
  head(userId: string): Promise<number>
  inject(userId: string, rows: readonly SyncRow[]): Promise<void>
}

export function createTestSyncServer(
  storage: SyncStorage,
  options: SyncServiceOptions = {},
): TestSyncServer {
  const service = createSyncService(storage, options)
  return {
    forUser: (userId) => service.forUser(userId),
    rows: (userId) => storage.read(userId, (library) => library.rows(0, Number.MAX_SAFE_INTEGER)),
    head: (userId) => storage.read(userId, async (library) => library.head),
    inject: (userId, rows) =>
      storage.write(userId, async (library) => {
        for (const row of rows) await library.put(row)
      }),
  }
}
