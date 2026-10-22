import type { CommandId } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { toast } from '@keiko/ui-web/components/sonner'
import { useCallback, useState } from 'react'
import { useDevice } from './DeviceContext'
import { useT } from '@/lib/i18n/useT'

export function reportFailure(t: (key: MessageKey) => string, error: unknown) {
  console.error(error)
  toast.error(t('error.failed'))
}

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/** Runs a command for the user: a failure shows a toast. */
export function useRun() {
  const t = useT()
  const { bus } = useDevice()
  return useCallback(
    <K extends CommandId>(...call: Parameters<typeof bus.execute<K>>) => {
      bus.execute(...call).catch((error: unknown) => reportFailure(t, error))
    },
    [bus, t],
  )
}

/** Like `useRun`, closing the dialog or menu it's called from first. */
export function useRunAndClose(close: () => void): ReturnType<typeof useRun> {
  const run = useRun()
  return (...call) => {
    close()
    run(...call)
  }
}

/**
 * `busy` while work started with `during` runs. A failure goes to `failed`, by default the
 * toast `useRun` shows.
 */
export function useBusy() {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const during = useCallback(
    async (
      work: () => Promise<unknown>,
      failed: (error: unknown) => void = (error) => reportFailure(t, error),
    ) => {
      setBusy(true)
      try {
        await work()
      } catch (error) {
        failed(error)
      } finally {
        setBusy(false)
      }
    },
    [t],
  )
  return [busy, during] as const
}
