import { checkRow, compareHlc, parseHlc, type SyncRow, type SyncedTable } from '@keiko/core'
import type {
  PullResult,
  PushResult,
  ServerStatus,
  SyncServer,
  SyncServerHost,
  UploadResult,
} from './types.ts'

/** A row as the server keeps it: its version, and the `seq` it took it with. */
export type StoredSyncRow = SyncRow & { seq: number }

/** One user's library, read at one point in time. */
export interface LibraryRead {
  generation: string
  head: number
  /** The rows with `seq` after `after`, in order, at most `limit`; removals too unless `graves` is false. */
  rows(after: number, limit: number, graves?: boolean): Promise<StoredSyncRow[]>
  /** How many rows `rows` would give from `after`, all of them. */
  count(after: number, graves?: boolean): Promise<number>
}

/**
 * What replaced a library (a backup of it says so): a restore of the backup made at `backupAt`
 * (ms), or an upload from a device (its name, when the server knows it).
 */
export type ReplaceNote =
  { kind: 'restore'; backupAt: number } | { kind: 'upload'; device: string | null }

/**
 * One user's library inside a write: no other write of that user runs meanwhile, and the write
 * stores all of its changes or, when it throws, none.
 */
export interface LibraryWrite {
  readonly generation: string
  readonly head: number
  /** The HLC of the version of a row kept here (or of its removal); undefined for none. */
  hlcOf(table: SyncedTable, id: string): Promise<string | undefined>
  /** Keeps this version of a row, with the next `seq`. */
  put(row: SyncRow): Promise<void>
  /**
   * Starts a new, empty generation and returns its id. The library as it was stays restorable,
   * as a backup saying what replaced it (`note`). `backupId`: the backup being restored, which
   * the library is at until it changes.
   */
  replace(note: ReplaceNote, backupId?: string): Promise<string>
  /** The upload under way, if one is: its id and the next part it expects. */
  upload(): Promise<{ uploadId: string; next: number } | null>
  /** Holds a part aside; part 0 starts the upload, dropping any other. */
  addPart(uploadId: string, part: number, rows: readonly SyncRow[]): Promise<void>
  /** Every part's rows, in order; the upload is dropped. */
  takeUpload(): Promise<SyncRow[]>
}

/** Where a sync server keeps its users' libraries. */
export interface SyncStorage {
  /** Reads a user's library, starting an empty one (a new generation) for a new user. */
  read<T>(userId: string, fn: (library: LibraryRead) => Promise<T>): Promise<T>
  /** Changes a user's library, all or nothing (see `LibraryWrite`). */
  write<T>(userId: string, fn: (library: LibraryWrite) => Promise<T>): Promise<T>
}

export interface SyncServiceOptions {
  /** The server's clock, for refusing rows timed too far in the future. Defaults to `Date.now`. */
  now?: () => number
  /** About how many bytes of rows a pull answers with. Defaults to 4 MB. */
  pullBytes?: number
}

/** How far ahead of the server's clock a row's time may be (device clocks drift). */
const MAX_AHEAD_MS = 24 * 60 * 60 * 1000
/** Rows read from storage at a time while a pull fills its page. */
const READ = 500
/** What a row costs a request besides its JSON. */
const ROW_OVERHEAD = 100

const sizeOf = (row: SyncRow) => ROW_OVERHEAD + (row.row ? JSON.stringify(row.row).length : 0)
const withoutSeq = ({ seq: _seq, ...row }: StoredSyncRow): SyncRow => row

/** Keeps each row whose version is newer than the one here. */
async function keepNewer(library: LibraryWrite, rows: readonly SyncRow[]) {
  for (const row of rows) {
    const here = await library.hlcOf(row.table, row.id)
    if (here === undefined || compareHlc(row.hlc, here) > 0) await library.put(row)
  }
}

/**
 * The sync server's rules over any storage: per user, the newest version of each row, the order
 * versions came in (`seq`), and generations. The HTTP server and tests both run them.
 */
export function createSyncService(storage: SyncStorage, options: SyncServiceOptions = {}) {
  const now = options.now ?? (() => Date.now())
  const pullBytes = options.pullBytes ?? 4 * 1024 * 1024

  /**
   * Why the server refuses these rows, if it does: one this app can't read (an unknown table, a
   * row of the wrong shape), or one timed too far ahead of the server's clock.
   */
  function refusal(rows: readonly SyncRow[]): string | null {
    for (const row of rows) {
      try {
        const checked = checkRow(row.table, row.row)
        if (checked && checked.id !== row.id) return `A ${row.table} row came under another id`
        if (parseHlc(row.hlc).ms - now() > MAX_AHEAD_MS) {
          return 'Its time is more than a day ahead of the server: check this device’s clock'
        }
      } catch (error) {
        return error instanceof Error ? error.message : String(error)
      }
    }
    return null
  }

  /** The sync API for one user; `context.device` names the device asking (an upload's label). */
  function forUser(userId: string, context: { device?: string | null } = {}): SyncServer {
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
        return storage.write(userId, async (library) => {
          if (generation !== null && generation !== library.generation) {
            return { ok: false, reason: 'replaced', generation: library.generation }
          }
          const before = library.head
          await keepNewer(library, rows)
          return {
            ok: true,
            generation: library.generation,
            head: library.head,
            cursor: after === before ? library.head : null,
          }
        })
      },
      async upload({ uploadId, part, last, rows }): Promise<UploadResult> {
        const refused = refusal(rows)
        if (refused) return { ok: false, reason: 'invalid', message: refused }
        return storage.write(userId, async (library) => {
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
          const generation = await library.replace({
            kind: 'upload',
            device: context.device ?? null,
          })
          await keepNewer(library, all)
          return { ok: true, done: true, generation, head: library.head }
        })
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
    /**
     * Replaces a user's library with a backup's rows, as a new generation (server.md §7.1); the
     * library replaced stays restorable. Devices see the generation change.
     */
    restore(userId: string, backup: { id: string; at: number; rows: readonly SyncRow[] }) {
      return storage.write(userId, async (library) => {
        const generation = await library.replace(
          { kind: 'restore', backupAt: backup.at },
          backup.id,
        )
        await keepNewer(library, backup.rows)
        return { generation, head: library.head }
      })
    },
  }
}

export type SyncService = ReturnType<typeof createSyncService>

/** A sync server tests can look inside. */
export interface TestSyncServer extends SyncServerHost {
  /** The user's rows as the server keeps them (removals included), in `seq` order. */
  rows(userId: string): Promise<StoredSyncRow[]>
  head(userId: string): Promise<number>
  /** Keeps rows as they are, unchecked: what a newer app would have pushed. */
  inject(userId: string, rows: readonly SyncRow[]): Promise<void>
}

/** A sync server for tests over `storage`, with what tests look at. */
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
