import { runImport, type QueryMap } from '@keiko/commands'
import { useEffect, useRef, useState } from 'react'
import { useUiAction } from '@/shared/hooks/device/useUiAction'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { messageOf } from '@/shared/lib/errors'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { chooseFile, hasHandedFile, takeHandedFile } from '../lib/handedFile'

export type Inspection = QueryMap['import.inspect']['result']
export type Step =
  | { kind: 'choose' }
  | { kind: 'reading'; name: string }
  | { kind: 'inspect'; file: File; blobId: string; inspection: Inspection }
  | { kind: 'decks'; file: File; blobId: string; inspection: Inspection }
  | { kind: 'running'; importId: string }
  | { kind: 'done'; importId: string }
  | { kind: 'failed'; message: string }

const failed = (error: unknown): Step => ({ kind: 'failed', message: messageOf(error) })

let openingHanded = false

export function useImport() {
  const t = useT()
  const run = useRun()
  const { bus, files, fileKind } = useDevice()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>({ kind: 'choose' })
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const controller = useRef<AbortController | null>(null)
  const running = step.kind === 'running'
  // Bumped on each open and close, so late work from an earlier one leaves the dialog alone.
  const attempt = useRef(0)

  const read = async (file: File, mine = attempt.current) => {
    setStep({ kind: 'reading', name: file.name })
    try {
      if ((await fileKind(file)) !== 'anki') {
        if (mine === attempt.current) setStep({ kind: 'failed', message: t('import.notAnki') })
        return
      }
      const blobId = await files.put(file)
      const inspection = await bus.query('import.inspect', { blobId })
      if (mine === attempt.current) setStep({ kind: 'inspect', file, blobId, inspection })
    } catch (error) {
      if (mine === attempt.current) setStep(failed(error))
    }
  }

  const start = async (
    importId: string,
    params: { blobId: string; name?: string; sourceDecks?: number[] },
    mine = attempt.current,
    cancel = new AbortController(),
  ) => {
    controller.current = cancel
    setProgress(null)
    setStep({ kind: 'running', importId })
    try {
      const result = await runImport(
        bus,
        { importId, ...params },
        {
          signal: cancel.signal,
          onProgress: (p) => {
            if (mine === attempt.current) setProgress({ done: p.done, total: p.total ?? 0 })
          },
        },
      )
      if (mine !== attempt.current) return
      setStep(result.status === 'finished' ? { kind: 'done', importId } : { kind: 'choose' })
      if (result.status !== 'finished') setOpen(false)
    } catch (error) {
      if (mine === attempt.current) setStep(failed(error))
    }
  }

  useUiAction('import.open', ({ importId }) => {
    const onChosen = () => run('ui.import.open')
    if (!importId && !hasHandedFile() && chooseFile(onChosen)) return
    const mine = ++attempt.current
    setOpen(true)
    if (importId) {
      // Cancelled before the import is read, it stays unfinished.
      const cancel = new AbortController()
      controller.current = cancel
      setProgress(null)
      setStep({ kind: 'running', importId })
      bus
        .query('import.get', { importId })
        .then((row) => {
          if (mine !== attempt.current) return
          if (row.status === 'finished') setStep({ kind: 'done', importId })
          else if (cancel.signal.aborted) {
            setStep({ kind: 'choose' })
            setOpen(false)
          } else void start(importId, { blobId: row.blobId }, mine, cancel)
        })
        .catch((error: unknown) => {
          if (mine === attempt.current) setStep(failed(error))
        })
      return
    }
    const file = takeHandedFile()
    if (file) void read(file, mine)
    else setStep({ kind: 'choose' })
  })

  // Once: a mount that runs its effects twice mustn't open it again without the file.
  useEffect(() => {
    if (!hasHandedFile() || openingHanded) return
    openingHanded = true
    void bus
      .execute('ui.import.open')
      .finally(() => {
        openingHanded = false
      })
      .catch((error: unknown) => reportFailure(t, error))
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once, as the app opens
  }, [])

  const close = () => {
    if (running) return
    attempt.current++
    setOpen(false)
    setStep({ kind: 'choose' })
  }

  return {
    open,
    step,
    setStep,
    progress,
    running,
    read,
    start,
    close,
    cancel: () => controller.current?.abort(),
  }
}

export type ImportFlow = ReturnType<typeof useImport>
