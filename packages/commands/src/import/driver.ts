import type { Bus } from '../bus.ts'
import type { Progress, Signal } from '../define.ts'

/** Notes and media files per step: a few hundred, so each run stays small (import.md §6). */
export const NOTES_PER_STEP = 200
export const MEDIA_PER_STEP = 100

export interface ImportOptions {
  /** Checked between steps: a cancelled import stops after the step running, and can resume. */
  signal?: Signal
  onProgress?: (progress: Progress) => void
  notesPerStep?: number
  mediaPerStep?: number
}

/**
 * Runs an import step by step to the end, through the bus like any interface: from the start, or
 * from where it stopped (a crash, a cancel, the app closed). Steps already done are recognised
 * by the import's progress, and repeating one changes nothing. Shared by the UI and MCP.
 */
export async function runImport(
  bus: Bus,
  params: { importId: string; blobId: string; name?: string; sourceDecks?: number[] },
  options: ImportOptions = {},
) {
  const { importId, ...setup } = params
  let progress = await bus.execute('import.run', { importId, step: { kind: 'setup', ...setup } })
  const total = progress.totals.notes + progress.totals.media
  while (progress.status === 'running' && !options.signal?.aborted) {
    const { next } = progress
    const step =
      next.media !== null
        ? {
            kind: 'media' as const,
            from: next.media,
            count: options.mediaPerStep ?? MEDIA_PER_STEP,
          }
        : !next.notesDone
          ? {
              kind: 'notes' as const,
              after: next.notes,
              limit: options.notesPerStep ?? NOTES_PER_STEP,
            }
          : { kind: 'finish' as const }
    progress = await bus.execute('import.run', { importId, step })
    options.onProgress?.({
      done: Math.min(total, progress.done.notes + progress.done.media),
      total,
    })
  }
  return progress
}

/**
 * Aborts an unfinished import and removes what it brought, a portion per run until nothing is
 * left. The interface confirms first (`import.abort` is destructive).
 */
export async function abortImport(bus: Bus, importId: string): Promise<void> {
  for (;;) {
    const { remaining } = await bus.execute('import.abort', { importId }, { confirmed: true })
    if (!remaining) return
  }
}
