import type { Bus } from '../bus.ts'
import type { Progress, Signal } from '../define.ts'

export const NOTES_PER_STEP = 200
export const MEDIA_PER_STEP = 100

export interface ImportOptions {
  // A cancelled import stops after the running step and can resume.
  signal?: Signal
  onProgress?: (progress: Progress) => void
  notesPerStep?: number
  mediaPerStep?: number
}

// Resumes where an import stopped; a step already done changes nothing.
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

export async function abortImport(bus: Bus, importId: string): Promise<void> {
  for (;;) {
    const { remaining } = await bus.execute('import.abort', { importId }, { confirmed: true })
    if (!remaining) return
  }
}
